import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';
import {routeCampaigns,reviewCampaign} from '../dist/campaign-routing.js';
import {buildMonthReport} from '../dist/report-periods.js';
import {buildWorkbook} from '../dist/single-report.js';

const alpha='【求人ID-ALFA】通常';
const beta='【求人ID-BETA】【求人ID-GAMMA】特集';
const row=(ref,campaign,id,spend,title='求人 c10')=>({
 key:'ref:'+ref,ref,title,campaign,company:'架空事業所',category:id?'123,'+id:'',
 url:'https://example.test/'+ref,impressions:40,clicks:10,starts:2,applications:1,spend
});
const dataset=(id,month,rows)=>({id,name:id+'.csv',start:'2026-'+month+'-01',end:'2026-'+month+'-28',rows});
const options={query:'',filter:'all',statusFilter:'all',onlyCurrent:true,sort:'spend',sortDir:-1,page:0,showDiff:true};
function setup(datasets,current=datasets[0],previous=null,applicantFiles=[]){
 const state=W.activeData(W.emptyRoot());
 Object.assign(state,{datasets,current:current.id,previous:previous?.id||'',caseGrouping:{mode:'code',prefix:'c, t'},applicantFiles});
 const periods={current,previous},entities=C.entities(previous?[previous,current]:[current]);
 let page=0;
 F.configure({state:()=>state,datasets:()=>datasets,reportPeriods:()=>periods,evalIds:()=>[current.id],
  scope:()=> 'synthetic',page:()=>page,setPage:value=>{page=value;},rulesPanel:()=>'',badge:()=>'',delta:()=>''});
 return {state,periods,entities};
}

test('compound campaign rows use the category ID once and leave raw rows intact',()=>{
 const compound=alpha+', '+beta;
 const raw=dataset('nov','11',[
  row('single',beta,'ALFA',10),
  row('move-a',compound,'ALFA',20),
  row('move-b',compound,'GAMMA',30),
  row('repeat',alpha+'， '+alpha,'ALFA',40),
  row('known-single','Ａグループ','OTHER',50),
  row('unknown-tag','Ａグループ, 別の特集','OTHER',60),
  row('unknown-id',compound,'',70),
  row('conflict',alpha+', 【求人ID-ALFA】別拠点','ALFA',80)
 ]);
 const [routed]=routeCampaigns([raw]);
 assert.deepEqual(routed.rows.map(r=>r.campaign),[beta,alpha,beta,alpha,'Ａグループ','Ａグループ',reviewCampaign,reviewCampaign]);
 assert.equal(routed.rows[1].sourceCampaign,compound);
 assert.equal(raw.rows[1].campaign,compound);
 assert.deepEqual(C.totals(routed.rows),C.totals(raw.rows));
 const older=dataset('oct','10',[row('older','別の特集','OTHER',80)]);
 assert.equal(routeCampaigns([raw,older])[0].rows[5].campaign,'Ａグループ');
 const overlap=dataset('nov-part','11',[row('other','別の特集','OTHER',80)]);
 assert.equal(routeCampaigns([raw,overlap])[0].rows[5].campaign,reviewCampaign);
});

test('real campaign filtering, multiple category IDs and workbook reflect the same rows',()=>{
 const [current]=routeCampaigns([dataset('nov','11',[
  row('a',alpha,'ALFA',10),
  row('b',beta,'BETA',20),
  row('b2',beta,'beta',7,'事務 c10'),
  row('moved',alpha+', '+beta,'GAMMA',30,'製造 c10'),
  row('unknown',beta,'',5,'軽作業 t01'),
  row('unresolved',alpha+', '+beta,'UNMATCHED',100)
 ])]);
 const {state,periods,entities}=setup([current]);
 assert.equal(C.totals(F.campaignReportSnapshot().rows).spend,172);
 assert.ok(F.campaignRoutingNotice().includes('キャンペーン要確認'));
 const picker=F.jobCampaignControls();
 assert.doesNotMatch(picker,/option[^>]*キャンペーン要確認/);
 assert.doesNotMatch(picker,/option[^>]*通常, /);

 F.setSharedCampaigns([beta]);
 const snapshot=F.jobReportSnapshot(entities,options,{includeTable:true});
 assert.equal(C.totals(snapshot.rows).spend,62);
 const headings=snapshot.lines.filter(line=>line.kind==='jobId');
 assert.deepEqual(headings.map(line=>[line.jobId,line.values.spend]),[['GAMMA',30],['BETA',27],['',5]]);
 const cases=snapshot.lines.filter(line=>line.kind==='case'&&line.caseCode==='c10');
 assert.equal(new Set(cases.map(line=>line.caseId)).size,2);
 assert.match(F.jobs(entities,options),/data-job-id-heading="GAMMA"/);
 assert.equal(F.jobReportSnapshot(entities,{...options,query:'t01'}).lines.find(line=>line.kind==='jobId').label,'求人ID未確認');
 const book=buildWorkbook({state,periods,snapshots:{jobs:snapshot},activeReport:'jobs',
  summarize:(rows,datasetId)=>F.summarizeRows(rows,{datasetId}).values,
  options:{campaigns:false,pivot:false,applicants:false,funnel:false,actions:false,sources:false}});
 const jobs=book.sheets.find(sheet=>sheet.name==='求人別実績');
 assert.equal(jobs.performance.values.spend,62);
 assert.equal(jobs.rows.find(r=>r.cells[2]?.value==='求人名').cells[3].value,'表示回数');
 const gamma=jobs.rows.findIndex(r=>r.cells[2]?.value==='求人ID　GAMMA');
 assert.ok(gamma>=0);
 assert.deepEqual(jobs.rows.slice(gamma+1,gamma+3).map(r=>r.cells.slice(0,4).map(c=>c.value)),[['c10',null,null,40],['c10',null,'製造',40]]);

 F.setSharedCampaigns([alpha]);
 const single=F.jobReportSnapshot(entities,options);
 assert.equal(single.usesJobIds,false);
 assert.ok(single.lines.some(line=>line.kind==='case'&&line.caseCode==='c10'));
});

