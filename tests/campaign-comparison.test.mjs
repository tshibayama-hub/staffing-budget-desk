import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as F from '../dist/features.js';
import * as W from '../dist/workspaces.js';

function fixture(){
 const header='求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募数,費用\n';
 const now=C.makeDataset({id:'now',name:'架空当月.csv',start:'2026-11-01',end:'2026-11-12',csv:header+'事務A,A,a,https://example.test/a,1000,100,4,10000\n事務B,A,b,https://example.test/b,500,50,1,5000\n受付,B,c,https://example.test/c,500,25,0,2500\n作業,C,d,https://example.test/d,200,20,2,1000\n準備中,ゼロ,z,https://example.test/z,0,0,0,0'});
 const old=C.makeDataset({id:'old',name:'架空前月.csv',start:'2026-10-01',end:'2026-10-31',csv:header+'事務A,A,a,https://example.test/a,100,10,1,99000\n先月のみ,前月限定,x,https://example.test/x,100,10,0,1000'});
 let state=W.normalizeAnalysis(W.blankAnalysis());state.datasets=[old,now];state.current='now';state.previous='old';state.ageReference={max:59};
 const person=(id,job,route,age=30)=>({id,url:'https://example.test/'+job,date:'2026-11-02',received:'2026-11-02 '+id,route,age,tokens:[id]});
 state.applicantFiles=[{name:'架空応募.csv',month:'2026-11',rows:[person('one','a','Indeed'),person('two','a','求人ボックス',60),person('three','b','Google'),person('four','d','Indeed')]}];
 const hooks={state:()=>state,datasets:()=>state.datasets,scope:()=> 'test/account',place:()=> '架空会社',entities:()=>C.entities(state.datasets),setPage:()=>{},delta:()=>'',pendingImports:()=>''};
 F.configure(hooks);return {get state(){return state;},now,old,replace:next=>{state=next;F.invalidate();}};
}
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-10,`${value} != ${expected}`);

test('same-period campaign comparisons recompute aggregate rates and subtract the chosen baseline, independently of the comparison month',()=>{
 const f=fixture();F.setCampaignComparison({open:true,baseline:'A',targets:['C','B']});
 const model=F.campaignComparisonModel();assert.equal(model.ready,true);assert.equal(model.dataset.id,'now');
 assert.equal(model.baseline.values.spend,15000);assert.equal(model.baseline.values.applications,5);assert.equal(model.baseline.values.drafts,2);near(model.baseline.values.cvr,5/150);
 const [c,b]=model.targets;assert.equal(c.differences.spend,-14000);assert.equal(c.differences.cpa,-2500);assert.equal(c.differences.applications,-3);near(c.differences.cvr,.1-5/150);assert.equal(c.differences.drafts,-1);
 assert.equal(b.values.applications,0);assert.equal(b.differences.applications,-5);assert.equal(b.values.cpa,null);assert.equal(b.differences.cpa,null);
 assert.equal(model.baseline.values.allPeople,3);assert.equal(model.baseline.values.allPeopleCpa,5000);assert.equal(c.values.allPeople,1);assert.equal(c.differences.allPeople,-2);assert.equal(model.baseline.values.ageCount,2);
 f.state.previous='';F.invalidate();assert.deepEqual(F.campaignComparisonModel().targets,model.targets);
});

test('zero denominators and unavailable applicants remain unavailable, while true zero counts still compare',()=>{
 const f=fixture();f.state.applicantFiles=[];F.invalidate();F.setCampaignComparison({baseline:'ゼロ',targets:['B']});
 const model=F.campaignComparisonModel();assert.equal(model.baseline.values.spend,0);assert.equal(model.targets[0].differences.spend,2500);assert.equal(model.targets[0].differences.applications,0);
 assert.equal(model.baseline.values.cvr,null);assert.equal(model.targets[0].differences.cvr,null);assert.equal(model.targets[0].differences.cpa,null);assert.equal(model.targets[0].values.allPeople,null);assert.equal(model.targets[0].differences.allPeople,null);F.setCampaignComparison({open:true});assert.doesNotMatch(F.campaigns(),/差：—/);
});

