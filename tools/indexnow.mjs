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

/* The key file must be live before submitting, or the engines reject it. */
const live = await fetch(`https://${HOST}/${keyFile}`).then(r => r.ok ? r.text() : '').catch(() => '');
if (live.trim() !== key) { console.error(`Key file not live yet at https://${HOST}/${keyFile}`); process.exit(1); }

const xml = await fetch(`https://${HOST}/sitemap.xml`).then(r => r.text());
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'));
if (!urlList.length) { console.error('Sitemap has no URLs.'); process.exit(1); }

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList })
});
/* 200 = accepted, 202 = accepted, key validation pending */
console.log(`IndexNow: submitted ${urlList.length} URLs -> HTTP ${res.status} ${res.statusText}`);
if (res.status >= 400) { console.log(await res.text().catch(() => '')); process.exit(1); }
