const test=require('node:test'),assert=require('node:assert/strict'),f=require('../lib/flipp');
test('keep empty successful IDs; identical listings with different dates never share details',async()=>{
 const data={fetched_at:new Date().toISOString(),deals:[1,2].map(id=>({item:'Milk',price:3,flipp_item_id:id,valid_from:`2026-12-1${id}`}))};
 const t=await f.fetchDetails(data.deals,{get:async url=>url.includes('/1?')?{}:{description:'1 gal'}});
 assert.deepEqual(t.items[1],{});assert.equal(f.detailFor(data,t)(data.deals[1]).description,'1 gal');
 assert.throws(()=>f.detailFor(data,{...t,items:{2:t.items[2],3:{}}}));
 assert.throws(()=>f.detailFor(data,{...t,fetched_at:'2000-01-01'}));
});
