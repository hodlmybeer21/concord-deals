const test = require('node:test'), assert = require('node:assert');
const Coop = require('../lib/coop'); const { STORES } = require('../lib/flipp'); const Cond = require('../conditions.js');
const ADS = require('./fixtures/coop-ads-2026-11-18.json'); // real /api/ads response (pages 1,3,4,6 of the Nov 18 - Dec 1 2026 flyer)
const IN = new Date('2026-11-29T12:00:00-05:00'), AFTER = new Date('2026-12-02T12:00:00-05:00'), BEFORE = new Date('2026-11-10T12:00:00-05:00');

test('co-op prices: plain, multi-buy (bundle total like Flipp), cents; anything else is rejected', () => {
  assert.deepEqual(Coop.parsePrice('3.99'), { price: 3.99, n: 1, pre: '' });
  assert.deepEqual(Coop.parsePrice('2/$8'), { price: 8, n: 2, pre: '2/' });
  assert.deepEqual(Coop.parsePrice('99¢'), { price: 0.99, n: 1, pre: '' });
  for (const x of ['', 'BOGO', 'Save 20%', '0', '1/$5x']) assert.equal(Coop.parsePrice(x), null); });
test('co-op units only from the tile SIZE text', () => {
  assert.equal(Coop.sizeUnit('8 oz. , selected varieties', { pre: '' }).unit, '8 oz pkg');
  assert.equal(Coop.sizeUnit('per pound', { pre: '' }).unit, 'lb');
  assert.equal(Coop.sizeUnit('.85-1 oz., selected varieties', { pre: '' }).unit, '0.85-1 oz pkg');
  assert.equal(Coop.sizeUnit('6 pk.-11.15 fl. oz., selected varieties', { pre: '' }).unit, '6 pk pkg');
  assert.equal(Coop.sizeUnit('10.6 oz.', { pre: '2/', price: 8 }).unit, '2/$8.00');
  assert.equal(Coop.sizeUnit('75 sq. ft.', { pre: '' }), null); });
test('co-op flyer maps into the deals schema with verbatim prices, dates, source and the availability caveat', () => {
  const { store, deals } = Coop.parseAds(ADS, IN, '2026-11-29T20:00:00.000Z');
  assert.equal(store.status, 'ok'); assert.equal(store.count, deals.length); assert.ok(deals.length >= 20);
  assert.equal(store.valid_from, '2026-11-18T05:00:00Z'); assert.equal(store.valid_to, '2026-12-02T04:59:00Z');
  for (const d of deals) {
    assert.equal(d.store, 'Concord Food Co-op'); assert.ok(d.price > 0); assert.match(d.price_text, /^(\d+\/)?\$\d+\.\d\d$/);
    assert.match(d.source_url, /^https:\/\/www\.deals\.coop\/concord-food-co-op-concord\/deals\/flyers\/coop-deals-november-18-december-1-2026\/\d+$/);
    assert.equal(d.availability, Coop.CAVEAT); assert.equal(d.valid_to, '2026-12-02T04:59:00Z'); assert.equal(d.flipp_item_id, undefined);
    assert.ok(d.unit ? d.unit_source && !d.flag : d.flag); }
  const oil = deals.find(d => d.item === 'Napa Valley Naturals Organic Extra Virgin Olive Oil');
  assert.equal(oil.price, 16.99); assert.equal(oil.unit, '25.4 fl oz pkg');
  const oys = deals.find(d => d.item === 'Crown Prince Oysters'); assert.equal(oys.price, 7); assert.equal(oys.price_text, '2/$7.00');
  assert.equal(Cond.detect(oys).each, 3.5, 'multi-buy is picked up by the existing conditional-price rules'); });
