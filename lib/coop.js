// Concord Food Co-op (South Main St, Concord NH) weekly specials from Co+op Deals (https://www.deals.coop), the National Co-op
// Grocers ad viewer. The site is an SPA over the ecomadviewer.com store API (found in the deals.coop JS bundle):
//   POST https://www.ecomadviewer.com/<storeRoute>/api/account/authenticate  -> { authToken }   (anonymous, no account)
//   GET  https://www.ecomadviewer.com/<storeRoute>/api/ads  (Bearer authToken)          -> [ad] with adPages[].adSpaces[].adComponents[]
// Each ad space carries the flyer's own BRAND / TITLE / SIZE / PRICE text; prices are copied verbatim, never computed.
// Flyers run ~2 weeks (e.g. Nov 18 - Dec 1); the ad whose start/end window contains "now" is used. BOGO tiles print no price,
// so they are listed under `unpriced` and never turned into deals. Co+op Deals is a regional (NCG Northeast) flyer: the site says
// "Some items may not be available at all stores", so every deal carries an `availability` caveat (not `flag`, which the app
// reserves for unit problems and uses to drop items from matching).
const { resolveUnit } = require('./units.js');
const STORE = 'Concord Food Co-op';
const ROUTE = 'concord-food-co-op-concord'; // storeId 9359, 24 South Main St., Concord NH (from /api/stores?clientToken=ncga)
const API = `https://www.ecomadviewer.com/${ROUTE}/api`;
const SITE = `https://www.deals.coop/${ROUTE}/deals/flyers`;
const IMG = n => n ? `https://images.ecomadviewer.com/OCPS/ncga/ads/${n.substring(0, 1)}/${n}.png` : null;
const CAVEAT = 'Co+op Deals regional flyer: may not be carried at the Concord store';
const norm = s => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

