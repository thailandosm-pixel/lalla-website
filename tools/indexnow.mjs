#!/usr/bin/env node
/* ============================================================
   Tell search engines about every page (IndexNow)
   ------------------------------------------------------------
   IndexNow is a free, no-account protocol used by Bing, Yandex,
   Seznam and Naver; Bing's index also feeds DuckDuckGo, Yahoo,
   Ecosia and ChatGPT search. Google does not use it - for Google,
   the sitemap in Search Console is the route.

   Proof of ownership is the key file at the site root
   (<key>.txt, containing the key). This reads the LIVE sitemap,
   so it must run after a deploy:

       node tools/indexnow.mjs

   CI runs it after every successful deploy (deploy.yml).
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'lallathailand.com';
const keyFile = fs.readdirSync(ROOT).find(f => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) { console.error('No IndexNow key file (<32 hex>.txt) at the site root.'); process.exit(1); }
const key = fs.readFileSync(path.join(ROOT, keyFile), 'utf8').trim();

/* The key file must be live before submitting, or the engines reject it.
   Report the real reason on failure - a network or certificate error is
   not the same as the file being missing. */
let live = '';
try {
  const r = await fetch(`https://${HOST}/${keyFile}`);
  live = r.ok ? await r.text() : '';
  if (!r.ok) console.error(`Key file returned HTTP ${r.status}`);
} catch (e) {
  /* e.g. UNABLE_TO_GET_ISSUER_CERT_LOCALLY: this machine's Node cannot
     verify HTTPS certificates (seen on the owner's Mac). CI is unaffected. */
  console.error(`Could not fetch the key file: ${e.cause?.code || e.message}`);
  process.exit(1);
}
if (live.trim() !== key) { console.error(`Key file at https://${HOST}/${keyFile} does not contain the key yet`); process.exit(1); }

const xml = await fetch(`https://${HOST}/sitemap.xml`).then(r => r.text());
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'));
if (!urlList.length) { console.error('Sitemap has no URLs.'); process.exit(1); }

/* 200 = accepted, 202 = accepted with key validation pending.
   403 straight after a key file first goes live means the engine has not
   seen it yet (happened on 2026-11-27) - wait and retry. */
const body = JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList });
let res;
for (let attempt = 1; attempt <= 4; attempt++) {
  res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body });
  console.log(`IndexNow attempt ${attempt}: ${urlList.length} URLs -> HTTP ${res.status} ${res.statusText}`);
  if (res.status !== 403 || attempt === 4) break;
  await new Promise(r => setTimeout(r, 90_000));
}
if (res.status >= 400) { console.log(await res.text().catch(() => '')); process.exit(1); }
