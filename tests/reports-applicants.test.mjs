import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../dist/core.js';
import * as A from '../dist/applicants.js';
import * as R from '../dist/reports.js';
import * as M from '../dist/months.js';
import * as W from '../dist/workspaces.js';
import {createBackup,readBackup} from '../dist/backup.js';

test('expanded applicant CSVs use named columns and allow rows with omitted or extra trailing fields',async()=>{
 const settings={id:'test',name:'sample.csv',salt:'sample'};
 const original=[
  '応募経路,求人URL,応募受付日時,お名前,メールアドレス,電話番号,年齢,選考状況,拠点名・管理NO',
  'Indeed,https://example.test/a,2026-02-02 10:00:00,確認用Ａ,one@example.test,09012345678,38,未対応,架空A',
  '求人ボックス,https://example.test/b,2026-02-05 12:00:00,確認用Ｂ,two@example.test,09012345679,65,選考中,架空B'
 ].join('\r\n');
 const expanded=[
  '\uFEFF面接予定,応募受付日,求人詳細ＵＲＬ,応募媒体,氏名,メールアドレス,電話番号,年齢,選考ステータス,拠点・管理番号,見学実施,入社書類',
  '"追加項目,確認\n継続",2026-02-02 10:00:00,https://example.test/a,Indeed,確認用Ａ,one@example.test,09012345678,38,未対応,架空A',
  ',2026-02-05 12:00:00,https://example.test/b,求人ボックス,確認用Ｂ,two@example.test,09012345679,65,選考中,架空B,見学済み,,見出しにない末尾項目'
 ].join('\r\n');
 const before=await A.makeApplicantFile({...settings,csv:original}),after=await A.makeApplicantFile({...settings,csv:expanded});
 assert.deepEqual(after.rows,before.rows);
 assert.equal(after.rows[0].management,'架空A');
 const split=await A.makeApplicantFile({...settings,csv:'求人URL,応募受付日時,拠点名,管理番号\nhttps://example.test/a,2026-02-02,架空支店,00012'});
 assert.equal(split.rows[0].management,'架空支店／00012');
 A.validateApplicantFiles([after]);
 await assert.rejects(A.makeApplicantFile({...settings,csv:'応募経路URL,電話連絡\nhttps://example.test/a,2026-02-02'}),/見出しに「求人URL」「応募受付日時」/);
 await assert.rejects(A.makeApplicantFile({...settings,csv:'求人URL,応募受付日時,備考\nずれた値,2026-02-02,https://example.test/a'}),/データ行1の「求人URL」/);
 await assert.rejects(A.makeApplicantFile({...settings,csv:'備考,求人URL,応募受付日時\n追加情報,https://example.test/a'}),/データ行1の「応募受付日時」/);
});

