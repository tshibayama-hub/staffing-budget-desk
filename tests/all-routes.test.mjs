import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as A from '../dist/applicants.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';

const ad=(month,rows)=>C.makeDataset({id:month,name:month+'.csv',start:month+'-01',end:month+'-10',csv:'求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募数,費用\n'+rows.join('\n')});
const record=(id,route,job,qualification,person=id,date='2026-11-02')=>({id,date,received:date+' 10:00:00',route,url:'https://example.test/'+job,campaignCode:'X',title:'事務',age:40,status:'選考中',tokens:[person],qualification});
function fixture(){
 const current=ad('2026-11',['事務 c100,【求人ID-X】事務,a,https://example.test/a,1000,100,2,6000','入力 c100,【求人ID-X】事務,b,https://example.test/b,100,10,0,0']),previous=ad('2026-10',['事務 c100,【求人ID-X】事務,a,https://example.test/a,500,50,1,3000']);
 const rows=[record('i1','Indeed','a','valid'),record('i2','インディード','a','invalid'),record('box','求人ボックス','a','valid'),record('stand','スタンバイ','b','valid'),record('google','Google','b','invalid'),record('again','Google','b','valid','i1','2026-11-03'),record('unmatched','求人ボックス','changed','valid'),record('old1','Indeed','a','valid','old1','2026-10-02'),record('old2','Google','a','valid','old2','2026-10-03')];
 const state=W.normalizeAnalysis(W.blankAnalysis());state.datasets=[previous,current];state.current=current.id;state.previous=previous.id;state.ageReference={max:59};state.caseGrouping={mode:'code',prefix:'c'};state.applicantFiles=[{id:'all',name:'all.csv',rows},{id:'overlap',name:'overlap.csv',rows:[rows[2]]}];state.sa.briefs.branch={definition:'必要な資格と勤務時間を確認済み'};const entities=C.entities(state.datasets);
 F.configure({state:()=>state,datasets:()=>state.datasets,evalIds:()=>[current.id],entities:()=>entities,place:()=> '検証会社／検証支店'});F.invalidate();return {state,current,previous,entities};
}

test('Indeed and all-route counts stay separate; matched application events are deduplicated by record, people by first application',()=>{
 const {state,current,entities}=fixture(),report=A.matchApplicants(state.applicantFiles,[current],{route:'all'}),stats=A.applicantStats(report,{applications:2,spend:6000,reconcileRoute:'indeed',definitionForCampaign:()=> '必要資格を確認'});
 assert.equal(stats.allApplications,6);assert.equal(stats.indeedMatched,2);assert.equal(stats.people,5);assert.equal(stats.duplicates,1);assert.equal(report.unmatched.length,1);assert.equal(stats.qualified,3);assert.equal(stats.qualifiedRate,3/5);assert.equal(stats.qualifiedCPA,2000);
 let model=F.analysisModel(entities);assert.equal(model.rows.length,2);assert.equal(model.values.applications,2);assert.equal(model.values.allApplications,6);assert.equal(model.values.allCvr,6/110);assert.equal(model.values.allCpa,1000);assert.equal(model.values.qualified,3);assert.equal(model.values.ageCount,5);
 const external=model.rows.find(r=>r.ref==='b');assert.equal(external.values.applications,0);assert.equal(external.values.allApplications,3);assert.equal(external.values.allCpa,0);assert.equal(external.values.qualified,1);
 state.analysisSettings.mode='campaigns';model=F.analysisModel(entities);assert.equal(model.rows.length,1);assert.equal(model.values.allApplications,6);state.analysisSettings.mode='cases';model=F.analysisModel(entities);assert.equal(model.rows.length,1);assert.equal(model.rows[0].jobs.length,2);assert.equal(model.values.allApplications,6);assert.equal(model.metrics.spend,6000);
});

test('CSV exports use each period own all-route applicant cohort and never double-sum subtotals',()=>{
 const {entities}=fixture(),rows=F.exportJobRows(entities,{query:'',filter:'all',statusFilter:'all',onlyCurrent:false,sort:'spend',sortDir:-1}),header=rows[0],a=rows.find(r=>r[0]==='事務'&&r[header.indexOf('案件グループ')]==='c100');
 const b=rows.find(r=>r[0]==='入力'),people=header.indexOf('全経路応募者数（重複除外）');
 assert.equal(a[header.indexOf('Indeed応募数')],2);assert.equal(a[people],3);assert.equal(a[header.indexOf('全経路応募単価（重複除外）')],2000);
 assert.equal(a[header.indexOf('比較期間全経路応募者数（重複除外）')],2);assert.equal(a[header.indexOf('比較期間全経路応募単価（重複除外）')],1500);
 assert.equal(b[people],2);assert.equal(b[header.indexOf('全経路応募率（重複除外）')],2/10);
 assert.equal(rows.slice(1).reduce((n,r)=>n+r[people],0),5);assert.ok(!JSON.stringify(rows).includes('NaN'));
});

test('missing applicant data or qualification is unknown; age and selection status do not invent qualification',()=>{
 const {state,entities}=fixture();state.applicantFiles=[];F.invalidate();let model=F.analysisModel(entities);assert.equal(model.values.allApplications,null);assert.equal(model.values.allCvr,null);assert.equal(model.values.allCpa,null);assert.equal(model.values.qualified,null);
 const row=record('only','Indeed','a','unknown');state.applicantFiles=[{name:'partial',rows:[row]}];F.invalidate();model=F.analysisModel(entities);assert.equal(model.values.allApplications,1);assert.equal(model.values.qualified,null);assert.equal(model.values.qualificationUnknown,1);row.qualification='valid';state.sa.briefs.branch.definition='';F.invalidate();assert.equal(F.analysisModel(entities).values.qualified,null);state.sa.briefs.branch.definition='必要な資格を確認';F.invalidate();assert.equal(F.analysisModel(entities).values.qualified,1);
});

test('a different month applicant file cannot turn an unavailable comparison into zero applicants',()=>{
 const {state,entities}=fixture();state.applicantFiles=[{name:'november.csv',month:'2026-11',rows:[record('nov','Indeed','a','valid')]}];F.invalidate();const exported=F.exportJobRows(entities,{query:'',filter:'all',statusFilter:'all',onlyCurrent:false,sort:'spend',sortDir:-1}),header=exported[0],a=exported.find(r=>r[0]==='事務'&&r[header.indexOf('案件グループ')]==='c100');assert.equal(a[header.indexOf('全経路応募者数（重複除外）')],1);assert.equal(a[header.indexOf('比較期間全経路応募者数（重複除外）')],null);
});

test('applicant CSV accepts explicit qualification only, preserving unsupported labels as unknown',async()=>{
 const file=await A.makeApplicantFile({id:'input',name:'mixed.csv',salt:'test',csv:'応募経路,求人URL,応募受付日時,有効応募判定,選考状況\nGoogle,https://example.test/a,2026-11-02,有効,不採用\n求人ボックス,https://example.test/b,2026-11-03,,内定'});assert.deepEqual(file.rows.map(r=>r.qualification),['valid','unknown']);A.validateApplicantFiles([file]);
});
