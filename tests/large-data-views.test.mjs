import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';
import * as DS from '../dist/data-sources.js';

function fixture(){const state=W.normalizeAnalysis(W.blankAnalysis()),d={id:'large-period',name:'test.csv',start:'2026-11-01',end:'2026-11-10',rows:Array.from({length:500},(_,i)=>({key:'ref:demo:'+i,ref:'job-'+i,title:'確認求人'+i,url:'https://example.test/'+i,campaign:'【求人ID-X】確認',status:'募集中',impressions:1000,clicks:100,applications:0,spend:1000}))};state.datasets=[d];state.current=d.id;const entities=C.entities([d]);F.configure({state:()=>state,datasets:()=>state.datasets,entities:()=>entities,evalIds:()=>[d.id],scope:()=> 'demo',place:()=> '確認用'});return {state,d,entities};}
const applicant=(i,url)=>({id:i.toString(16).padStart(64,'0'),date:'2026-11-03',received:'2026-11-03 10:00:00',route:'Indeed',url,age:40,tokens:['person-'+i],status:'未確認',title:'確認求人',campaignCode:'X'});

test('applicant display shows at most 50 records and 20 unmatched choices while full aggregates remain intact',()=>{
 const {state,entities}=fixture();state.applicantFiles=[{id:'people',name:'people.csv',rows:[...Array.from({length:150},(_,i)=>applicant(i,'https://example.test/0')),...Array.from({length:100},(_,i)=>applicant(i+150,'https://example.test/missing-'+i))]}];F.invalidate();const html=F.applicantsPage(),table=html.match(/<table class="applicant-table">([\s\S]*?)<\/table>/)[1];assert.equal((table.match(/<tbody>[\s\S]*/)[0].match(/<tr>/g)||[]).length,50);assert.equal((html.match(/data-map-applicant=/g)||[]).length,20);assert.ok((html.match(/<option/g)||[]).length<30);assert.match(html,/次の50件/);assert.match(html,/次の20件/);state.analysisSettings.mode='jobs';const model=F.analysisModel(entities);assert.equal(model.values.allApplications,150);assert.equal(model.metrics.spend,1000);
});

test('search finds a late job without rendering every job option and indexed results refresh after data changes',()=>{
 const {state,entities}=fixture();let choices=F.applicantJobChoices(entities);assert.equal(choices.total,500);assert.equal(choices.shown.length,100);choices=F.applicantJobChoices(entities,'job-499');assert.equal(choices.total,1);assert.equal(choices.shown[0].latest.ref,'job-499');state.applicantFiles=[{id:'one',name:'one.csv',rows:[applicant(1,'https://example.test/499')]}];F.invalidate();assert.equal(F.analysisModel(entities).values.allApplications,1);state.applicantFiles=[];F.invalidate();assert.equal(F.analysisModel(entities).values.allApplications,null);assert.equal(DS.dataCounts(state).adRows,500);
});
