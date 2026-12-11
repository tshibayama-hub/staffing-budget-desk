import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../dist/cases.js';
import * as R from '../dist/reports.js';
import * as F from '../dist/features.js';
import * as UI from '../dist/pivot-ui.js';
import * as P from '../dist/pivot.js';
import {buildWorkbook,columnName} from '../dist/single-report.js';
import {reportParts} from '../dist/report-xlsx.js';
import template from '../dist/report-template.js';
import {example} from './fixtures/report-example.mjs';

test('displayed codes leave the title once without hiding unknown, conflicting or differently configured identifiers',()=>{
 const rule={prefix:'c'};
 for(const [title,code,expected]of [['入力 c001','c001','入力'],['入力【Ｃ００１】','c001','入力'],['データc001','c001','データ'],['入力 c001／c002','c001','入力 c001／c002'],['入力 abc001','c001','入力 abc001'],['入力 c002','c001','入力 c002'],['c001','c001','c001'],['事務 c001 c001','c001','事務']])assert.equal(K.titleWithoutCode(title,rule,code),expected);
 assert.equal(K.titleWithoutCode('受付 AB0012',{prefix:'AB'},'ab0012'),'受付');
 assert.equal(K.titleWithoutCode('入力 000123',{digitsOnly:true,digits:6},'000123'),'入力');
 assert.equal(K.titleWithoutCode('事務 c001',rule,'確認済み案件'),'事務 c001');
});

test('application colors distinguish observed ranges and never label incomplete records as outside-only',()=>{
 const values={applications:2,allApplications:3,indeedMatched:2,ageConfigured:true,ageCount:0,ageKnown:3,ageUnknown:0};
 assert.equal(R.applicationAppearance(values).key,'outside');
 assert.equal(R.applicationAppearance({...values,ageCount:1,ageUnknown:1}).key,'mixed');
 assert.equal(R.applicationAppearance({...values,ageCount:3}).key,'within');
 assert.equal(R.applicationAppearance({...values,ageCount:3,ageUnknown:1}).key,'unconfirmed');
 assert.equal(R.applicationAppearance({...values,ageCount:3,indeedMatched:1}).key,'unconfirmed');
 for(const patch of [{ageCount:null},{ageConfigured:false},{ageUnknown:1},{ageKnown:0},{indeedMatched:1},{indeedMatched:null}])assert.equal(R.applicationAppearance({...values,...patch}).key,'unconfirmed');
 assert.equal(R.applicationAppearance({...values,applications:0,allApplications:1,indeedMatched:0}).key,'outside');
 assert.equal(R.applicationAppearance({...values,applications:0,allApplications:0}).key,'none');
 const before=structuredClone(values);R.applicationAppearance(values);assert.deepEqual(values,before);
});

test('selected export levels get their own columns, subtotals and repeated group labels',()=>{
 for(const axes of [['company','title'],['company','workId','title'],['company','workId','jobId','title'],['company','caseCode','title']]){
  const fixture=example();fixture.state.pivotSettings.axes=axes;UI.invalidate();
  const snapshot=UI.reportSnapshot(),book=buildWorkbook({state:fixture.state,snapshots:{pivot:snapshot},summarize:fixture.summarize,options:{campaigns:false,jobs:false,pivot:true,applicants:false,funnel:false,simulation:false,actions:false,sources:false}}),sheet=book.sheets[0];
  const head=sheet.rows.find(row=>row.cells.some(cell=>cell.value==='表示回数')),labels=head.cells.map(cell=>cell.value);
  const visible=axes.filter(axis=>axis!=='caseCode');
  const headings=visible.map(axis=>axis==='title'?'集計項目／求人名':P.dimensionLabel(axis));
  assert.deepEqual(labels.slice(0,headings.length+2),['案件コード','掲載状況',...headings]);
  const titleIndex=visible.indexOf('title')+2;
  const company=sheet.rows.find(row=>row.cells[titleIndex]?.value==='デモ会社A');
  assert.equal(company.cells[2].value,null);
  assert.equal(company.tone,'case');
  assert.equal(company.cells[labels.indexOf('表示回数')].value,1200);
  const companyDetails=sheet.rows.filter(row=>row.cells[2]?.value==='デモ会社A'&&['事務','入力'].includes(row.cells[titleIndex]?.value));
  assert.deepEqual(companyDetails.map(row=>row.cells[titleIndex].value),['事務','入力']);
  assert.ok(companyDetails.every(row=>row.cells[2].style==='text'&&row.height<=24));
  assert.ok(!sheet.merges.some(range=>/^([A-Z]+)\d+:\1\d+$/.test(range)));
  if(axes.length>2){
   const byCode=axes[1]==='caseCode',subgroup=byCode?'c001':'001';
   const parent=sheet.rows.find(row=>row.tone==='case'&&row.cells[2]?.value==='デモ会社A'&&row.cells[byCode?0:titleIndex].value===subgroup);
   assert.equal(parent.cells[byCode?titleIndex:3].value,null);
   assert.equal(parent.tone,'case');
   assert.equal(parent.cells[labels.indexOf('表示回数')].value,1200);
   assert.ok(companyDetails.every(row=>row.cells[byCode?0:3].value===subgroup&&row.cells[byCode?0:3].style==='text'));
   assert.ok(sheet.rows.indexOf(company)<sheet.rows.indexOf(parent)&&sheet.rows.indexOf(parent)<sheet.rows.indexOf(companyDetails[0]));
  }
  const total=sheet.rows.find(row=>row.cells[2]?.value?.startsWith?.('対象全体の合計'));assert.equal(total.cells[labels.indexOf('Indeed費用')].value,21000);
 }
});

