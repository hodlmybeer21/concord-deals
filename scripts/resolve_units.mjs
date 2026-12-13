// Pass 1: resolve units for data/deals.json from Flipp item-detail fields. Throttled + cached.
import fs from 'fs'; import { createRequire } from 'module';
const require = createRequire(import.meta.url); const { resolveUnit, resolveFromName } = require('../lib/units.js');
const BASE = 'https://backflipp.wishabi.com/flipp';
const data = JSON.parse(fs.readFileSync('data/deals.json', 'utf8'));
const OV = JSON.parse(fs.readFileSync('data/unit_overrides.json', 'utf8'));
// stores whose flyer item NAMES state the package size (Costco/Target added 2026-11-29; Walmart/Sam's Club unchanged)
const NAME_STORES = new Set(['Walmart', "Sam's Club", 'Costco', 'Target']);
const details = JSON.parse(fs.readFileSync('data/item_details.json','utf8'));
const detailFor = require('../lib/flipp.js').detailFor(data,details);
const stats = {}; const map = {};
for (const [store, s] of Object.entries(data.stores)) {
  if (!s.flyer_id) continue;

  for (const d of data.deals.filter(x => x.store === store)) {
    const st = stats[store] ||= { total: 0, resolved: 0, no_match: 0, fetch_err: 0 }; st.total++;
    const it = {id:d.flipp_item_id}, det = detailFor(d);
    let r = resolveUnit(det.item || det); const ov = OV[it.id] && OV[it.id].unit ? OV[it.id] : null;
    if (!r && !ov && NAME_STORES.has(store)) {
      const n = resolveFromName(d.item);
      if (n) { d.unit = n.unit; d.unit_source = `item name: "${d.item}" (states "${n.text.trim()}") via ${BASE}/items/${it.id}`; d.flag = null; st.resolved++; st.by_name = (st.by_name || 0) + 1; map[it.id] = { unit: d.unit, unit_source: d.unit_source }; continue; }
    }
    if (r || ov) {
      d.unit = r ? r.unit : ov.unit;
      d.unit_source = r ? `${BASE}/items/${it.id} field ${r.field}: "${r.text.replace(/\s+/g, ' ').slice(0, 120)}"` : `${ov.image} (flyer image read: ${ov.note})`;
      if (r && ov) d.unit_source += ` | confirmed by flyer image ${ov.image}: ${ov.note}`;
      if (r && ov && r.unit !== ov.unit) { d.unit = null; d.unit_source = null; d.flag = `conflicting unit sources (${r.unit} vs ${ov.unit})`; st.total; continue; }
      map[it.id] = { unit: d.unit, unit_source: d.unit_source };
      if (ov && !r) st.by_image = (st.by_image || 0) + 1;
      d.flag = null; st.resolved++;
    } else { d.unit = null; d.unit_source = null; d.flag = 'unit not stated in flyer (per-lb vs each unclear)'; }
    if (0) { d.unit = null; d.unit_source = null; d.flag = 'unit not stated in flyer (per-lb vs each unclear)'; }
  }
}
fs.writeFileSync('data/units.json', JSON.stringify(map));
fs.writeFileSync('data/deals.json', JSON.stringify(data));
require('../lib/history.js').writeHistory(data);
console.log(JSON.stringify(stats, null, 1));
