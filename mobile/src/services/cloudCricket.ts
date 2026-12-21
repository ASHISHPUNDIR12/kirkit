import * as Network from 'expo-network';
import { authRequest, API_URL, HttpError } from './authApi';
import { currentRepository, local } from './cricketRepository';
import { getSession } from './session';
import type { BackupDocument, BackupReceipt } from '../../../backend/src/cricket-core/backup.ts';
import type { MyProfile } from '../types/publication';
import { scorecardUrl } from './apiConfig';

const inFlight = new Map<string, Promise<void>>();
const retryAfter = new Map<string, { attempts: number; until: number }>();
let scheduled: ReturnType<typeof setTimeout> | undefined;

export function syncPendingPublications(retryImmediately = false): Promise<void> {
  const session = getSession();
  if (!session?.token) return Promise.resolve();
  const userId = session.user.id, token = session.token;
  const running = inFlight.get(userId);
  if (running) return retryImmediately ? running.then(() => syncPendingPublications(true)) : running;
  const work = (async () => {
    const network = await Network.getNetworkStateAsync().catch(() => null);
    if (network?.isConnected === false) return;
    const repo = await currentRepository();
    const failed = new Set<string>();
    // Persist each patch before upload. The revision check coalesces changes
    // committed while a request is in flight, including after app restart.
    for (let batch = 0; batch < 10; batch++) {
      if (getSession()?.user.id !== userId || !getSession()?.token) return;
      const ids = (await repo.pendingBackupIds()).filter(id => !failed.has(id) && (retryImmediately || (retryAfter.get(userId + id)?.until ?? 0) <= Date.now()));
      if (!ids.length) return;
      for (const id of ids) {
        if (getSession()?.user.id !== userId || !getSession()?.token) return;
        try {
          const payload = await repo.prepareBackup(id);
          if (!payload) continue;
          const receipt = await authRequest<BackupReceipt>('/v2/scorebooks/backups', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          }, token);
          if (receipt.revision !== payload.revision || (receipt.publication && (receipt.publication.revision !== payload.revision || !/^[A-Za-z0-9_-]{24}$/.test(receipt.publication.shareCode)))) throw new Error('The server returned an invalid scorebook receipt.');
          await repo.acknowledgeBackup(payload, receipt);
          retryAfter.delete(userId + id);
        } catch (error) {
          failed.add(id);
          const retryKey = userId + id;
          const attempts = (retryAfter.get(retryKey)?.attempts ?? 0) + 1;
          const delay = error instanceof HttpError && error.status >= 400 && error.status < 500 && error.status !== 429 ? 300000 : Math.min(60000, 1000 * 2 ** Math.min(attempts, 6));
          retryAfter.set(retryKey, { attempts, until: Date.now() + delay + Math.random() * 500 });
          await repo.backupError(id, error instanceof Error ? error.message : 'Unable to sync scorebook.', error instanceof HttpError && [400,413].includes(error.status));
        }
      }
    }
  })().finally(() => inFlight.delete(userId));
  inFlight.set(userId, work);
  return work;
}
export function schedulePublicationSync() {
  if (scheduled) clearTimeout(scheduled);
  const userId = getSession()?.user.id;
  if (!userId) return;
  scheduled = setTimeout(() => {
    scheduled = undefined;
    if (getSession()?.user.id === userId) void syncPendingPublications().catch(() => undefined);
  }, 1000);
}
export const getPublication = (id: string) => local(repo => repo.getPublication(id));
export async function setMatchPlayerEmail(id: string, side: 1 | 2, name: string, email: string) {
  const details = await local(repo => repo.setMatchPlayerEmail(id, side, name, email));
  schedulePublicationSync();
  return details;
}
export async function setPublicationVisibility(id: string, isPublic: boolean) {
  const details = await local(repo => repo.setPublicationVisibility(id, isPublic));
  schedulePublicationSync();
  return details;
}
export const publicMatchUrl = (shareCode: string) => scorecardUrl(shareCode, API_URL, process.env.EXPO_PUBLIC_SCORECARD_URL);
export const getCachedProfile = () => local(repo => repo.getCachedProfile());
export async function fetchMyProfile() {
  const repo = await currentRepository();
  const profile = await authRequest<MyProfile>('/scorebooks/profile');
  await repo.cacheProfile(profile);
  return profile;
}


export const getBackupStatus = () => local(repo => repo.backupStatus());
export async function restoreCloudBackups(keepBoth = false) {
  const session = getSession();
  if (!session?.token) throw new Error('Sign in to restore your scorebooks.');
  const repo = await currentRepository();
  let after = '', restored = 0, conflicts = 0, copied = 0;
  for (;;) {
    const page = await authRequest<{ localMatchId: string; revision: number }[]>('/v2/scorebooks/backups?after=' + after, {}, session.token);
    for (const match of page) {
      if (getSession()?.user.id !== session.user.id) throw new Error('Your account changed during restore.');
      const document = await authRequest<BackupDocument>('/v2/scorebooks/backups/' + match.localMatchId, {}, session.token);
      const result = await repo.restoreBackup(document, keepBoth);
      if (result === 'restored') restored++;
      if (result === 'conflict') conflicts++;
      if (result === 'copied') { restored++; copied++; retryAfter.delete(session.user.id + match.localMatchId); }
    }
    if (page.length < 100) return { restored, conflicts, copied };
    after = page[page.length - 1].localMatchId;
  }
}


export type ApprovalState = {
  emailVerified: boolean; googleLinked: boolean;
  own: {id:string;status:string;required:number;approved:number}|null;
  inbox: {id:string;displayName:string;email:string}[];
};
export const fetchApprovals=()=>authRequest<ApprovalState>('/scorebooks/profile/approvals');
function approvalAction(path:'request'|'review'|'cancel',body:object={}) {
  return authRequest<{status:string}>('/scorebooks/profile/approvals/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
}
export const requestProfileApproval=(shareCode:string,playerName:string)=>approvalAction('request',{shareCode,playerName});
export const reviewProfileApproval=(id:string,approve:boolean)=>approvalAction('review',{id,approve});
export const cancelProfileApproval=()=>approvalAction('cancel');