test('case-code and job-title pivot exports keep compact subtotals and repeat the code on every job row',()=>{
 for(const axes of [['caseCode','title'],['jobId','caseCode','title'],['caseCode','company','title']]){
  const fixture=example({singleId:true});
  fixture.state.pivotSettings.axes=axes;
  const pivot=UI.reportSnapshot({detached:true});
  const book=buildWorkbook({state:fixture.state,snapshots:{pivot},summarize:fixture.summarize,
   options:{campaigns:false,jobs:false,comparison:false,applicants:false,funnel:false,actions:false,sources:false}});
  const [sheet]=book.sheets,codeIndex=0,titleIndex=axes.filter(axis=>axis!=='caseCode').indexOf('title')+2;
  const subtotal=sheet.rows.find(row=>row.tone==='case'&&row.cells[codeIndex]?.value==='c001'&&row.cells[titleIndex]?.value===null);
  assert.equal(subtotal.cells[codeIndex].value,'c001');
  assert.equal(subtotal.cells[titleIndex+1].value,1200);
  assert.equal(subtotal.tone,'case');
  const details=sheet.rows.filter(row=>row.level>0&&['事務','入力'].includes(row.cells[titleIndex]?.value));
  assert.deepEqual(details.map(row=>row.cells[titleIndex].value),['事務','入力']);
  assert.ok(details.every(row=>row.height<=24&&row.cells[codeIndex].value==='c001'&&row.cells[codeIndex].style==='text'));
  assert.ok(sheet.rows.indexOf(subtotal)<sheet.rows.indexOf(details[0]));
  const codeColumn=columnName(codeIndex);
  assert.ok(!sheet.merges.some(range=>new RegExp(`^${codeColumn}\\d+:${codeColumn}\\d+$`).test(range)));
  const xml=reportParts(book)['xl/worksheets/sheet1.xml'];
  const detailRow=sheet.rows.indexOf(details[0])+1,subtotalRow=sheet.rows.indexOf(subtotal)+1,titleColumn=columnName(titleIndex);
  assert.ok(xml.includes(`r="${codeColumn}${detailRow}" s="${template.styleIds.grid_text}"`));
  assert.ok(xml.includes(`r="${codeColumn}${subtotalRow}" s="${template.styleIds.grid_case_label}"`));
  assert.ok(xml.includes(`r="${titleColumn}${subtotalRow}" s="${template.styleIds.grid_case_label}"`));
 }
});

test('job screen and Excel agree on in-range, outside-only, unknown and no-application rows without changing metrics',()=>{
 const fixture=example();fixture.state.applicantFiles[0].rows.find(row=>row.url.endsWith('/b')).age=70;fixture.state.applicantFiles[0].rows.find(row=>row.url.endsWith('/c')).age=null;F.invalidate();UI.invalidate();
 const options=fixture.options,rows=F.filtered(fixture.entities,options),snap=F.jobReportSnapshot(fixture.entities,options),book=buildWorkbook({state:fixture.state,snapshots:{jobs:snap},summarize:fixture.summarize,options:{campaigns:false,jobs:true,pivot:false,applicants:false,funnel:false,simulation:false,actions:false,sources:false}});
 const html=F.jobs(fixture.entities,options);assert.match(html,/case-job application-hit application-within/);assert.match(html,/case-job application-hit application-outside/);assert.match(html,/case-job application-hit application-unconfirmed/);
 const leaves=book.sheets[0].rows.filter(row=>['事務','入力','受付'].includes(String(row.cells[2]?.value??'').trim())&&row.level>=2);assert.deepEqual(leaves.map(row=>row.tone),['within','outside','unconfirmed']);
 assert.equal(rows.reduce((sum,row)=>sum+row.values.spend,0),21000);assert.ok(!html.includes('>事務 c001</button>'));
 const parts=reportParts(book),xml=parts['xl/worksheets/sheet1.xml'];
 for(const leaf of leaves){
  const row=book.sheets[0].rows.indexOf(leaf)+1;
  assert.ok(xml.includes(`r="C${row}" s="${template.styleIds['grid_'+leaf.tone+'_text']}"`));
  assert.ok(xml.includes(`r="D${row}" s="${template.styleIds.grid_number}"`));
 }
 fixture.state.applicantFiles[0].rows[1].age=70;F.invalidate();
 assert.match(F.jobs(fixture.entities,options),/case-job application-hit application-mixed/);
 const mixed=buildWorkbook({state:fixture.state,snapshots:{jobs:F.jobReportSnapshot(fixture.entities,options)},summarize:fixture.summarize,options:{campaigns:false,jobs:true,pivot:false,applicants:false,funnel:false,actions:false,sources:false}});
 assert.equal(mixed.sheets[0].rows.find(row=>row.level>=2&&row.cells[2]?.value==='事務').tone,'mixed');
 assert.ok(reportParts(mixed)['xl/worksheets/sheet1.xml'].includes(`s="${template.styleIds.grid_mixed_text}"`));
 fixture.state.applicantFiles=[];F.invalidate();assert.equal(R.applicationAppearance(F.filtered(fixture.entities,options)[0].values).key,'unconfirmed');
});
