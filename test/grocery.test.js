const {test}=require('node:test'),assert=require('node:assert/strict'),{match}=require('../match.js');
test('individual offer window overrides week-long flyer',()=>{
 const {active}=require('../lib/flipp');const d={valid_from:'2026-12-17T00:00:00-05:00',valid_to:'2026-12-19T23:59:59-05:00'};
 assert.equal(active(d,new Date('2026-12-13T10:00:00Z')),false);
 assert.equal(active(d,new Date(d.valid_from)),true);
 assert.equal(active(d,new Date('2026-12-20T05:00:00Z')),false);
});
test('milk is not almond beverage or butter',()=>{
 const products=["Eggland's Best Cage Free White Eggs 12 ct. or Almond Breeze Milk 64 oz.",'Meyenberg Goat Milk Butter','Fairlife 52-oz. milk.'].map((item,i)=>({item,price:i+1,store:'shop'+i}));
 assert.deepEqual(Object.keys(match('milk',products).byStore),['shop2']);
 assert.equal(match('almond breeze milk',products).best.store,'shop0');
 assert.equal(match('goat milk butter',products).best.store,'shop1');
});
