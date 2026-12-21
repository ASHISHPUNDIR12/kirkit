import { Router } from 'express';
import { z } from 'zod';
import { getBackup,listBackups,saveBackup } from '../services/backupService.js';
import { PublicationConflict } from '../services/publicationService.js';
import { PublicationError } from '../services/publishedStats.js';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const rowKey = z.string().max(300).regex(/^(match|innings|player|ball|opener|action|link|publication|team|roster):.+$/);
const patchSchema = z.object({ version: z.literal(1), matchId:id, revision:z.number().int().min(0).max(2147483647), baseRevision:z.number().int().min(0).max(2147483647).nullable(),
  upserts:z.record(rowKey,z.record(z.string(),z.unknown())), removals:z.array(rowKey).max(50000) });

export const backupRouter = Router();
backupRouter.put('/backups',async (req,res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error:'Invalid backup format.' }); return; }
  try { res.json(await saveBackup(res.locals.user.id,parsed.data)); }
  catch (error) {
    if (error instanceof PublicationConflict) res.status(409).json({error:error.message});
    else if (error instanceof PublicationError) res.status(400).json({error:error.message});
    else res.status(503).json({error:'Cloud backup is unavailable. Your local scorebook is safe.'});
  }
});
backupRouter.get('/backups',async (req,res) => {
  const after = req.query.after ?? '';
  if (typeof after !== 'string' || (after && !id.safeParse(after).success)) { res.status(400).json({error:'Invalid backup cursor.'}); return; }
  try { res.json(await listBackups(res.locals.user.id,after)); }
  catch { res.status(503).json({error:'Cloud backup is unavailable.'}); }
});
backupRouter.get('/backups/:id',async (req,res) => {
  if (!id.safeParse(req.params.id).success) { res.status(400).json({error:'Invalid match ID.'}); return; }
  try {
    const backup = await getBackup(res.locals.user.id,req.params.id);
    if (!backup) res.status(404).json({error:'Backup not found.'});
    else res.json(backup);
  } catch { res.status(503).json({error:'Cloud backup is unavailable.'}); }
});