test('the same job can change category ID across months without duplicating its applicants',()=>{
 const october=dataset('oct','10',[row('same',beta,'BETA',100)]);
 const november=dataset('nov','11',[row('same',beta,'GAMMA',300)]);
 const datasets=[october,november],current=buildMonthReport(datasets,{startMonth:'2026-10',endMonth:'2026-11'});
 const applicant=(id,date)=>({id,date,received:date,url:'https://example.test/same',route:'Indeed',tokens:[id],age:40});
 const {entities}=setup(datasets,current,null,[{name:'sample.csv',rows:[applicant('october','2026-10-11'),applicant('november','2026-11-11')]}]);
 assert.equal(current.rows.length,2);
 const snapshot=F.jobReportSnapshot(entities,options);
 const cases=snapshot.lines.filter(line=>line.kind==='case');
 assert.deepEqual(cases.map(line=>[line.jobId,line.values.spend,line.values.allApplications]),[['GAMMA',300,1],['BETA',100,1]]);
 assert.equal(F.summarizeRows(snapshot.rows).values.allApplications,2);
 assert.equal(F.summarizeRows(snapshot.rows).values.spend,400);
});


test('campaign names that differ only by tabs or spaces are one campaign, also inside multi-campaign rows',async()=>{
 const R=await import('../dist/campaign-routing.js');
 assert.equal(R.campaignDisplayName('【求人ID-MTK】\t松山支店_支店強化'),'【求人ID-MTK】松山支店_支店強化');
 assert.equal(R.campaignDisplayName('【求人ID-MTK】   松山支店_支店強化'),R.campaignDisplayName('【求人ID-MTK】松山支店_支店強化'));
 assert.equal(R.campaignDisplayName('  Tokyo   Office '),'Tokyo Office');
 assert.equal(R.campaignDisplayName('-'),'-');
 const dataset={id:'d',start:'2026-12-01',end:'2026-12-11',rows:[
  {key:'a',campaign:'【求人ID-TKMBST】\t高松ブースト',category:'1,TKMBST'},
  {key:'b',campaign:'【求人ID-TKMBST】高松ブースト, 【求人ID-MRGBST】\t丸亀ブースト',category:'2,MRGBST'},
  {key:'c',campaign:'【求人ID-MRGBST】 丸亀ブースト',category:'3,MRGBST'}]};
 const [unified]=R.unifyCampaignNames([dataset]);
 assert.deepEqual(unified.rows.map(row=>row.campaign),['【求人ID-TKMBST】高松ブースト','【求人ID-TKMBST】高松ブースト,【求人ID-MRGBST】丸亀ブースト','【求人ID-MRGBST】丸亀ブースト']);
 assert.equal(dataset.rows[0].campaign,'【求人ID-TKMBST】\t高松ブースト');
 const [routed]=R.routeCampaigns([unified]);
 assert.equal(routed.rows[1].campaign,'【求人ID-MRGBST】丸亀ブースト');
 const saved={sharedCampaigns:['【求人ID-TKMBST】 高松ブースト','【求人ID-TKMBST】高松ブースト'],campaignComparison:{baseline:'【求人ID-A】\t事務',targets:['','【求人ID-B】 受付']}};
 R.unifySavedCampaignNames(saved);
 assert.deepEqual(saved.sharedCampaigns,['【求人ID-TKMBST】高松ブースト']);
 assert.deepEqual(saved.campaignComparison,{baseline:'【求人ID-A】事務',targets:['','【求人ID-B】受付']});
});
