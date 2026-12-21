import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const key = 'kirkit.google.pending.v1';
export type PendingGoogle = { poll: string; expiresAt: string; expectedUserId?: string };

export async function savePendingGoogle(value: PendingGoogle) {
  const record = JSON.stringify(value);
  if (Platform.OS === 'web') window.sessionStorage.setItem(key, record);
  else await SecureStore.setItemAsync(key, record, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

export async function readPendingGoogle(): Promise<PendingGoogle | null> {
  const raw = Platform.OS === 'web' ? window.sessionStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PendingGoogle;
    return /^[a-f0-9]{64}$/.test(value.poll) && Date.parse(value.expiresAt) > Date.now() ? value : null;
  } catch { return null; }
}

export async function clearPendingGoogle() {
  if (Platform.OS === 'web') window.sessionStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