// "3.99" -> {price 3.99}; "2/$8" -> {price 8, n 2} (multi-buy total, same convention as Flipp: price = bundle price, pre "2/")
function parsePrice(raw) {
  const s = norm(raw).replace(/^\$/, '');
  let m = s.match(/^(\d+)\s*\/\s*\$?(\d+(?:\.\d{1,2})?)$/);
  if (m && +m[1] > 1 && +m[2] > 0) return { price: +m[2], n: +m[1], pre: `${m[1]}/` };
  m = s.match(/^(\d+(?:\.\d{1,2})?)$/);
  if (m && +m[1] > 0) return { price: +m[1], n: 1, pre: '' };
  m = s.match(/^(\d{1,2})\s*¢$/); // cents-only tile
  if (m && +m[1] > 0) return { price: +m[1] / 100, n: 1, pre: '' };
  return null;
}
// Unit from the tile's SIZE text only (lib/units.js rules, plus the co-op's own wordings: "per pound", "each", ".85 oz", "6 pk.-12 fl. oz.").
function sizeUnit(size, pr) {
  const s = norm(size);
  if (pr && pr.pre) return resolveUnit({ description: s, pre_price_text: pr.pre, price: pr.price });
  if (/^(per\s+)?(pound|lb)\.?\b/i.test(s)) return { unit: 'lb', field: 'description', text: s };
  if (/^(per\s+)?(each|ea)\.?\b/i.test(s)) return { unit: 'each', field: 'description', text: s };
  let m = s.match(/^(\d+)\s*(?:pk|pack|ct)\.?\s*-/i); if (m) return { unit: `${m[1]} pk pkg`, field: 'description', text: s };
  const r = resolveUnit({ description: s.replace(/^\./, '0.') }); return r ? { ...r, text: s } : null;
}
function pickAd(ads, now) {
  const cur = (ads || []).filter(a => !a.isDeleted && new Date(a.startDate) <= now && new Date(a.endDate) >= now);
  return cur.sort((a, b) => (new Date(a.endDate) - new Date(a.startDate)) - (new Date(b.endDate) - new Date(b.startDate)))[0] || null;
}
// parseAds(ads, now, fetched_at) -> { store: status, deals }
function parseAds(ads, now = new Date(), fetched_at = new Date().toISOString()) {
  const ad = pickAd(ads, now);
  if (!ad) return { store: { status: 'unavailable', reason: 'No current Co+op Deals flyer for Concord' }, deals: [] };
  const deals = [], unpriced = [], seen = new Set();
  for (const p of ad.adPages || []) for (const sp of p.adSpaces || []) {
    const v = {}; const comps = sp.adComponents || [];
    for (const c of comps) if (c.componentType === 'PRODUCTDETAILS' || c.componentType === 'PRICE') (v[c.componentName] ||= norm(c.componentValue));
    const brand = v.BRAND || '', title = v.TITLE || '', size = v.SIZE || '';
    if (!title) continue;
    const item = norm(`${brand && !title.toLowerCase().startsWith(brand.toLowerCase()) ? brand + ' ' : ''}${title}`);
    const pr = v.PRICE ? parsePrice(v.PRICE) : null;
    const src = `${SITE}/${ad.adRoute}/${p.pageNumber}`;
    if (!pr) { const bogo = comps.some(c => /BOGO/i.test(c.componentValue || '')); const k = `u|${item}|${size}`;
      if (!seen.has(k)) { seen.add(k); unpriced.push({ item, size: size || null, offer: bogo ? 'buy one, get one free (no price printed)' : (v.PRICE ? `price text not parsed: "${v.PRICE}"` : 'no price printed'), source_url: src }); }
      continue; }
    const key = `${item}|${size}|${pr.price}|${pr.n}`; if (seen.has(key)) continue; seen.add(key);
    const r = sizeUnit(size, pr);
    const pic = comps.find(c => c.componentName === 'PICTURE');
    deals.push({ item, price: pr.price, price_text: `${pr.pre}$${pr.price.toFixed(2)}`, pre_price_text: pr.pre || undefined, size: size || null,
      unit: r ? r.unit : null, unit_source: r ? `Co+op Deals flyer ${r.field === 'description' ? 'SIZE' : 'PRICE'} text: "${r.field === 'description' ? size : v.PRICE}"` : null,
      coop_space_id: sp.adSpaceId, image_url: pic ? IMG(pic.componentValue) : null, store: STORE,
      valid_from: sp.startDate || ad.startDate, valid_to: sp.endDate || ad.endDate, source_url: src, source: 'flyer', fetched_at,
      availability: CAVEAT, flag: r ? null : 'unit not stated in flyer (per-lb vs each unclear)' });
  }
  const status = deals.length
    ? { status: 'ok', source: 'flyer', flyer_id: `coop-${ad.adId}`, flyer_title: norm(ad.title), valid_from: ad.startDate, valid_to: ad.endDate, count: deals.length,
        source_url: `${SITE}/${ad.adRoute}/1`, note: CAVEAT, unpriced }
    : { status: 'unavailable', reason: 'Co+op Deals flyer had no readable prices' };
  return { store: status, deals };
}
async function fetchCoop(now = new Date(), { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const fetched_at = new Date().toISOString(); const UA = { 'User-Agent': 'Mozilla/5.0 concord-deals' };
  try {
    const a = await fetchImpl(`${API}/account/authenticate`, { method: 'POST', headers: { ...UA, 'Content-Length': '0' }, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    if (!a.ok) throw new Error(`auth HTTP ${a.status}`);
    const { authToken } = await a.json(); if (!authToken) throw new Error('auth: no token');
    const r = await fetchImpl(`${API}/ads`, { headers: { ...UA, Authorization: `Bearer ${authToken}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(`ads HTTP ${r.status}`);
    return parseAds(await r.json(), now, fetched_at);
  } catch (e) { return { store: { status: 'unavailable', reason: `Co+op Deals fetch failed: ${String(e.message || e).slice(0, 160)}` }, deals: [] }; }
}
module.exports = { STORE, ROUTE, CAVEAT, parsePrice, sizeUnit, pickAd, parseAds, fetchCoop };
// mergeCoop(out, live, snap, now): adds the Co-op to an /api/deals payload. Live data first; else the committed snapshot
// (data/coop_deals.json, written by `npm run snapshot`) while its flyer is still valid; else an 'unavailable' store entry.
// Never throws and never touches other stores' entries or deals.
function mergeCoop(out, live, snap, now = new Date()) {
  try {
    if (live && live.store && live.store.status === 'ok' && live.deals.length) { out.stores[STORE] = live.store; out.deals.push(...live.deals); return out; }
    if (snap && snap.store && snap.store.status === 'ok' && Array.isArray(snap.deals) && snap.deals.length && new Date(snap.store.valid_to) >= now) {
      out.stores[STORE] = { ...snap.store, from_snapshot: snap.fetched_at || null };
      out.deals.push(...snap.deals.filter(d => !d.valid_to || new Date(d.valid_to) >= now)); return out; }
    out.stores[STORE] = (live && live.store) || { status: 'unavailable', reason: 'fetch failed' };
  } catch { try { out.stores[STORE] = { status: 'unavailable', reason: 'merge failed' }; } catch {} }
  return out;
}
module.exports.mergeCoop = mergeCoop;
