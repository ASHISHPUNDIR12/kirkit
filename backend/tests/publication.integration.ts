import "./setupIntegration.ts";
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { randomUUID, randomBytes } from "node:crypto";
import { digest } from "../src/middleware/auth.js";
import { app } from "../src/app.js";
import { prisma } from "../src/services/database.js";
import { createCricketRepository } from "../../mobile/src/cricket/repository.ts";
import { openTestDatabase } from "../../mobile/tests/helpers/sqlite.mjs";
import { emailKey } from "../src/utils/playerIdentity.js";

after(async () => { await prisma.$disconnect(); });

test("offline scorebooks publish revisioned public scores and claim cross-team player stats", async () => {
  process.env.PLAYER_IDENTITY_SECRET = "integration-test-secret-32-bytes-minimum";
  const playerEmail = `${randomUUID()}@gmail.com`;
  const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const db1 = await openTestDatabase(), db2 = await openTestDatabase();
  const repo1 = createCricketRepository(db1, randomUUID), repo2 = createCricketRepository(db2, randomUUID);
  const userIds: string[] = [];
  const token = async (email: string) => {
    // Existing pre-verification accounts must still be able to claim a profile.
    const user = await prisma.user.create({data:{email,passwordHash:'legacy-test-account'}});
    const token = randomBytes(32).toString('hex');
    await prisma.session.create({data:{userId:user.id,tokenHash:digest(token),expiresAt:new Date(Date.now()+60000)}});
    userIds.push(user.id);
    return token;
  };
  const call = async (path: string, auth?: string, method = "GET", body?: unknown) => {
    return fetch(base + path, { method, headers: { ...(auth ? {authorization: "Bearer " + auth} : {}), "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  };
  const command = () => ({ requestId: randomUUID() });
  async function firstInnings(repo: typeof repo1, player: string, runs: number) {
    const match = await repo.createMatch({ team1Name: "Tigers", team2Name: "Rangers", oversLimit: 2, playersPerSide: 2,
      ground: "Test ground", ballType: runs === 4 ? "TENNIS" : "LEATHER", matchFormat: "LIMITED_OVERS", scheduledAt: "2026-12-01T08:00:00.000Z", wagonWheelEnabled: true,
      team1Squad: [player, "Partner"], team2Squad: ["Bowler", "Keeper"], playerLinks: [{ side: 1, name: player, email: playerEmail.toUpperCase() }] });
    const started = await repo.startMatch(match.id, { battingFirstTeam: "Tigers", strikerName: player, nonStrikerName: "Partner", bowlerName: "Bowler" });
    const firstId = started.innings[0].id;
    await repo.perform(firstId, { kind: "DELIVERY", delivery: { batRuns: runs, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: 0, completedRuns: 0, boundary: runs as 4 | 6, legal: true, faced: true, shotZone: "COVER" } }, command());
    await repo.setPublicationVisibility(match.id, true);
    return { matchId: match.id, firstId, player };
  }
  async function endMatch(repo: typeof repo1, match: {matchId:string; firstId:string; player:string}) {
    await repo.perform(match.firstId, { kind: "END_INNINGS" }, command());
    const second = await repo.startSecondInnings(match.matchId, { strikerName:"Bowler", nonStrikerName:"Keeper", bowlerName:match.player });
    const won = await repo.perform(second.id, { kind: "WICKET" }, command());
    assert.equal(won.match.status, "COMPLETED");
    return second.id;
  }
  async function publish(repo: typeof repo1, id: string, auth: string) {
    const payload = await repo.publicationPayload(id);
    assert.ok(payload);
    const response = await call("/scorebooks/matches", auth, "PUT", payload);
    assert.equal(response.status, 200, await response.clone().text());
    const receipt = await response.json() as { shareCode:string; revision:number; isPublic:boolean; updatedAt:string };
    await repo.acknowledgePublication(id, receipt);
    return { payload, receipt };
  }
  try {
    const suffix = randomUUID();
    const firstScorer = await token(`score-${suffix}@example.test`);
    const otherScorer = await token(`other-${suffix}@example.test`);
    const first = await firstInnings(repo1, "Ash", 4);
    const live = await publish(repo1, first.matchId, firstScorer);
    assert.equal((await call("/scorebooks/matches", undefined, "PUT", live.payload)).status, 401);
    const publicPath = `/public/matches/${live.receipt.shareCode}`;
    const liveData = await call(publicPath + "/data");
    assert.equal(liveData.status, 200);
    const visible = await liveData.json();
    assert.equal(visible.snapshot.innings[0].runs, 4);
    assert.equal(visible.snapshot.innings[0].deliveries[0].shotZone, "COVER");
    assert.equal(visible.snapshot.ground, "Test ground");
    assert.ok(!JSON.stringify(visible).includes(playerEmail));
    assert.doesNotMatch(JSON.stringify(visible), /emailKey|phoneKey|ownerId|"links"/);
    const page = await call(publicPath);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Kirkit scorecard/);
    const secondId = await endMatch(repo1, first);
    const final = await publish(repo1, first.matchId, firstScorer);
    const player = await token(playerEmail);
    assert.equal((await (await call("/scorebooks/profile", player)).json()).profile, null);
    assert.equal((await call("/scorebooks/profile/phone/start", player, "POST", {})).status, 410);
    await prisma.user.update({where:{email:playerEmail},data:{emailVerifiedAt:new Date()}});
    assert.equal((await (await call("/scorebooks/profile", player)).json()).stats.runs,4);
    assert.equal(final.receipt.shareCode, live.receipt.shareCode);
    assert.equal((await call("/scorebooks/matches", firstScorer, "PUT", final.payload)).status, 200);
    assert.equal((await call("/scorebooks/matches", firstScorer, "PUT", live.payload)).status, 409);
    const different = { ...final.payload, isPublic: false };
    assert.equal((await call("/scorebooks/matches", firstScorer, "PUT", different)).status, 409);
    const other = await firstInnings(repo2, "Ashish Kumar", 6);
    await endMatch(repo2, other);
    await publish(repo2, other.matchId, otherScorer);
    let my = await (await call("/scorebooks/profile", player)).json();
    assert.equal(my.stats.matches, 2);
    assert.equal(my.stats.runs, 10);
    assert.equal(my.breakdowns.find((group: { category: string; value: string }) => group.category === "ball" && group.value === "TENNIS").stats.runs, 4);
    assert.equal(my.breakdowns.find((group: { category: string; value: string }) => group.category === "ball" && group.value === "LEATHER").stats.runs, 6);
    assert.equal(my.stats.wickets, 2);
    assert.equal(my.stats.highest, 6);
    assert.equal(my.stats.fours, 1);
    assert.equal(my.stats.sixes, 1);
    assert.equal(await prisma.playerProfile.count({ where: { emailKey: emailKey(playerEmail) } }), 1);
    // Undo a match-ending wicket; the old career contribution is removed until
    // the corrected match is complete again.
    await repo1.perform(secondId, { kind: "UNDO" }, command());
    await publish(repo1, first.matchId, firstScorer);
    my = await (await call("/scorebooks/profile", player)).json();
    assert.equal(my.stats.matches, 1);
    await repo1.perform(secondId, { kind: "SCORE", runs: 1 }, command());
    await repo1.perform(secondId, { kind: "WICKET" }, command());
    await publish(repo1, first.matchId, firstScorer);
    await repo1.setPublicationVisibility(first.matchId, false);
    await publish(repo1, first.matchId, firstScorer);
    assert.equal((await call(publicPath + "/data")).status, 404);
    assert.equal((await call(publicPath)).status, 404);
    my = await (await call("/scorebooks/profile", player)).json();
    assert.equal(my.stats.matches, 2);
    assert.equal(my.stats.runsConceded, 1);
    assert.equal(my.matches.filter((item: { shareCode: string | null }) => item.shareCode === null).length, 1);
    assert.equal((await (await call("/scorebooks/profile", otherScorer)).json()).profile,null);
  } finally {
    db1.close(); db2.close();
    await prisma.publishedMatch.deleteMany({ where: { ownerId: { in: userIds } } });
    await prisma.playerProfile.deleteMany({ where: { emailKey: emailKey(playerEmail) } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