test('shared campaign selections and column filters constrain comparison values and cannot silently substitute another campaign',()=>{
 const f=fixture();F.setCampaignComparison({open:true,baseline:'A',targets:['B','C']});F.setSharedCampaigns(['A','B']);
 let model=F.campaignComparisonModel();assert.equal(model.ready,true);assert.equal(model.targets[1].available,false);assert.equal(model.targets[1].values.spend,null);assert.equal(model.targets[1].differences.spend,null);
 f.state.campaignReportSettings={sort:'spend',direction:-1,filters:{spend:{max:5000}}};F.invalidate();model=F.campaignComparisonModel();assert.equal(model.baseline.available,false);assert.equal(model.ready,false);assert.equal(model.baseline.campaign,'A');assert.equal(model.targets[0].differences.spend,null);assert.throws(()=>F.exportCampaignComparisonRows());
 assert.match(F.campaigns(),/今回の月・共通の絞り込みに含まれないキャンペーン/);
 F.setSharedCampaigns([]);model=F.campaignComparisonModel();assert.equal(model.rows.length,0);assert.equal(model.ready,false);
});

test('switching months keeps named choices but never uses campaign values from another month',()=>{
 const f=fixture();F.setCampaignComparison({baseline:'A',targets:['C']});f.state.current='old';f.state.previous='now';F.invalidate();
 const model=F.campaignComparisonModel();assert.equal(model.baseline.values.spend,99000);assert.equal(model.targets[0].available,false);assert.equal(model.targets[0].values.spend,null);assert.equal(model.targets[0].differences.spend,null);assert.equal(model.ready,false);
});

test('campaign comparison settings validate distinct choices, cap readable columns and survive account backups independently',()=>{
 const f=fixture();F.setCampaignComparison({open:true,baseline:'A',targets:['B','C','ゼロ']});
 assert.throws(()=>F.setCampaignComparison({targets:['B','B']}));assert.throws(()=>F.setCampaignComparison({targets:['B','C','ゼロ','extra']}));assert.throws(()=>F.setCampaignComparison({targets:['A']}));
 F.setCampaignComparison({baseline:'B'});assert.deepEqual(f.state.campaignComparison.targets,['','C','ゼロ']);
 const root=W.emptyRoot();W.selectedBranch(root).data=f.state;const backup=JSON.parse(JSON.stringify(root)),saved=W.activeData(backup);saved.applicantFiles=[];F.validateState(saved);assert.deepEqual(saved.campaignComparison,f.state.campaignComparison);
 f.replace(saved);assert.equal(F.campaignComparisonModel().baseline.campaign,'B');assert.equal(W.activeData(W.emptyRoot()).campaignComparison,undefined);
 assert.throws(()=>F.validateState({...saved,campaignComparison:{open:'yes',baseline:'A',targets:['B']}}));
});

test('comparison CSV and table identify the current period and use percentage points for rate differences',()=>{
 fixture();F.setCampaignComparison({open:true,baseline:'A',targets:['C']});const rows=F.exportCampaignComparisonRows();
 assert.deepEqual(rows[0],['#対象期間','2026-11-01','2026-11-12']);const cvr=rows.find(row=>row[0].startsWith('Indeed応募率'));near(cvr[1],100*5/150);near(cvr[2],10);near(cvr[3],10-100*5/150);
 const cpa=rows.find(row=>row[0]==='Indeed応募単価');assert.deepEqual(cpa.slice(1),[3000,500,-2500]);assert.match(C.csvExport([cpa]),/"3000","500","-2500"/);assert.match(C.csvExport([['=1+1','-1+2']]),/"'=1\+1","'-1\+2"/);
 const html=F.campaigns();assert.match(html,/同じ月のキャンペーン比較表/);assert.match(html,/差：＋6\.67ポイント/);assert.match(html,/差：−¥2,500/);assert.ok(!rows.some(row=>/有効応募|応募完了率|応募開始単価/.test(row[0])));
 F.setCampaignComparison({open:false});assert.doesNotMatch(F.campaigns(),/data-campaign-compare-metric=/);
});