function adData(){return C.makeDataset({id:'ad',name:'ad.csv',start:'2026-02-01',end:'2026-02-10',csv:'求人,キャンペーン,参照番号,求人URL,表示回数,クリック数,応募開始数,応募数,費用\n事務Ａ,【求人ID-X】事務,a,https://example.test/a,1000,100,3,2,8000\n事務Ｂ,【求人ID-Y】受付,b,https://example.test/b,100,20,2,1,4000'});}
const applicantCSV='応募経路,求人URL,求人ID,お名前,メールアドレス,電話番号,年齢,選考状況,応募受付日時,備考,ご住所\nIndeed (ATS連携),https://example.test/a?one=1,X,同じ人,one@example.test,09012345678,42,選考中,2026-02-02 10:00:00,本文は保持しない,住所は保持しない\nIndeed (ATS連携),https://example.test/a,X,別の人,two@example.test,09087654321,65,未対応,2026-02-03 10:00:00,,\nIndeed (ATS連携),https://example.test/b,Y,同じ人,changed@example.test,090-1234-5678,42,不採用,2026-02-04 10:00:00,,\n求人ボックス,https://example.test/b,Y,媒体外の人,other@example.test,08011112222,38,選考中,2026-02-04 11:00:00,,\nIndeed (ATS連携),https://example.test/outside,Z,対象外の人,out@example.test,08033334444,31,選考中,2026-02-04 12:00:00,,\nIndeed (ATS連携),https://example.test/a,X,期間外の人,date@example.test,08055556666,55,選考中,2026-03-01 12:00:00,,';
test('optional funnel counts aggregate from actual counts and missing counts remain unknown',()=>{const d=adData(),m=C.totals(d.rows);assert.equal(m.starts,5);assert.equal(m.asr,5/120);assert.equal(m.completion,3/5);assert.equal(m.cpas,2400);const mixed=C.totals([d.rows[0],{impressions:10,clicks:1,applications:0,spend:100}]);assert.equal(mixed.starts,null);assert.equal(mixed.asr,null);assert.equal(mixed.cpa,4050);assert.equal(C.metrics({impressions:0,clicks:0,starts:0,applications:0,spend:0}).completion,null);});
test('matching uses URL, period and source; deduplication is separate from application counts and does not depend on age',async()=>{const file=await A.makeApplicantFile({csv:applicantCSV,name:'people.csv',id:'people',salt:'test-salt'}),d=adData();const r=A.matchApplicants([file],[d]);assert.equal(r.total,6);assert.equal(r.joined.length,3);assert.equal(r.routeExcluded,1);assert.equal(r.outside.length,2);assert.equal(r.people,2);assert.equal(r.duplicateCount,1);const summary=A.applicantStats(r,{applications:3,spend:12000});assert.equal(summary.uniqueCPA,6000);assert.equal(summary.qualifiedRate,null);assert.equal(summary.ages['６０代'],1);const statsA=A.applicantStats(r,{keys:[d.rows[0].key],applications:2,spend:8000}),statsB=A.applicantStats(r,{keys:[d.rows[1].key],applications:1,spend:4000});assert.equal(statsA.people,2);assert.equal(statsB.people,0);assert.equal(statsB.records.length,1);const newer=structuredClone(file);newer.rows[0].status='不採用';const merged=A.matchApplicants([file,newer],[d]);assert.equal(merged.joined.length,3);assert.equal(merged.joined[0].status,'不採用');for(const row of newer.rows)row.age=99;assert.equal(A.matchApplicants([newer],[d]).people,2);assert.equal(A.applicantStats(A.matchApplicants([file],[d]),{applications:4,spend:12000}).uniqueCPA,null);});
test('unmatched target-campaign applications require explicit mapping, and storing names omits contact details',async()=>{const file=await A.makeApplicantFile({csv:applicantCSV.replace('https://example.test/a?one=1','https://example.test/reposted'),name:'people.csv',id:'people',salt:'test-salt'}),d=adData();let r=A.matchApplicants([file],[d]);assert.equal(r.unmatched.length,1);const id=r.unmatched[0].id;r=A.matchApplicants([file],[d],{manual:{[id]:d.rows[0].key}});assert.equal(r.joined.length,3);const encoded=JSON.stringify(file);assert.equal(file.rows[0].applicantName,'同じ人');for(const value of ['one@example.test','09012345678','住所は保持しない','本文は保持しない'])assert.ok(!encoded.includes(value));A.validateApplicantFiles([file]);});

test('saved meeting names remain attached to their applications and grouping stays within a campaign',async()=>{
 const settings={name:'meeting.csv',id:'source',salt:'test-salt'};
 const csv=[
  '応募経路,求人URL,応募受付日時,氏名,メールアドレス,電話番号,年齢,選考状況,拠点・管理番号',
  'Indeed,https://example.test/first,2026-11-26,架空同名,first@example.test,09011112222,37,未対応,支店A／001',
  '求人ボックス,https://example.test/second,2026-12-01,架空同名,changed@example.test,09011112222,38,面接予定,支店A／002',
  'Indeed,https://example.test/third,2026-12-02,架空同名,other@example.test,,50,登録,支店A／003',
  'Indeed,https://example.test/other,2026-12-04,架空同名,first@example.test,,38,,支店B／001',
  'Indeed,https://example.test/anonymous,2026-12-05,,,,56,'
 ].join('\n');
 const file=await A.makeApplicantFile({...settings,csv});
 const root=W.emptyRoot(),state=W.activeData(root);
 M.applyApplicants(state,M.prepareApplicants(state,[file]));
 const saved=JSON.parse(JSON.stringify(W.activeData(root))).applicantFiles.flatMap(({rows})=>rows);
 assert.equal(saved[0].applicantName,'架空同名');
 assert.doesNotMatch(JSON.stringify(saved),/@example.test|09011112222/);
 const {content}=await createBackup(root),backup=await readBackup(content);
 const backedUp=W.activeData(backup).applicantFiles.flatMap(({rows})=>rows);
 assert.deepEqual(backedUp.map(row=>row.id),saved.map(row=>row.id));
 assert.ok(backedUp.every(row=>row.applicantName===undefined));
 const records=saved.map(record=>({...record,campaign:record.url.endsWith('/other')?'受付':'事務'}));
 const rows=A.meetingApplicantRows([...records,records[0]]);
 const office=rows.filter(row=>row.campaign==='事務');
 assert.equal(office.length,3);
 assert.equal(rows.filter(row=>row.campaign==='受付').length,1);
 assert.deepEqual(office.find(row=>row.age===38),{
  campaign:'事務',name:'架空同名',age:38,date:'2026-12-01',status:'面接予定',
  urls:['https://example.test/second','https://example.test/first'],managementLabels:['支店A／002','支店A／001']
 });
 assert.equal(office.find(row=>row.age===50).name,'架空同名');
 assert.equal(office.find(row=>row.age===56).name,null);
 assert.deepEqual(office.find(row=>row.age===56).managementLabels,[]);
 assert.equal(rows.find(row=>row.campaign==='受付').status,null);
 assert.deepEqual(rows.find(row=>row.campaign==='受付').managementLabels,['支店B／001']);
});

