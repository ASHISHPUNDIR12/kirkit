import './setupIntegration.js';
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { app } from '../src/app.js';
import { prisma } from '../src/services/database.js';
import { digest } from '../src/middleware/auth.js';
import { phoneKey } from '../src/utils/playerIdentity.js';
import { emptyMetrics } from '../src/services/publishedStats.js';
import { mockGoogleSignup, googleStart, googleCallback, post, testWebReturnUri } from './helpers/signup.js';

after(()=>prisma.$disconnect());
test('Google-only sign-in returns automatically, securely migrates existing accounts and retains historical profile approval',async()=>{
  process.env.PLAYER_IDENTITY_SECRET='test-identity-secret-at-least-32-bytes';
  const email=randomUUID()+'@gmail.com';
  const googleEmail=randomUUID()+'@gmail.com';
  const googleSub=randomUUID();
  const provider=mockGoogleSignup();
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
  const call=(path:string,body?:unknown,token?:string)=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const userIds:string[]=[];
  const makeReviewer=async()=>{const user=await prisma.user.create({data:{email:randomUUID()+'@example.test',passwordHash:'legacy'}});userIds.push(user.id);const token=randomBytes(32).toString('hex');await prisma.session.create({data:{tokenHash:digest(token),userId:user.id,expiresAt:new Date(Date.now()+600000)}});return {user,token};};
  const phone='+1202'+String(Math.floor(Math.random()*9000000)+1000000);
  const profile=await prisma.playerProfile.create({data:{phoneKey:phoneKey(phone),phoneLast4:phone.slice(-4)}});
  try {
    assert.equal((await post(base,'/auth/google/start',{returnUri:'https://untrusted.example/auth-callback'})).status,400);
    assert.equal((await call('/auth/signup/email/start',{})).status,410);
    const legacy=await prisma.user.create({data:{email,passwordHash:'legacy'}});
    userIds.push(legacy.id);
    const oldToken=randomBytes(32).toString('hex');
    await prisma.session.create({data:{tokenHash:digest(oldToken),userId:legacy.id,expiresAt:new Date(Date.now()+600000)}});

    const flow=await googleStart(base,{returnUri:testWebReturnUri,expectedUserId:legacy.id});
    assert.equal((await post(base,'/auth/google/finish',{poll:flow.poll,code:'12345678'})).status,400);
    const destination=await googleCallback(base,flow,{email,sub:googleSub});
    assert.equal(destination.origin,'https://app.example.test');
    assert.equal(destination.pathname,'/auth-callback');
    const proof=destination.searchParams.get('proof')!;
    assert.match(proof,/^[a-f0-9]{64}$/);
    assert.equal((await post(base,'/auth/google/finish',{poll:randomBytes(32).toString('hex'),proof})).status,400);
    assert.equal((await post(base,'/auth/google/finish',{poll:flow.poll,proof:randomBytes(32).toString('hex')})).status,400);
    const sign=await post(base,'/auth/google/finish',{poll:flow.poll,proof});
    assert.equal(sign.status,200,await sign.clone().text());
    const account=await sign.json();
    assert.equal(account.user.id,legacy.id);
    assert.equal((await call('/auth/me',undefined,oldToken)).status,401);
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:legacy.id}})).googleSubject,googleSub);
    assert.ok((await prisma.user.findUniqueOrThrow({where:{id:legacy.id}})).emailVerifiedAt);
    assert.equal((await post(base,'/auth/google/finish',{poll:flow.poll,proof})).status,400);

    const repeat=await googleStart(base);
    const repeatLink=await googleCallback(base,repeat,{email,sub:googleSub});
    const renewed=await post(base,'/auth/google/finish',{poll:repeat.poll,proof:repeatLink.searchParams.get('proof')});
    assert.equal(renewed.status,200);
    assert.equal((await renewed.json()).user.id,legacy.id);

    const collision=await googleStart(base);
    const collisionLink=await googleCallback(base,collision,{email,sub:randomUUID()});
    assert.equal((await post(base,'/auth/google/finish',{poll:collision.poll,proof:collisionLink.searchParams.get('proof')})).status,409);

    const wrong=await googleStart(base,{expectedUserId:legacy.id});
    const wrongLink=await googleCallback(base,wrong,{email:googleEmail});
    assert.equal((await post(base,'/auth/google/finish',{poll:wrong.poll,proof:wrongLink.searchParams.get('proof')})).status,409);
    assert.equal(await prisma.user.count({where:{email:googleEmail}}),0);

    const external=await googleStart(base);
    const externalLink=await googleCallback(base,external,{email:'someone@example.test'});
    assert.equal(externalLink.searchParams.get('error'),'email');
    assert.equal(externalLink.searchParams.get('proof'),null);

    const newFlow=await googleStart(base,{returnUri:'exp://192.168.1.2:8081/--/auth-callback'});
    const newLink=await googleCallback(base,newFlow,{email:googleEmail});
    assert.equal(newLink.protocol,'exp:');
    const google=await post(base,'/auth/google/finish',{poll:newFlow.poll,proof:newLink.searchParams.get('proof')});
    assert.equal(google.status,200,await google.clone().text());
    const googleAccount=await google.json();
    userIds.push(googleAccount.user.id);
    assert.equal(googleAccount.user.email,googleEmail);
    assert.equal((await prisma.playerProfile.findUniqueOrThrow({where:{id:profile.id}})).claimedById,null);


    const one=await makeReviewer(), two=await makeReviewer(), outsider=await makeReviewer();
    const scorecards=[];
    for(const scorer of [one,two])scorecards.push(await prisma.publishedMatch.create({data:{ownerId:scorer.user.id,localMatchId:randomUUID(),shareCode:randomBytes(18).toString('base64url'),revision:1,fingerprint:'test',status:'COMPLETED',snapshot:{team1Name:'A',team2Name:'B',result:'A won',createdAt:new Date().toISOString(),oversLimit:10},participants:{create:{side:1,name:'Player',nameKey:'player',profileId:profile.id,metrics:{...emptyMetrics(),runs:4}}}}}));
    const approval={shareCode:scorecards[0].shareCode,playerName:'Player'};
    assert.equal((await call('/scorebooks/profile/approvals/request',approval,outsider.token)).status,403);
    assert.equal((await call('/scorebooks/profile/approvals/request',approval,account.token)).status,200);
    const inbox=await (await call('/scorebooks/profile/approvals',undefined,one.token)).json();
    const id=inbox.inbox[0].id;assert.equal(inbox.inbox[0].email,email);
    assert.equal((await call('/scorebooks/profile/approvals/review',{id,approve:true},outsider.token)).status,404);
    assert.equal((await call('/scorebooks/profile/approvals/review',{id,approve:true},account.token)).status,404);
    assert.equal((await call('/scorebooks/profile/approvals/review',{id,approve:true},one.token)).status,200);
    assert.equal((await prisma.playerProfile.findUniqueOrThrow({where:{id:profile.id}})).claimedById,null);
    assert.equal((await call('/scorebooks/profile/approvals/review',{id,approve:true},two.token)).status,200);
    const linked=await prisma.playerProfile.findUniqueOrThrow({where:{id:profile.id}});
    assert.equal(linked.claimedById,account.user.id);assert.ok(linked.approvedAt);assert.equal(linked.verifiedAt,null);
    const career=await (await call('/scorebooks/profile',undefined,account.token)).json();
    assert.equal(career.profile.id,profile.id);assert.equal(career.stats.runs,8);
    assert.equal((await call('/scorebooks/profile/approvals/request',approval,googleAccount.token)).status,404);
  }finally{
    provider.restore();
    await prisma.user.deleteMany({where:{id:{in:userIds}}});
    await prisma.playerProfile.delete({where:{id:profile.id}});
    await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
  }
});
