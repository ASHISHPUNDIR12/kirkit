import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { finishGoogle, startGoogle } from './authApi';
import { getSession } from './session';
import { clearPendingGoogle, readPendingGoogle, savePendingGoogle } from '../auth/pendingGoogle';
import { googleReturnUri } from '../auth/googleCallbackLink';

export async function openGoogleSignIn() {
  const expectedUserId = getSession()?.user.id;
  const appUrl = Linking.createURL('auth-callback');
  const returnUri = googleReturnUri(appUrl, isRunningInExpoGo() ? Constants.expoConfig?.hostUri : undefined, Constants.linkingUri);
  const flow = await startGoogle(returnUri, expectedUserId);
  if (getSession()?.user.id !== expectedUserId) throw new Error('Your account changed. Try signing in again.');
  await savePendingGoogle({ poll: flow.poll, expiresAt: flow.expiresAt, expectedUserId });
  if (Platform.OS === 'web') window.location.assign(flow.url);
  else await Linking.openURL(flow.url);
}

let completing: { proof: string; task: Promise<void> } | null = null;

export function completeGoogleSignIn(proof: string): Promise<void> {
  if (completing?.proof === proof) return completing.task;
  const task = (async () => {
    const pending = await readPendingGoogle();
    if (!pending) {
      if (getSession()?.token) return;
      throw new Error('Google sign-in expired. Please try again.');
    }
    const active = getSession();
    if (active && active.user.id !== pending.expectedUserId) throw new Error('Your account changed. Try signing in again.');
    await finishGoogle(pending.poll, proof, pending.expectedUserId);
    if ((await readPendingGoogle())?.poll === pending.poll) await clearPendingGoogle();
  })();
  completing = { proof, task };
  return task;
}
