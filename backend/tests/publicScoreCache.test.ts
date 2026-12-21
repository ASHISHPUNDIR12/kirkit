import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  clearPublicRateLimits,
  clearPublicScoreCache,
  getCachedPublicScore,
  invalidatePublicScoreCache,
  publicRateLimit,
  setCachedPublicScore,
} from '../src/services/publicScoreCache.js';

const baseRatings = { playerOfMatch: null, rankings: [] };
const sampleSnapshot = (status: 'IN_PROGRESS' | 'COMPLETED') =>
  ({
    team1Name: 'A',
    team2Name: 'B',
    oversLimit: 6,
    status,
    currentInnings: 1,
    target: null,
    result: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    innings: [],
  }) as Parameters<typeof setCachedPublicScore>[1] extends infer T
    ? T extends { found: true; snapshot: infer S }
      ? S
      : never
    : never;

beforeEach(() => {
  clearPublicScoreCache();
  clearPublicRateLimits();
});

test('caches live scores briefly, completed scores longer, and supports invalidation', () => {
  const t0 = 1_000_000;
  setCachedPublicScore('liveCode1234567890123456', {
    found: true,
    revision: 1,
    updatedAt: new Date(t0),
    snapshot: sampleSnapshot('IN_PROGRESS'),
    ratings: baseRatings,
  }, t0);
  assert.equal(getCachedPublicScore('liveCode1234567890123456', t0 + 1_500)?.found, true);
  assert.equal(getCachedPublicScore('liveCode1234567890123456', t0 + 2_001), null);

  setCachedPublicScore('doneCode1234567890123456', {
    found: true,
    revision: 5,
    updatedAt: new Date(t0),
    snapshot: sampleSnapshot('COMPLETED'),
    ratings: baseRatings,
  }, t0);
  assert.equal(getCachedPublicScore('doneCode1234567890123456', t0 + 15_000)?.found, true);
  assert.equal(getCachedPublicScore('doneCode1234567890123456', t0 + 30_001), null);

  setCachedPublicScore('liveCode1234567890123456', { found: false }, t0);
  assert.deepEqual(getCachedPublicScore('liveCode1234567890123456', t0 + 100), { found: false, expiresAt: t0 + 10_000 });
  invalidatePublicScoreCache('liveCode1234567890123456');
  assert.equal(getCachedPublicScore('liveCode1234567890123456', t0 + 100), null);
});

test('publicRateLimit enforces per-IP window limits and returns 429 with Retry-After', () => {
  const middleware = publicRateLimit(2, 60_000);
  const req = { ip: '203.0.113.10' } as import('express').Request;
  const run = () => {
    let nextCalled = false;
    let statusCode = 200;
    const headers: Record<string, string> = {};
    const res = {
      setHeader: (name: string, value: string) => { headers[name] = value; },
      status: (code: number) => { statusCode = code; return res; },
      json: () => res,
    } as unknown as import('express').Response;
    middleware(req, res, () => { nextCalled = true; });
    return { nextCalled, statusCode, headers };
  };

  assert.equal(run().nextCalled, true);
  assert.equal(run().nextCalled, true);
  const blocked = run();
  assert.equal(blocked.nextCalled, false);
  assert.equal(blocked.statusCode, 429);
  assert.ok(Number(blocked.headers['Retry-After']) >= 1);
});