test('restoring names from the original CSV fills only existing records across months',async()=>{
 const root=W.emptyRoot(),state=W.activeData(root),salt=state.applicantSalt='test-salt';
 const csv=[
  '応募経路,求人URL,応募受付日時,氏名,メールアドレス,年齢,選考状況',
  'Indeed,https://example.test/first,2026-11-26 10:30:00,架空一郎,first@example.test,37,未対応',
  'Indeed,https://example.test/second,2026-12-01 13:30:00,架空二郎,,38,面接予定'
 ].join('\n');
 const upload=(content,name='meeting.csv')=>A.readApplicantCsv(new File([content],name),{id:'upload',salt});
 const original=await upload(csv);
 M.applyApplicants(state,M.prepareApplicants(state,[original]));
 const {content}=await createBackup(root),restored=W.activeData(await readBackup(content));
 const files=restored.applicantFiles,before=structuredClone(files);
 const extra=await upload(csv+'\nIndeed,https://example.test/other,2026-12-05,架空三郎,other@example.test,48,選考中');
 extra.rows[0].age=99;extra.rows[0].status='不採用';
 assert.deepEqual(A.restoreApplicantNames(files,[extra]),{named:3,matched:2,updated:2});
 assert.deepEqual(A.restoreApplicantNames(files,[extra]),{named:3,matched:2,updated:0});
 assert.deepEqual(files.map(file=>file.rows[0].applicantName),before.map(file=>file.month==='2026-11'?'架空一郎':'架空二郎'));
 assert.deepEqual(files.map(file=>({...file,rows:file.rows.map(({applicantName,...row})=>row)})),before);
 const wrong=await upload(csv.replaceAll('https://example.test/','https://other.example.test/'));
 assert.deepEqual(A.restoreApplicantNames(files,[wrong]),{named:2,matched:0,updated:0});
});

