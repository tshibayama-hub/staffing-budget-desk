import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
const entity={history:[{datasetId:'previous',impressions:100,clicks:10,applications:0,spend:1000},{datasetId:'current',impressions:0,clicks:0,applications:0,spend:0}]};
test('a missing period is distinct from a recorded zero',()=>{const absent=C.displayPeriodMetrics(entity,'missing'),zero=C.displayPeriodMetrics(entity,'current');assert.equal(absent.available,false);assert.equal(absent.clicks,null);assert.equal(absent.applications,null);assert.equal(absent.spend,null);assert.equal(zero.available,true);assert.equal(zero.clicks,0);assert.equal(zero.applications,0);assert.equal(zero.spend,0);});
test('zero applications keep recorded clicks and spend without producing zero-yen CPA',()=>{const m=C.displayPeriodMetrics(entity,'previous');assert.equal(m.clicks,10);assert.equal(m.spend,1000);assert.equal(m.applications,0);assert.equal(m.cpa,null);assert.equal(m.cvr,0);});
test('display-only missing values do not alter historical aggregation',()=>{const before=structuredClone(entity);C.displayPeriodMetrics(entity,'missing');assert.deepEqual(entity,before);assert.equal(C.periodMetrics(entity,['previous']).clicks,10);assert.equal(C.periodMetrics(entity,['missing']).clicks,0);});
test('CSV export preserves the difference between missing and zero metrics',()=>{const a=C.displayPeriodMetrics(entity,'missing'),b=C.displayPeriodMetrics(entity,'current');const csv=C.csvExport([[a.clicks,a.applications],[b.clicks,b.applications]]);assert.match(csv, /"",""\r\n"0","0"/);});

test('comparison annotations only appear for real values and preserve meaningful recorded-zero differences',async()=>{
 const T=await import('../dist/table-ui.js');
 for(const a of [null,undefined,NaN])for(const b of [0,null,undefined,1])assert.equal(T.delta(a,b),'');
 assert.equal(T.delta(4,null),'');assert.equal(T.delta(0,undefined),'');assert.match(T.delta(0,0),/差なし/);assert.match(T.delta(0,3),/−3/);assert.match(T.delta(3,0),/＋3/);
 assert.match(T.delta(.1,.05,'pct'),/＋5\.00pt/);assert.match(T.delta(500,3000,'yen',true),/up.*−¥2,500/);
});