test('co-op BOGO tiles print no price: listed as unpriced, never turned into deals; duplicates collapse', () => {
  const { store, deals } = Coop.parseAds(ADS, IN);
  assert.ok(store.unpriced.some(u => u.item === 'Vital Farms Pasture-raised Large Eggs' && /buy one, get one/.test(u.offer)));
  assert.ok(!deals.some(d => d.item === 'Vital Farms Pasture-raised Large Eggs'), 'BOGO dozen has no price; the separately priced 18 ct tile is a deal');
  assert.equal(store.unpriced.filter(u => u.item === 'Vital Farms Pasture-raised Large Eggs').length, 1, 'eggs tile appears on pages 1 and 6');
  const keys = deals.map(d => `${d.item}|${d.size}|${d.price_text}`); assert.equal(new Set(keys).size, keys.length); });
test('co-op 2-week cycle: only the flyer whose window contains now is used', () => {
  assert.equal(Coop.parseAds(ADS, AFTER).store.status, 'unavailable'); assert.equal(Coop.parseAds(ADS, BEFORE).store.status, 'unavailable');
  const next = { ...ADS[0], adId: 1, startDate: '2026-12-02T05:00:00Z', endDate: '2026-12-16T04:59:00Z', title: 'next', adRoute: 'next' };
  assert.equal(Coop.parseAds([ADS[0], next], IN).store.flyer_title, ADS[0].title.replace(/\s+/g, ' '));
  assert.equal(Coop.parseAds([ADS[0], next], AFTER).store.flyer_title, 'next'); });
test('co-op fetch fails soft: errors become an unavailable status, never a throw', async () => {
  const boom = async () => { throw new Error('network down'); };
  const r = await Coop.fetchCoop(IN, { fetchImpl: boom }); assert.equal(r.store.status, 'unavailable'); assert.deepEqual(r.deals, []);
  const bad = async () => ({ ok: false, status: 403, json: async () => ({}) });
  assert.match((await Coop.fetchCoop(IN, { fetchImpl: bad })).store.reason, /auth HTTP 403/);
  let n = 0; const ok = async () => ({ ok: true, status: 200, json: async () => (n++ ? ADS : { authToken: 't' }) });
  assert.equal((await Coop.fetchCoop(IN, { fetchImpl: ok })).store.status, 'ok'); });
test('mergeCoop: live first, then a still-valid snapshot, else unavailable; other stores untouched', () => {
  const base = () => ({ stores: { Aldi: { status: 'ok', count: 1 } }, deals: [{ store: 'Aldi', item: 'x', price: 1 }] });
  const live = Coop.parseAds(ADS, IN);
  let o = Coop.mergeCoop(base(), live, null, IN); assert.equal(o.stores['Concord Food Co-op'].status, 'ok'); assert.equal(o.deals.length, 1 + live.deals.length);
  assert.deepEqual(o.stores.Aldi, { status: 'ok', count: 1 });
  const dead = { store: { status: 'unavailable', reason: 'Co+op Deals fetch failed: x' }, deals: [] };
  o = Coop.mergeCoop(base(), dead, { ...live, fetched_at: 'T' }, IN); assert.equal(o.stores['Concord Food Co-op'].from_snapshot, 'T'); assert.equal(o.deals.length, 1 + live.deals.length);
  o = Coop.mergeCoop(base(), dead, live, AFTER); assert.equal(o.stores['Concord Food Co-op'].status, 'unavailable'); assert.equal(o.deals.length, 1);
  o = Coop.mergeCoop(base(), null, { garbage: true }, IN); assert.equal(o.stores['Concord Food Co-op'].status, 'unavailable'); assert.equal(o.deals.length, 1); });
test('Flipp store list: original six unchanged, Target/Costco/Dollar General added', () => {
  assert.deepEqual(Object.keys(STORES), ['Market Basket', 'Hannaford', 'Aldi', "Shaw's", "Sam's Club", 'Walmart', 'Target', 'Costco', 'Dollar General']);
  assert.ok(STORES.Target.test('Target') && !STORES.Target.test('Targetted Deals')); assert.ok(STORES.Costco.test('Costco ') && STORES['Dollar General'].test('Dollar General'));
  assert.ok(!STORES['Market Basket'].test('Target') && !STORES.Walmart.test('Costco'));
  const c = Cond.detect({ store: 'Costco', price: 9.99 }); assert.ok(c.labels.some(l => l.type === 'member')); });
