// VRMG Weather Analysis: hourly updater (runs in GitHub Actions, Node 20+).
// Fetches the newest Gan METARs (aviationweather.gov, Ogimet, Iowa Environmental Mesonet) and the TAF,
// blends them into the record with the page's own engine, and writes the site to _site/:
//   data.json  the whole record (what the page's charts and forecast learn from)
//   live.json  the latest METARs, the TAF and which sources answered
import fs from 'node:fs';
import path from 'node:path';

const OUT = '_site';
const UA = {'User-Agent': 'vrmg-weather-analysis (GitHub Actions; personal aviation weather page)'};
const now = Date.now();

/* the shared METAR engine, taken from index.html so page and updater never disagree */
const html = fs.readFileSync('index.html', 'utf8');
const a = html.indexOf('/* VRMG Weather Analysis: shared METAR engine.');
const b = html.indexOf('if (typeof module', a);
if (a < 0 || b < 0) throw new Error('Could not find the METAR engine in index.html');
const engineSrc = html.slice(a, html.indexOf('\n', b) + 1);
const E = (() => { const module = {exports: {}}; new Function('module', engineSrc)(module); return module.exports; })();

/* the starting record: the newest of the live site, data.json in the repo, and the copy inside index.html */
const lineOf = (re) => { const m = html.match(re); return m ? m[1] : null; };
async function getText(url, ms = 45000){
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, {headers: UA, signal: ac.signal}); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
  finally { clearTimeout(t); }
}
const candidates = [];
const site = (process.env.SITE_URL || '').replace(/\/?$/, '/');
if (process.env.SITE_URL){
  try { const d = JSON.parse(await getText(site + 'data.json?t=' + now)); if (d && d.data) candidates.push(['live site', d]); }
  catch (err){ console.log('Live site data.json not read:', err.message); }
}
try { const d = JSON.parse(fs.readFileSync('data.json', 'utf8')); if (d && d.data) candidates.push(['repo data.json', d]); } catch (err) {}
{ const base = lineOf(/^const BASE = (\{.*\});\s*$/m), mms = lineOf(/^let MMS = (\{.*\});\s*$/m);
  if (base) candidates.push(['index.html', {data: JSON.parse(base), mms: mms ? JSON.parse(mms) : null}]); }
if (!candidates.length) throw new Error('No starting record found');
let start = candidates[0];
for (const c of candidates) if (E.isNewer(c[1].data, start[1].data)) start = c;
console.log('Starting record:', start[0], '| last hour', E.isoD(E.localOf(start[1].data.last)), '| updated', start[1].data.updated);
const S = E.decode(start[1].data), MMS = start[1].mms || (candidates.find(c => c[1].mms) || [])[1]?.mms || null;
const before = E.countHours(S);

/* new reports, from two days before the last stored hour */
const from = new Date(Math.min(now - 2 * 864e5, E.EPOCH + (S.last - 48) * 36e5));
const status = {}, rows = [];
async function source(name, url, parse){
  try { const txt = await getText(url); const {H, rows: rs} = parse(txt); const n = E.mergeInto(S, H, name, now);
    rows.push(...rs); status[name] = {ok: rs.length > 0, n: rs.length, added: n}; console.log(`${name}: ${rs.length} reports, ${n} new hours`); }
  catch (err){ status[name] = {ok: false}; console.log(`${name}: failed (${err.message})`); }
}
await source('iem', E.iemUrl(from, false, now), t => E.parseIEM(t));
await source('ogimet', E.ogimetUrl(from, now), t => E.parseOgimet(t));
await source('awc', E.AWC_METAR, t => E.parseAWC(t, now));   // last, so aviationweather.gov wins any tie

let taf = null;
try { const t = (await getText(E.AWC_TAF)).trim(); if (/\bTAF\b/.test(t) || /VRMG\s+\d{6}Z/.test(t)){ taf = {raw: t.split(/\n(?=TAF\b)/)[0].replace(/\s+/g, ' ').trim()}; status.taf = {ok: true}; } else status.taf = {ok: false}; }
catch (err){ status.taf = {ok: false}; console.log('TAF failed:', err.message); }

/* live.json: the last 72 hours of reports, one per time */
const seen = new Map();
for (const r of rows){ if (now - r.t > 72 * 36e5 || r.t > now + 36e5) continue; const k = r.t + (r.speci ? 's' : ''); if (!seen.has(k) || r.raw.length > seen.get(k).raw.length) seen.set(k, r); }
const metars = [...seen.values()].sort((x, y) => x.t - y.t).map(r => ({t: new Date(r.t).toISOString(), raw: r.raw, speci: !!r.speci}));
const live = {generated: new Date(now).toISOString(), metars, taf, status};

/* write the site */
fs.rmSync(OUT, {recursive: true, force: true}); fs.mkdirSync(OUT, {recursive: true});
for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'CNAME', '.nojekyll'])
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(OUT, f));
fs.writeFileSync(path.join(OUT, 'data.json'), JSON.stringify({data: E.encode(S), mms: MMS}));
fs.writeFileSync(path.join(OUT, 'live.json'), JSON.stringify(live));
console.log(`Record: ${before} -> ${E.countHours(S)} hours, last ${E.isoD(E.localOf(S.last))}; live.json: ${metars.length} reports, TAF ${taf ? 'yes' : 'no'}`);
