import type { Delivery } from './api.ts';

type Player = { id: string; playerName: string; playerType: string; runs: number; ballsFaced: number; ballsBowled: number; runsConceded: number; wicketsTaken: number; isOut: boolean; dismissal?: string | null };
type Event = { sequence: number; overNumber: number; ballNumber: number; runs: number; eventType: string; batsmanName: string; bowlerName?: string; batsmanId?: string | null; nonStrikerName?: string | null; delivery?: Delivery | null };
const rate = (runs: number, balls: number, factor: number) => balls ? Number((runs * factor / balls).toFixed(2)) : null;

function belongs(event: Event, player: Player) {
  return event.batsmanId ? event.batsmanId === player.id : event.batsmanName === player.playerName;
}
export function legacyNoBallsFaced(player: Player, events: Event[]) {
  return player.playerType === 'BATSMAN' ? events.filter(e => !e.delivery && e.eventType === 'NO_BALL' && belongs(e, player)).length : 0;
}
export function eventOutcome(event: Event) {
  const d = event.delivery;
  if (d) return { legal: d.legal, wides: d.wides, noBalls: d.noBalls, byes: d.byes, legByes: d.legByes, penalties: d.penalties,
    conceded: d.batRuns + d.wides + d.noBalls, boundary: d.boundary, wicket: !!d.dismissal && d.dismissal.type !== 'RETIRED_HURT', retired: d.dismissal?.type === 'RETIRED_HURT', dismissedName: d.dismissedName ?? event.batsmanName };
  const wide = event.eventType === 'WIDE', noBall = event.eventType === 'NO_BALL';
  return { legal: !wide && !noBall, wides: wide ? event.runs : 0, noBalls: noBall ? event.runs : 0, byes: 0, legByes: 0, penalties: 0,
    conceded: event.runs, boundary: event.eventType === 'FOUR' ? 4 : event.eventType === 'SIX' ? 6 : 0, wicket: event.eventType === 'WICKET', retired: false, dismissedName: event.batsmanName };
}

export function deliveryLabel(event: Event) {
  if (!event.delivery) return event.eventType === 'WICKET' ? 'W' : event.eventType === 'WIDE' ? 'Wd +' + event.runs : event.eventType === 'NO_BALL' ? 'Nb +' + event.runs : String(event.runs);
  const d = event.delivery;
  const parts = [d.batRuns ? String(d.batRuns) : '', d.wides ? d.wides + 'Wd' : '', d.noBalls ? d.noBalls + 'Nb' : '', d.byes ? d.byes + 'B' : '', d.legByes ? d.legByes + 'Lb' : '', d.penalties ? d.penalties + 'P' : '', d.fieldingPenalty ? d.fieldingPenalty + 'P to fielding team' : '', d.dead ? 'Dead' : '', d.dismissal ? d.dismissal.type.replaceAll('_', ' ').toLowerCase() : ''];
  return parts.filter(Boolean).join(' + ') || '0';
}

