import { Router, type Request, type Response } from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../services/database.js';
import { digest } from '../middleware/auth.js';
import { allowAttempt } from '../services/authThrottle.js';
import { serializableTransaction } from '../services/transaction.js';
import { SignupError } from '../services/signupVerification.js';

export const googleRouter = Router();

function config() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  if (!clientId || !secret || !redirectUri) throw new SignupError('Google sign-in is not configured on the server.', 503);
  const redirect = new URL(redirectUri);
  if (redirect.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(redirect.hostname)) {
    throw new SignupError('Google callback must use HTTPS.', 503);
  }
  return { clientId, secret, redirectUri };
}

function validReturnUri(value: string) {
  const allowed = ['gully-cricket://auth-callback', 'gully-cricket:///auth-callback',
    ...(process.env.GOOGLE_APP_RETURN_URIS ?? '').split(',').map(uri => uri.trim()).filter(Boolean)];
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return null;
    return allowed.some(uri => new URL(uri).href === url.href) ? url.href : null;
  } catch { return null; }
}

function report(error: unknown, response: Response) {
  if (error instanceof SignupError) response.status(error.status).json({ error: error.message });
  else response.status(503).json({ error: 'Google sign-in is temporarily unavailable.' });
}

const startSchema = z.object({
  returnUri: z.string().max(1024),
  expectedUserId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
});

googleRouter.post('/start', async (request, response) => {
  const input = startSchema.safeParse(request.body);
  const returnUri = input.success ? validReturnUri(input.data.returnUri) : null;
  if (!input.success || !returnUri) {
    response.status(400).json({ error: 'This app return address is not configured. Reload Kirkit or contact support.' });
    return;
  }
  try {
    const settings = config();
    if (!await allowAttempt('google-start:' + request.ip, 15)) throw new SignupError('Too many attempts. Try again later.', 429);
    const state = randomBytes(32).toString('hex');
    const poll = randomBytes(32).toString('hex');
    const verifier = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await prisma.$transaction([
      prisma.googleLogin.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      prisma.googleLogin.create({ data: {
        stateHash: digest(state), pollHash: digest(poll), verifier, expiresAt, returnUri,
        expectedUserId: input.data.expectedUserId,
      } }),
    ]);
    const params = new URLSearchParams({
      client_id: settings.clientId, redirect_uri: settings.redirectUri, response_type: 'code',
      scope: 'openid email profile', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256', prompt: 'select_account',
    });
    response.json({ poll, expiresAt, url: 'https://accounts.google.com/o/oauth2/v2/auth?' + params });
  } catch (error) { report(error, response); }
});

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

function callbackPage(response: Response, message: string, target?: string) {
  const nonce = randomBytes(18).toString('base64');
  response.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`);
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  const transfer = target
    ? `<a href="${escapeHtml(target)}">Return to Kirkit</a><script nonce="${nonce}">window.location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')});</script>`
    : '';
  response.type('html').send(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kirkit</title><style>body{margin:0;background:#f3f6f4;color:#12261f;font:17px system-ui;display:grid;place-items:center;min-height:100vh}main{width:min(86%,400px);text-align:center;padding:32px 20px;background:white;border:1px solid #dde6e0;border-radius:22px;box-sizing:border-box}h1{font-size:34px;margin:0 0 14px}p{line-height:1.5;color:#5d7067}a{display:block;margin-top:24px;background:#102e26;color:white;border-radius:12px;padding:15px;text-decoration:none;font-weight:700}</style></head><body><main><h1>Kirkit.</h1><p>${escapeHtml(message)}</p>${transfer}</main></body></html>`);
}

function returnToApp(response: Response, returnUri: string, parameters: Record<string, string>) {
  // Use an explicit path so native routers do not treat auth-callback as a hostname.
  const target = new URL(returnUri === 'gully-cricket://auth-callback' ? 'gully-cricket:///auth-callback' : returnUri);
  for (const [key, value] of Object.entries(parameters)) target.searchParams.set(key, value);
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  if (target.protocol === 'https:' || target.protocol === 'http:') {
    response.redirect(303, target.href);
    return;
  }
  callbackPage(response, parameters.proof ? 'Sign-in complete. Your cricket profile is ready.' : 'Return to Kirkit and try signing in again.', target.href);
}

googleRouter.get('/callback', async (request, response) => {
  let returnUri: string | null = null;
  try {
    const state = request.query.state;
    if (typeof state !== 'string' || !/^[a-f0-9]{64}$/.test(state)) {
      callbackPage(response, 'Sign-in expired. Return to Kirkit and try again.');
      return;
    }
    const flow = await prisma.googleLogin.findUnique({ where: { stateHash: digest(state) } });
    if (!flow || flow.expiresAt <= new Date() || flow.completionHash || flow.consumedAt || !flow.returnUri) {
      callbackPage(response, 'Sign-in expired. Return to Kirkit and try again.');
      return;
    }
    returnUri = validReturnUri(flow.returnUri);
    if (!returnUri) { callbackPage(response, 'Please reopen Kirkit and try again.'); return; }
    const code = request.query.code;
    if (typeof code !== 'string' || code.length > 2048) {
      returnToApp(response, returnUri, { error: 'cancelled' });
      return;
    }
    const settings = config();
    const token = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: settings.clientId, client_secret: settings.secret,
        redirect_uri: settings.redirectUri, grant_type: 'authorization_code', code_verifier: flow.verifier }),
      signal: AbortSignal.timeout(15000),
    });
    if (!token.ok) throw new Error('token exchange');
    const { access_token } = await token.json();
    if (typeof access_token !== 'string') throw new Error('missing token');
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + access_token }, signal: AbortSignal.timeout(15000),
    });
    if (!info.ok) throw new Error('user info');
    const identity = z.object({
      sub: z.string().min(1).max(255), email: z.email().max(254), email_verified: z.literal(true),
      name: z.string().optional(), hd: z.string().optional(),
    }).parse(await info.json());
    if (!identity.email.toLowerCase().endsWith('@gmail.com') && !identity.hd) {
      returnToApp(response, returnUri, { error: 'email' });
      return;
    }
    const proof = randomBytes(32).toString('hex');
    const saved = await prisma.googleLogin.updateMany({
      where: { stateHash: flow.stateHash, completionHash: null, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { subject: identity.sub, email: identity.email.toLowerCase(), displayName: identity.name?.slice(0, 60),
        completionHash: digest(proof), verifier: '' },
    });
    if (saved.count !== 1) throw new Error('expired flow');
    returnToApp(response, returnUri, { proof });
  } catch {
    if (returnUri) returnToApp(response, returnUri, { error: 'failed' });
    else callbackPage(response, 'Google sign-in could not be completed. Return to Kirkit and try again.');
  }
});

