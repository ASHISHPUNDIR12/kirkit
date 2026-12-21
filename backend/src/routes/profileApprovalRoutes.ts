import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/database.js';
import { serializableTransaction } from '../services/transaction.js';
import { SignupError } from '../services/signupVerification.js';
import { allowAttempt } from '../services/authThrottle.js';
import type { Prisma } from '../generated/prisma/client.js';

export const approvalRouter=Router();
const requestSchema=z.object({shareCode:z.string().regex(/^[A-Za-z0-9_-]{24}$/),playerName:z.string().trim().min(1).max(60)});
async function owners(tx:Prisma.TransactionClient,profileId:string,requesterId:string) {
  const rows=await tx.publishedMatch.findMany({where:{ownerId:{not:requesterId},participants:{some:{profileId}}},select:{ownerId:true},distinct:['ownerId']});
  return rows.map(row=>row.ownerId).sort();
}
function report(error:unknown,response:import('express').Response) {
  if(error instanceof SignupError) response.status(error.status).json({error:error.message});
  else response.status(503).json({error:'Unable to process profile approval. Try again later.'});
}
approvalRouter.get('/',async(_request,response)=>{
  try {
    const userId=response.locals.user.id as string;
    const [own,inbox,account]=await Promise.all([
      prisma.profileApproval.findUnique({where:{requesterId:userId},select:{id:true,status:true,expiresAt:true,reviewers:true,approvedBy:true}}),
      prisma.profileApproval.findMany({where:{reviewers:{has:userId},status:'PENDING',expiresAt:{gt:new Date()},NOT:{approvedBy:{has:userId}}},include:{requester:{select:{email:true}}},orderBy:{createdAt:'desc'},take:100}),
      prisma.user.findUniqueOrThrow({where:{id:userId},select:{emailVerifiedAt:true,googleSubject:true}}),
    ]);
    response.json({emailVerified:!!account.emailVerifiedAt,googleLinked:!!account.googleSubject,own:own?{id:own.id,status:own.expiresAt<=new Date() && own.status==='PENDING'?'EXPIRED':own.status,required:own.reviewers.length,approved:own.approvedBy.length}:null,
      inbox:inbox.map(row=>({id:row.id,displayName:row.displayName,email:row.requester.email}))});
  }catch(error){report(error,response);}
});
approvalRouter.post('/request',async(request,response)=>{
  const input=requestSchema.safeParse(request.body);
  if(!input.success){response.status(400).json({error:'Enter a scorecard reference and your player name as shown on the scorecard.'});return;}
  try {
    const userId=response.locals.user.id as string;
    if(!await allowAttempt('approval-user:'+userId,5)) throw new SignupError('Too many requests. Try again later.',429);
    await serializableTransaction(async tx=>{
      const user=await tx.user.findUniqueOrThrow({where:{id:userId}});
      if(!user.emailVerifiedAt) throw new SignupError('Verify your email or link Google before requesting a profile.',403);
      if(await tx.playerProfile.findUnique({where:{claimedById:userId}})) throw new SignupError('Your account already has a linked profile.',409);
      const matches=await tx.publishedParticipant.findMany({where:{match:{shareCode:input.data.shareCode},nameKey:input.data.playerName.toLowerCase(),profile:{phoneKey:{not:null}}},include:{profile:true},take:2});
      const profile=matches.length===1?matches[0].profile:null;
      if(!profile || profile.claimedById) throw new SignupError('No unique historical player found. Ask your scorer to link your email and sync your match.',404);
      const reviewers=await owners(tx,profile.id,userId);
      if(!reviewers.length) throw new SignupError('An existing scorer other than yourself must approve the historical record.',409);
      const previous=await tx.profileApproval.findUnique({where:{requesterId:userId}});
      if(previous?.status==='PENDING' && previous.expiresAt>new Date()) throw new SignupError('You already have a pending request. Cancel it before starting another.',409);
      const data={profileId:profile.id,displayName:input.data.playerName,reviewers,approvedBy:[],status:'PENDING',expiresAt:new Date(Date.now()+14*24*60*60*1000)};
      await tx.profileApproval.upsert({where:{requesterId:userId},create:{requesterId:userId,...data},update:{...data,createdAt:new Date()}});
    });
    response.json({status:'PENDING'});
  }catch(error){report(error,response);}
});
approvalRouter.post('/cancel',async(_request,response)=>{
  try {
    await prisma.profileApproval.updateMany({where:{requesterId:response.locals.user.id,status:'PENDING'},data:{status:'CANCELLED'}});
    response.json({status:'CANCELLED'});
  }catch(error){report(error,response);}
});
approvalRouter.post('/review',async(request,response)=>{
  const input=z.object({id:z.string().min(1).max(128),approve:z.boolean()}).safeParse(request.body);
  if(!input.success){response.status(400).json({error:'Invalid review.'});return;}
  try {
    const reviewerId=response.locals.user.id as string;
    const status=await serializableTransaction(async tx=>{
      const claim=await tx.profileApproval.findUnique({where:{id:input.data.id},include:{profile:true}});
      if(!claim || claim.requesterId===reviewerId || !claim.reviewers.includes(reviewerId) || claim.status!=='PENDING' || claim.expiresAt<=new Date()) throw new SignupError('No pending approval is available.',404);
      const currentOwners=await owners(tx,claim.profileId,claim.requesterId);
      // Changes to score ownership invalidate the frozen approval roster. A fresh
      // request is needed so every current historical scorebook owner agrees.
      if(JSON.stringify(currentOwners)!==JSON.stringify(claim.reviewers) || claim.profile.claimedById || await tx.playerProfile.findUnique({where:{claimedById:claim.requesterId}})) {
        await tx.profileApproval.update({where:{id:claim.id},data:{status:'CANCELLED'}});
        return 'CANCELLED';
      }
      if(!currentOwners.includes(reviewerId)) throw new SignupError('You cannot review this player.',403);
      if(!input.data.approve){await tx.profileApproval.update({where:{id:claim.id},data:{status:'REJECTED'}});return 'REJECTED';}
      const approvedBy=[...new Set([...claim.approvedBy,reviewerId])];
      const complete=claim.reviewers.every(owner=>approvedBy.includes(owner));
      if(complete) {
        const linked=await tx.playerProfile.updateMany({where:{id:claim.profileId,claimedById:null},data:{claimedById:claim.requesterId,displayName:claim.displayName,approvedAt:new Date()}});
        if(linked.count!==1) throw new SignupError('Profile already linked.',409);
      }
      const status=complete?'APPROVED':'PENDING';
      await tx.profileApproval.update({where:{id:claim.id},data:{approvedBy,status}});
      return status;
    });
    response.json({status});
  }catch(error){report(error,response);}
});
