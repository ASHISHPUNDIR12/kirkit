import { Platform } from 'react-native';
import { resolveApiConfig } from './apiConfig';
import { clearSession, getSession, invalidateSession, saveSession, type Session } from './session';
import type { HealthResponse } from '../types/api';
import { clearPendingGoogle } from '../auth/pendingGoogle';

const config = resolveApiConfig(process.env.EXPO_PUBLIC_API_URL, Platform.OS);
export const API_URL = config.url;
export class HttpError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } }

/** Allow account, health, legacy import and explicitly enabled scorebook sync routes. */
export async function authRequest<T>(path: string, options: RequestInit = {}, token: string | null = getSession()?.token ?? null): Promise<T> {
  if (!/^\/v2\/scorebooks\/backups(?:\/[A-Za-z0-9_-]{1,128}|\?after=[A-Za-z0-9_-]{0,128})?$/.test(path) && !/^\/(auth\/(google\/(?:start|finish)|logout|me|migration\/export)|health|scorebooks\/(matches|profile|profile\/approvals(?:\/(?:request|review|cancel))?))$/.test(path)) throw new Error('This operation must use the local database.');
  if (config.error) throw new Error(config.error);
  const controller = new AbortController();
  const extendedSync = path === '/auth/migration/export' || path === '/scorebooks/matches' || path.startsWith('/v2/scorebooks/');
  const timeout = setTimeout(() => controller.abort(), extendedSync ? 60000 : 15000);
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  try {
    const response = await fetch(`${API_URL}${path}`, { ...options, headers, signal: controller.signal });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new HttpError(body?.error ?? `The authentication service returned ${response.status}.`, response.status);
    }
    return await response.json() as T;
  } catch (error) {
    if (__DEV__) console.warn('[auth] request failed', { route: path, status: error instanceof HttpError ? error.status : undefined, timeout: controller.signal.aborted });
    if (controller.signal.aborted) throw new Error(path.startsWith('/scorebooks/') ? 'The sync server timed out. Your scorebook stays saved offline.' : 'The sign-in service timed out. You can keep scoring saved matches offline.');
    if (error instanceof TypeError) throw new Error(path.startsWith('/scorebooks/') ? 'Cannot reach the sync server. Saved matches still work offline.' : 'Cannot reach the sign-in service. Check your internet connection. Saved matches still work offline.');
    throw error;
  } finally { clearTimeout(timeout); }
}

const jsonPost = (body: object) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export type GoogleFlow = { poll: string; expiresAt: string; url: string };
export const startGoogle = (returnUri: string, expectedUserId?: string) => authRequest<GoogleFlow>('/auth/google/start', jsonPost({ returnUri, expectedUserId }), null);
export async function finishGoogle(poll: string, proof: string, expectedUserId?: string) {
  const before = getSession();
  const session = await authRequest<Session>('/auth/google/finish', jsonPost({ poll, proof }), null);
  if (getSession() !== before) throw new Error('Your account changed while signing in. Please try again.');
  if (expectedUserId && session.user.id !== expectedUserId) throw new Error('Choose the Google account linked to your saved scorebook.');
  await saveSession(session);
}
export async function logout() {
  const token = getSession()?.token;
  // Offline sign-out must succeed locally; server revocation is best effort.
  await clearPendingGoogle().catch(() => undefined);
  await clearSession();
  if (token) void authRequest('/auth/logout', { method: 'POST' }, token).catch(() => undefined);
}
let checking = false;
let lastCheck = 0;
export async function checkSession() {
  const session = getSession();
  if (!session?.token || checking) return;
  if (Date.parse(session.expiresAt) <= Date.now()) { await invalidateSession(session.token); return; }
  if (Date.now() - lastCheck < 60000) return;
  checking = true; lastCheck = Date.now();
  try {
    const result = await authRequest<{ user: Session['user'] }>('/auth/me', {}, session.token);
    if (result.user.id !== session.user.id) await invalidateSession(session.token);
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) await invalidateSession(session.token);
    // No internet or a server outage must never remove local access.
  } finally { checking = false; }
}
export const getHealth = () => authRequest<HealthResponse>('/health', {}, null);