const finishSchema = z.object({ poll: z.string().regex(/^[a-f0-9]{64}$/), proof: z.string().regex(/^[a-f0-9]{64}$/) });

googleRouter.post('/finish', async (request: Request, response: Response) => {
  const input = finishSchema.safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: 'Google sign-in has expired. Please try again.' }); return; }
  try {
    const pollHash = digest(input.data.poll);
    if (!await allowAttempt('google-finish:' + pollHash, 5) || !await allowAttempt('google-finish-ip:' + request.ip, 30)) {
      throw new SignupError('Too many attempts. Start Google sign-in again.', 429);
    }
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const user = await serializableTransaction(async tx => {
      const flow = await tx.googleLogin.findUnique({ where: { pollHash } });
      if (!flow || flow.expiresAt <= new Date() || flow.consumedAt || !flow.returnUri ||
          flow.completionHash !== digest(input.data.proof) || !flow.subject || !flow.email) {
        throw new SignupError('Google sign-in has expired. Please try again.', 400);
      }
      let account = await tx.user.findUnique({ where: { googleSubject: flow.subject } });
      if (account && account.email !== flow.email) throw new SignupError('Your Google email has changed. Contact support to update your account.', 409);
      if (!account) {
        const existing = await tx.user.findUnique({ where: { email: flow.email } });
        if (existing) {
          if (existing.googleSubject) throw new SignupError('This email is linked to another Google account. Contact support.', 409);
          if (flow.expectedUserId && flow.expectedUserId !== existing.id) throw new SignupError('Choose the Google account linked to your saved scorebook.', 409);
          // Google is authoritative for the verified address. Preserve the account ID,
          // and revoke old unverified sessions when migrating a legacy account.
          if (!existing.emailVerifiedAt) await tx.session.deleteMany({ where: { userId: existing.id } });
          account = await tx.user.update({ where: { id: existing.id }, data: {
            googleSubject: flow.subject, emailVerifiedAt: existing.emailVerifiedAt ?? new Date(), passwordHash: '!google',
            displayName: existing.displayName ?? flow.displayName ?? flow.email.split('@')[0]!.slice(0, 60),
          } });
        } else {
          if (flow.expectedUserId) throw new SignupError('Choose the Google account linked to your saved scorebook.', 409);
          account = await tx.user.create({ data: {
            email: flow.email, passwordHash: '!google', googleSubject: flow.subject, emailVerifiedAt: new Date(),
            displayName: flow.displayName ?? flow.email.split('@')[0]!.slice(0, 60),
          } });
        }
      }
      if (flow.expectedUserId && flow.expectedUserId !== account.id) throw new SignupError('Choose the Google account linked to your saved scorebook.', 409);
      const consumed = await tx.googleLogin.updateMany({ where: { pollHash, consumedAt: null }, data: { consumedAt: new Date(), completionHash: null } });
      if (consumed.count !== 1) throw new SignupError('Google sign-in was already used.', 409);
      await tx.session.create({ data: { tokenHash: digest(token), userId: account.id, expiresAt } });
      return account;
    });
    response.json({ token, expiresAt, user: { id: user.id, email: user.email } });
  } catch (error) { report(error, response); }
});

// Previously installed builds receive a clear update message instead of
// accepting manually entered browser verification codes.
googleRouter.post('/link/start', (_request, response) => response.status(410).json({ error: 'Update Kirkit to continue with Google.' }));
googleRouter.post('/link/finish', (_request, response) => response.status(410).json({ error: 'Update Kirkit to continue with Google.' }));
