import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

type MockIdentity = { email: string; sub?: string; verified?: boolean; hd?: string };
export const testReturnUri = 'gully-cricket://auth-callback';
export const testWebReturnUri = 'https://app.example.test/auth-callback';

export function mockGoogleSignup() {
  const original = globalThis.fetch;
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
  process.env.GOOGLE_REDIRECT_URI = 'https://example.test/auth/google/callback';
  process.env.GOOGLE_APP_RETURN_URIS = testWebReturnUri + ',exp://192.168.1.2:8081/--/auth-callback';
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://oauth2.googleapis.com/token') {
      const body = new URLSearchParams(String(init?.body));
      assert.ok(body.get('code_verifier'));
      return Response.json({ access_token: body.get('code') });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      const authorization = new Headers(init?.headers).get('authorization')!;
      const identity = JSON.parse(Buffer.from(authorization.slice(7), 'base64url').toString()) as MockIdentity;
      return Response.json({ sub: identity.sub ?? createHash('sha256').update(identity.email).digest('hex'),
        email: identity.email, email_verified: identity.verified ?? true, hd: identity.hd, name: 'Test Player' });
    }
    return original(input, init);
  };
  return { restore: () => { globalThis.fetch = original; } };
}

export function post(base: string, route: string, body: object) {
  return fetch(base + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

export async function googleStart(base: string, options: {returnUri?: string;expectedUserId?: string} = {}) {
  const response = await post(base, '/auth/google/start', { returnUri: options.returnUri ?? testReturnUri, expectedUserId: options.expectedUserId });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json() as Promise<{poll:string;url:string;expiresAt:string}>;
}

export async function googleCallback(base: string, flow: {url:string}, identity: MockIdentity) {
  const state = new URL(flow.url).searchParams.get('state');
  const code = Buffer.from(JSON.stringify(identity)).toString('base64url');
  const response = await fetch(base + '/auth/google/callback?state=' + state + '&code=' + code, { redirect: 'manual' });
  const page = await response.text();
  const link = response.headers.get('location') ?? /href="([^"]+)"/.exec(page)?.[1]?.replaceAll('&amp;', '&');
  assert.ok(link, page);
  return new URL(link);
}

export async function verifiedSignup(base: string, email: string) {
  const flow = await googleStart(base);
  const destination = await googleCallback(base, flow, { email });
  assert.equal(destination.protocol, 'gully-cricket:');
  assert.equal(destination.hostname, '');
  assert.equal(destination.pathname, '/auth-callback');
  const proof = destination.searchParams.get('proof');
  assert.match(proof ?? '', /^[a-f0-9]{64}$/);
  const session = await post(base, '/auth/google/finish', { poll: flow.poll, proof });
  assert.equal(session.status, 200, await session.clone().text());
  return session.json();
}