export function calculateScorecard(innings: { players: Player[]; ballEvents: Event[]; status: string; awardedPenaltyRuns?: number | null }) {
  const events = [...innings.ballEvents].sort((a, b) => a.sequence - b.sequence);
  const awarded = innings.awardedPenaltyRuns ?? 0;
  const extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalties: awarded, total: awarded };
  const overs: { over: number; runs: number; wickets: number; legalBalls: number; extras: number; totalRuns: number; totalWickets: number }[] = [];
  const fallOfWickets: { wicket: number; runs: number; overs: string; playerName: string }[] = [];
  const partnerships: { wicket: number; players: string[]; runs: number; balls: number; ended: boolean }[] = [];
  const overBowlers = new Map<number, { names: Set<string>; legal: number; runs: number }>();
  const fielding = new Map<string, { name: string; catches: number; stumpings: number; runOuts: number }>();
  let totalRuns = 0, wickets = 0, legalBalls = 0;
  let partnership = { wicket: 1, players: [] as string[], runs: 0, balls: 0, ended: false };
  for (const event of events) {
    const o = eventOutcome(event);
    const extraRuns = o.wides + o.noBalls + o.byes + o.legByes + o.penalties;
    extras.wides += o.wides; extras.noBalls += o.noBalls; extras.byes += o.byes; extras.legByes += o.legByes; extras.penalties += o.penalties; extras.total += extraRuns;
    totalRuns += event.runs;
    legalBalls += Number(o.legal);
    wickets += Number(o.wicket);
    let over = overs[overs.length - 1];
    if (!over || over.over !== event.overNumber) { over = { over: event.overNumber, runs: 0, wickets: 0, legalBalls: 0, extras: 0, totalRuns: 0, totalWickets: 0 }; overs.push(over); }
    over.runs += event.runs; over.legalBalls += Number(o.legal); over.wickets += Number(o.wicket);
    over.extras += extraRuns; over.totalRuns = totalRuns; over.totalWickets = wickets;
    const bowlingOver = overBowlers.get(event.overNumber) ?? { names: new Set<string>(), legal: 0, runs: 0 };
    if (event.bowlerName && (o.legal || o.conceded)) bowlingOver.names.add(event.bowlerName);
    bowlingOver.legal += Number(o.legal); bowlingOver.runs += o.conceded;
    overBowlers.set(event.overNumber, bowlingOver);
    const dismissal = event.delivery?.dismissal;
    const fielders = dismissal?.type === 'CAUGHT_AND_BOWLED' && event.bowlerName ? [event.bowlerName] : dismissal?.fielders ?? [];
    for (const name of new Map(fielders.map(name => [name.toLowerCase(), name])).values()) {
      const f = fielding.get(name.toLowerCase()) ?? { name, catches: 0, stumpings: 0, runOuts: 0 };
      if (dismissal?.type === 'CAUGHT' || dismissal?.type === 'CAUGHT_AND_BOWLED') f.catches++;
      else if (dismissal?.type === 'STUMPED') f.stumpings++;
      else if (dismissal?.type === 'RUN_OUT') f.runOuts++;
      fielding.set(name.toLowerCase(), f);
    }
    partnership.runs += event.runs; partnership.balls += Number(o.legal);
    for (const name of [event.batsmanName, event.nonStrikerName]) if (name && !partnership.players.includes(name)) partnership.players.push(name);
    if (o.wicket) fallOfWickets.push({ wicket: wickets, runs: totalRuns, overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`, playerName: o.dismissedName });
    if (o.wicket || o.retired) {
      partnership.ended = true; partnerships.push(partnership);
      partnership = { wicket: wickets + 1, players: [], runs: 0, balls: 0, ended: false };
    }
  }
  if (partnership.players.length) partnerships.push(partnership);
  return {
    extras, overs, fallOfWickets, partnerships, fielding: [...fielding.values()],
    runRate: rate(totalRuns + awarded, legalBalls, 6),
    batting: innings.players.filter(p => p.playerType === 'BATSMAN').map(p => {
      const balls = p.ballsFaced + legacyNoBallsFaced(p, events);
      return { id: p.id, name: p.playerName, runs: p.runs, balls, isOut: p.isOut, dismissal: p.dismissal,
        strikeRate: rate(p.runs, balls, 100),
        fours: events.filter(e => belongs(e, p) && eventOutcome(e).boundary === 4).length,
        sixes: events.filter(e => belongs(e, p) && eventOutcome(e).boundary === 6).length };
    }),
    bowling: innings.players.filter(p => p.playerType === 'BOWLER').map(p => ({
      id: p.id, name: p.playerName, runs: p.runsConceded, wickets: p.wicketsTaken,
      overs: `${Math.floor(p.ballsBowled / 6)}.${p.ballsBowled % 6}`, economy: rate(p.runsConceded, p.ballsBowled, 6),
      maidens: events.length ? [...overBowlers.values()].filter(o => o.legal === 6 && o.runs === 0 && o.names.size === 1 && o.names.has(p.playerName)).length : null,
      average: rate(p.runsConceded, p.wicketsTaken, 1), strikeRate: rate(p.ballsBowled, p.wicketsTaken, 1),
    })),
  };
}
