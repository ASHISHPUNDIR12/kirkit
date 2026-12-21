import { Router } from "express";
import { prisma } from "../services/database.js";
import { calculateMatchRatings } from "../cricket-core/matchRatings.js";
import type { PublicationSnapshot } from "../cricket-core/publicationTypes.js";
import {
  getCachedPublicScore,
  publicRateLimit,
  setCachedPublicScore,
} from "../services/publicScoreCache.js";

export const publicScoreRouter = Router();
publicScoreRouter.use(publicRateLimit());
const validCode = /^[a-zA-Z0-9_-]{24}$/;

async function loadPublicScore(code: string) {
  if (!validCode.test(code)) return null;
  const cached = getCachedPublicScore(code);
  if (cached) return cached;
  const score = await prisma.publishedMatch.findFirst({
    where: { shareCode: code, isPublic: true },
    select: { snapshot: true, revision: true, updatedAt: true },
  });
  if (!score) return setCachedPublicScore(code, { found: false });
  const snapshot = score.snapshot as PublicationSnapshot;
  return setCachedPublicScore(code, {
    found: true,
    revision: score.revision,
    updatedAt: score.updatedAt,
    snapshot,
    ratings: calculateMatchRatings(snapshot),
  });
}

publicScoreRouter.get("/:shareCode/data", async (request, response) => {
  try {
    const entry = await loadPublicScore(request.params.shareCode);
    if (!entry || !entry.found) {
      response.status(404).json({ error: "Scorecard is unavailable." });
      return;
    }
    const tag = `"${entry.revision}"`;
    response.setHeader("ETag", tag);
    response.setHeader(
      "Cache-Control",
      entry.completed
        ? "public, max-age=30, stale-while-revalidate=60"
        : "public, max-age=2, stale-while-revalidate=5",
    );
    if (request.get("If-None-Match") === tag) {
      response.status(304).end();
      return;
    }
    response.json({
      snapshot: entry.snapshot,
      revision: entry.revision,
      updatedAt: entry.updatedAt,
      ratings: entry.ratings,
    });
  } catch {
    response.status(503).json({ error: "Scorecard temporarily unavailable." });
  }
});
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!,
  );

function formatInningsSummary(inning: PublicationSnapshot["innings"][number]) {
  return `${inning.battingTeamName} ${inning.runs}/${inning.wickets} (${inning.completedOvers}.${inning.ballsInCurrentOver})`;
}

export function buildScorecardMeta(snapshot: PublicationSnapshot) {
  const first = snapshot.innings[0];
  const second = snapshot.innings[1];
  let title: string;
  if (second) {
    title = `${formatInningsSummary(second)} vs ${second.bowlingTeamName} — Kirkit`;
  } else if (first) {
    title = `${formatInningsSummary(first)} vs ${first.bowlingTeamName} — Kirkit`;
  } else {
    title = `${snapshot.team1Name} vs ${snapshot.team2Name} — Kirkit`;
  }

  const parts: string[] = [];
  if (snapshot.result) {
    parts.push(snapshot.result);
  } else if (snapshot.status === "COMPLETED") {
    parts.push("Match complete");
  } else if (snapshot.status === "CREATED") {
    parts.push(`Upcoming · ${snapshot.oversLimit} overs`);
  } else if (snapshot.target !== null) {
    parts.push(`Live · Target ${snapshot.target}`);
  } else {
    parts.push(`Live · ${snapshot.oversLimit} overs`);
  }
  if (first && second) {
    parts.push(`1st inn: ${formatInningsSummary(first)}`);
  }
  if (snapshot.ground) parts.push(snapshot.ground);
  return {
    title,
    description: parts.join(" · "),
  };
}

function renderScorePage(snapshot: PublicationSnapshot) {
  const meta = buildScorecardMeta(snapshot);
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<meta name="theme-color" content="#102E26">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Kirkit">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta name="twitter:card" content="summary">`,
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
  ].join("");
  return scorePage.replace("<title>Kirkit scorecard</title>", tags);
}

publicScoreRouter.get("/:shareCode", async (request, response) => {
  try {
    const entry = await loadPublicScore(request.params.shareCode);
    if (!entry || !entry.found) {
      response.status(404).send("Scorecard is unavailable.");
      return;
    }
    response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    response.type("html").send(renderScorePage(entry.snapshot));
  } catch { response.status(503).send("Scorecard temporarily unavailable."); }
});