test('one-day reception differences are matched with original dates, with exact dates and unique periods taking precedence',()=>{
 const source=adData(),after={...source,id:'following',start:'2026-02-11',end:'2026-02-15'};
 const create=(id,date,url='https://example.test/a')=>({id,date,received:date+' 02:00:00',url,campaignCode:'X',route:'Indeed',tokens:[id]});
 const before=create('previous-day','2026-01-31'),last=create('following-day','2026-02-11'),tooLate=create('outside','2026-02-12');
 const file={month:'2026-02',name:'応募者.csv',rows:[before,last,tooLate]};
 const result=A.matchApplicants([file],[source]);
 assert.deepEqual(result.joined.map(row=>[row.date,row.received,row.dateOffset]),[[before.date,before.received,-1],[last.date,last.received,1]]);
 assert.ok(result.joined.every(row=>/受付日１日差/.test(row.matchMethod)));
 assert.deepEqual(result.outside.map(row=>row.id),['outside']);
 assert.deepEqual(A.matchApplicants([file],[source],{otherDatasets:[after]}).joined.map(row=>row.id),['previous-day']);
 assert.deepEqual(A.matchApplicants([file],[after]).joined.map(row=>row.id),['following-day','outside']);
 const tied={...after,start:'2026-02-12'};
 const ambiguous=A.matchApplicants([file],[source],{otherDatasets:[tied]});
 assert.deepEqual(ambiguous.unmatched.map(row=>row.id),['following-day']);
});
test('column filters combine text, percent and zero boundaries; unavailable values stay last in either sort direction',()=>{const rows=[{values:{title:'事務A',clicks:100,cvr:0,cpa:null}},{values:{title:'事務B',clicks:200,cvr:.02,cpa:1000}},{values:{title:'受付',clicks:50,cvr:.04,cpa:2000}}];assert.deepEqual(R.filterAndSort(rows,{title:{query:'事務'},clicks:{min:100},cvr:{max:0}}).map(x=>x.values.title),['事務A']);assert.equal(R.filterAndSort(rows,{},'cpa',1).at(-1).values.title,'事務A');assert.equal(R.filterAndSort(rows,{},'cpa',-1).at(-1).values.title,'事務A');assert.equal(R.filterAndSort(rows,{cpa:{presence:'missing'}}).length,1);});
test('remaining budgets use matching month actuals and explicit overrides, without inventing a minimum job count',()=>{const d=adData();const x=R.budgetProgress({budget:'20000',budgetScope:'remaining',spentOverride:''},d,[d]);assert.equal(x.spent,12000);assert.equal(x.amount,8000);assert.equal(x.days,18);assert.equal(R.budgetProgress({budget:'20000',budgetScope:'total',spentOverride:''},d,[d]).amount,20000);assert.equal(R.budgetProgress({budget:'20000',budgetScope:'remaining',spentOverride:'15000'},d,[d]).amount,5000);assert.equal(R.budgetProgress({budget:'10000',budgetScope:'remaining',spentOverride:''},d,[d]).amount,0);const plan=C.allocation({budget:20000,groups:[{id:'a',name:'A',count:1,priority:3},{id:'b',name:'B',count:10,priority:3}]});assert.equal(plan.groups[0].amount,10000);assert.equal(plan.groups[1].amount,10000);assert.equal(plan.reserve,0);});
test('feedback changes review treatment only for non-demographic conditions, and expires without altering historical metrics',()=>{assert.equal(R.draftFeedback('横展開できるため残したい','job').action,'keep');assert.equal(R.draftFeedback('原稿を修正したばかりなので様子を見る','job').action,'watch');assert.equal(R.draftFeedback('60代の応募が多いので除外したい','job').action,'memo');const m={impressions:1000,clicks:100,applications:0,spend:5000,cvr:0,cpa:null},before=structuredClone(m),rules={clickThreshold:100,cvr:.01,minApps:3,targetCPA:3000,wasteSpend:3000};assert.equal(R.feedbackDecision({key:'a'},m,rules,{a:{reviewMode:'keep',reviewUntil:'2026-02-28',reviewReason:'横展開'}},'2026-02-10').id,'watch');assert.equal(R.feedbackDecision({key:'a'},m,rules,{a:{reviewMode:'keep',reviewUntil:'2026-02-28'}},'2026-03-01').id,'review');assert.deepEqual(m,before);});

test('meeting rows name the campaign that counted a person who first applied elsewhere',()=>{
 const base={applicantName:'架空確認一郎',tokens:['person-1'],age:41,status:'選考中'};
 const first={...base,id:'a1',campaign:'架空事務',url:'https://example.test/two',date:'2026-12-01',received:'2026-12-01 09:00:00',management:'架空支店／00002',duplicate:false,firstId:'a1'};
 const later={...base,id:'a2',campaign:'架空受付',url:'https://example.test/four',date:'2026-12-04',received:'2026-12-04 09:00:00',management:'別拠点／00007',duplicate:true,firstId:'a1'};
 const rows=A.meetingApplicantRows([first,later]);
 assert.equal(rows.find(row=>row.campaign==='架空事務').countedIn,undefined);
 assert.equal(rows.find(row=>row.campaign==='架空受付').countedIn,'架空事務');
 const onlyLater=A.meetingApplicantRows([later],{campaignOf:new Map([['a1','架空事務']])});
 assert.equal(onlyLater[0].countedIn,'架空事務');
 assert.deepEqual(onlyLater[0].managementLabels,['別拠点／00007']);
});