// User-supplied values only enter text nodes. No private participant or account
// records are sent to this page.
const scorePage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kirkit scorecard</title>
<style>
*{box-sizing:border-box}body{font:15px/1.5 system-ui,sans-serif;background:#f3f6f4;color:#12261f;margin:0}main{max-width:760px;margin:auto;padding:18px}header{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 0 18px}header strong{font-size:22px;font-weight:900;letter-spacing:-.5px}#status{font-size:12px;color:#5d7067;text-align:right}.hero{background:#102e26;color:#fff;border:1px solid #102e26;border-radius:20px;padding:18px;margin-bottom:14px}.hero h1{margin:0;font-size:25px;line-height:1.25}.hero p{margin:5px 0 0}.card{background:#fff;border:1px solid #dde6e0;border-radius:18px;padding:15px;margin:12px 0}.card h2{font-size:18px;margin:0}.score{color:#24674b;font-size:36px;font-weight:850;line-height:1.15;margin:6px 0}.muted{color:#5d7067;font-size:13px}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;white-space:nowrap}th,td{padding:10px 7px;text-align:right;border-bottom:1px solid #dde6e0}th:first-child,td:first-child{text-align:left;font-weight:700}th{background:#e9efeb;font-size:11px}h3{margin:18px 0 6px;font-size:15px}.balls{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0}.ball{background:#e9efeb;padding:7px 10px;border-radius:16px;font-size:12px;font-weight:700}.error{color:#a42b25}footer{font-size:12px;color:#5d7067;text-align:center;margin:22px 0} 
</style></head><body><main><header><strong>KIRKIT</strong><span id="status" role="status">Loading scorecard…</span></header><div id="match"></div><footer>Scores update when the scorer syncs. Offline scoring may delay updates.</footer></main>
<script>
let lastRevision=-1,lastUpdated="",completed=false;
const statusNode=document.getElementById('status'), matchNode=document.getElementById('match');
function el(tag,value,cls){const node=document.createElement(tag);if(value!==undefined&&value!==null)node.textContent=String(value);if(cls)node.className=cls;return node;}
function table(headers,rows){const wrapper=el('div',null,'scroll'), t=el('table'),head=el('thead'),tr=el('tr');for(const h of headers)tr.append(el('th',h));head.append(tr);t.append(head);const body=el('tbody');for(const row of rows){const r=el('tr');for(const cell of row)r.append(el('td',cell??'—'));body.append(r);}t.append(body);wrapper.append(t);return wrapper;}
function render(match,ratings){const root=document.createDocumentFragment(),hero=el('section',null,'hero');hero.append(el('h1',match.team1Name+' vs '+match.team2Name),el('p',match.result??(match.status==='CREATED'?'Upcoming match':match.status==='COMPLETED'?'Match complete':'Match in progress')));const details=[match.ground,match.ballType,match.pitchType,match.matchFormat?.replaceAll('_',' '),match.scheduledAt?new Date(match.scheduledAt).toLocaleString():null].filter(Boolean);if(details.length)hero.append(el('p',details.join(' | ')));if(match.target!==null)hero.append(el('p','Target '+match.target));root.append(hero);
if(ratings?.rankings.length){const summary=el('section',null,'card');summary.append(el('h2','Kirkit match ratings'));if(ratings.playerOfMatch)summary.append(el('p','Player of the match: '+ratings.playerOfMatch.name));summary.append(table(['Player','Bat','Bowl','Field','Total'],ratings.rankings.map(p=>[p.name+' ('+p.team+')',p.batting,p.bowling,p.fielding,p.total])));root.append(summary);}
for(const inning of match.innings){const card=el('section',null,'card'),s=inning.scorecard;card.append(el('h2',inning.battingTeamName),el('div',inning.runs+'/'+inning.wickets,'score'),el('div',inning.completedOvers+'.'+inning.ballsInCurrentOver+' overs · CRR '+(s.runRate??'—'),'muted'));
const balls=el('div',null,'balls');for(const d of inning.deliveries.slice(-6))balls.append(el('span',d.label,'ball'));card.append(balls);
card.append(el('h3','Batting'),table(['Batter','R','B','4s','6s','SR'],s.batting.map(p=>[p.name+(p.isOut?'':' *'),p.runs,p.balls,p.fours,p.sixes,p.strikeRate])));
card.append(el('p','Extras '+s.extras.total+' · Wd '+s.extras.wides+' · Nb '+s.extras.noBalls+' · B '+(s.extras.byes??0)+' · Lb '+(s.extras.legByes??0)+' · P '+(s.extras.penalties??0),'muted'));
card.append(el('h3','Bowling'),table(['Bowler','O','M','R','W','Econ'],s.bowling.map(p=>[p.name,p.overs,p.maidens,p.runs,p.wickets,p.economy])));
if(s.fielding?.length)card.append(el('h3','Fielding'),table(['Fielder','Catches','Stumpings','Run-outs'],s.fielding.map(p=>[p.name,p.catches,p.stumpings,p.runOuts])));
if(s.fallOfWickets.length)card.append(el('h3','Fall of wickets'),table(['Batter','Score','Over'],s.fallOfWickets.map(p=>[p.playerName,p.runs+'/'+p.wicket,p.overs])));
if(inning.deliveries.length)card.append(el('h3','Ball by ball'),table(['Ball','Batter','Bowler','Event'],inning.deliveries.slice().reverse().map(d=>[(d.overNumber-1)+'.'+d.ballNumber,d.batsmanName,d.bowlerName,d.label])));
root.append(card);}matchNode.replaceChildren(root);}
async function refresh(){try{const r=await fetch((location.pathname.endsWith('/')?location.pathname.slice(0,-1):location.pathname)+'/data',{cache:'no-store',headers:lastRevision>=0?{'If-None-Match':'"'+lastRevision+'"'}:{}});if(r.status===304){statusNode.textContent=lastUpdated;return;}if(r.status===404){matchNode.replaceChildren(el('p','This scorecard is no longer public.','error'));statusNode.textContent='Unavailable';lastRevision=-1;return;}if(!r.ok)throw Error();const data=await r.json();if(data.revision!==lastRevision){render(data.snapshot,data.ratings);lastRevision=data.revision;completed=data.snapshot.status==="COMPLETED";}lastUpdated='Updated '+new Date(data.updatedAt).toLocaleTimeString();statusNode.textContent=lastUpdated;}catch{statusNode.textContent='Connection lost · last synced score';}}
async function poll(){await refresh();setTimeout(poll,document.hidden||completed?30000:5000);}poll();
</script></body></html>`;
