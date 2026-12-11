import {buildWorkbook,defaultWorkbookOptions,performanceTabs,workbookSections} from './single-report.js?v=a101a13b47c5a2b6';
import {reportXlsx} from './report-xlsx.js?v=a101a13b47c5a2b6';
import {esc} from './table-ui.js?v=a101a13b47c5a2b6';
import {calendarMonth,isFullMonth,monthCoverage,previousMonth,spansMultipleMonths} from './report-periods.js?v=a101a13b47c5a2b6';
import {monthLabel,monthOf,validMonth} from './months.js?v=a101a13b47c5a2b6';
import {latestPaidLabel} from './reports.js?v=a101a13b47c5a2b6';
import {meetingApplicantRows,readApplicantCsv,restoreApplicantNames} from './applicants.js?v=a101a13b47c5a2b6';

let H,busy=false;
const jobGroupings=[
 ['saved','求人別の設定を使用'],['jobs','求人のみ'],['cases','案件 → 求人'],
 ['jobId','求人ID → 求人'],['jobIdCases','求人ID → 案件 → 求人'],['pivot','保存した項目別の設定を使用']
];
const comparisonTargets=[['campaigns','キャンペーン別実績'],['details','求人別実績（選んだまとめ方）']];
export function configure(hooks){H=hooks;}
function applicantMeetingData({month,current,snapshots}){
 const adRows=snapshots?.campaigns?.rows||[];
 const records=current&&adRows.length?H.summarizeRows(adRows,{datasetId:current.id,dataset:current}).applicants.records:[];
 const needsLookup=records.some(record=>record.duplicate&&record.firstId&&!records.some(other=>other.id===record.firstId));
 const allRecords=needsLookup&&current.rows?.length?H.summarizeRows(current.rows,{datasetId:current.id,dataset:current}).applicants.records:records;
 const campaignOf=new Map(allRecords.map(record=>[record.id,record.campaign]));
 return {month,current,rows:meetingApplicantRows(records,{campaignOf})};
}
function refreshJobGrouping(form){
 const field=form.elements.jobGrouping;
 if(!field)return;
 const comparison=form.elements.tableReport;
 const show=form.elements.jobDetails.checked||!!(comparison&&!comparison.disabled&&comparison.value==='details');
 field.disabled=!show;
 form.querySelector('[data-export-job-grouping]').hidden=!show;
}
function refreshNameUpdate(form){
 const panel=form.querySelector('[data-export-name-update]');
 if(panel)panel.hidden=!form.elements.applicantMeeting.checked;
}
function exportContext(form){
 const periods=H.reportPeriods(),paid=H.latestPaidOnly();
 if(form.dataset.reportScope!==H.scope()||form.dataset.reportPeriod!==(periods.current?.id||'')||form.dataset.reportView!==H.view()||form.dataset.latestPaid!==String(paid))throw Error('会社・支店・集計条件が変わりました。出力画面を開き直してください。');
 return {periods,paid};
}
async function updateApplicantNames(form,files){
 const status=form.querySelector('[data-export-name-status]'),button=form.querySelector('[data-export-name-choose]'),download=form.querySelector('[type=submit]');
 busy=true;button.disabled=true;download.disabled=true;
 form.querySelector('[data-report-progress]').textContent='';
 status.textContent='応募者CSVを照合しています…';
 try{
  exportContext(form);
  const state=H.state(),sources=[];
  for(const file of files)sources.push(await readApplicantCsv(file,{salt:state.applicantSalt}));
  if(!form.isConnected||!form.closest('dialog')?.open)return;
  exportContext(form);
  if(state!==H.state())throw Error('応募者データが変わりました。出力画面を開き直してください。');
  const {named,matched,updated}=restoreApplicantNames(state.applicantFiles,sources);
  if(!named)status.textContent='CSVに氏名が入っていません。氏名入りの元の応募者CSVを選んでください。';
  else if(!matched)status.textContent='一致する応募記録がありませんでした。登録時に使った氏名入りの応募者CSVを選んでください。';
  else if(!(await H.save()))status.textContent='Excelには氏名を出力できます。ブラウザーへの保存に失敗したため、氏名の更新を再度お試しください。';
  else status.textContent=updated?`氏名を${updated.toLocaleString('ja-JP')}件反映しました。このままExcelをダウンロードできます。`:'照合できた応募記録に氏名が入っています。このままExcelをダウンロードできます。';
 }catch(error){status.textContent=error.message;}
 finally{busy=false;button.disabled=false;download.disabled=false;}
}
function refreshMonths(form){
 const monthly=form.elements.periodMode.value==='monthly',field=form.elements.month;
 if(!field){refreshJobGrouping(form);return;}
 const month=field.value,before=previousMonth(month),periods=H.reportPeriods();
 const pair=monthly?[month,before].filter(Boolean).map(key=>({month:key,period:H.monthPeriod(key)})):[];
 field.disabled=!monthly;
 form.querySelector('[data-export-months]').hidden=!monthly;
 form.querySelector('[data-export-month-status]').innerHTML=pair.map(item=>`<div>
  <span>${item.month===month?'選択月':'前月'}</span>
  <strong>${monthLabel(item.month)}</strong>
  <span class="help">${esc(monthCoverage(item.period))}</span>
 </div>`).join('');
 const comparison=monthly?pair.length===2&&pair.every(item=>item.period):!!periods.current&&!!periods.previous;
 form.elements.comparison.disabled=!comparison;
 const showComparison=comparison&&form.elements.comparison.checked;
 form.querySelector('[data-export-comparison-target]').hidden=!showComparison;
 form.elements.tableReport.disabled=!showComparison;
 form.querySelector('[data-export-comparison-status]').textContent=comparison?'基準期間・比較期間・差を同じ行で確認':'２期間の広告実績がそろうと出力できます';
 form.querySelector('[data-export-campaign-description]').textContent=monthly?'選択月を上、前月を下に同じタブで表示':'選んだ期間のキャンペーン別実績';
 form.querySelector('[data-export-applicant-description]').textContent=monthly?'前月と選択月の応募者数・年代・年齢を１タブで左右に表示':'全経路の応募者数、年代別・年齢別の内訳';
 refreshJobGrouping(form);
}
function open(){
 const opt=defaultWorkbookOptions(),{current}=H.reportPeriods(),paid=H.latestPaidOnly(),combined=paid||spansMultipleMonths(current),today=calendarMonth();
 const months=combined?[]:[...new Set([today,previousMonth(today),...H.reportMonths()].filter(Boolean))].sort().reverse();
 const selectedMonth=monthOf(current)||today;
 const tabs=workbookSections.filter(([key])=>key!=='pivot'&&(!combined||key!=='comparison')).map(([key,label])=>[key==='jobs'?'jobDetails':key,label]);
 const tableView=H.view()==='campaigns'?'campaigns':'details',grouping=H.view()==='pivot'?'pivot':'saved';
 const descriptions={campaigns:combined?'選んだ期間を合算したキャンペーン別実績':'選択月を上、前月を下に同じタブで表示',jobDetails:'下の「まとめ方」で求人ID・案件・求人の順を選べます',inRangeJobs:'基準月までに設定範囲内の応募があった求人を、年月つきの１タブにまとめる',unapplied:'選択月までの累計費用と、２か月以上応募がない期間の費用',comparison:'基準期間・比較期間・差を同じ行で確認',applicants:'全経路の応募者数、年代別・年齢別の内訳',funnel:'支店全体・キャンペーン別の入力と、選択キャンペーンの自動合計',actions:'顧客向けの施策と記入用のメモ欄',applicantMeeting:'選んだキャンペーンの応募者を月ごとのタブに出力'};
 const periodChoice=combined?`<input type="hidden" name="periodMode" value="screen"><strong>${esc(current.name)}の合算</strong><p class="help mt">${paid?latestPaidLabel+'を集計します。':'広告実績・応募者分析・歩留まりは、選んだ期間をまとめて出力します。'}</p>`:`<div class="desk-export-modes"><label><input type="radio" name="periodMode" value="monthly" checked>選択月と前月</label><label><input type="radio" name="periodMode" value="screen">画面で表示中の期間</label></div><div data-export-months class="mt"><label class="stack">出力する年月<select name="month">${months.map(month=>`<option value="${month}" ${month===selectedMonth?'selected':''}>${monthLabel(month)}</option>`).join('')}</select></label><div class="desk-export-months" data-export-month-status aria-live="polite"></div></div>`;
 H.modal(`${H.modalHead(paid?'有料求人の期間合計を出力':'Excel出力')}<form id="single-report-form" class="body report-export-form" data-report-scope="${esc(H.scope())}" data-report-period="${esc(current?.id||'')}" data-report-view="${esc(H.view())}" data-latest-paid="${paid}">
 <div class="desk-export-context">
  <strong>${esc(H.place())}</strong>
  <span class="help">画面の期間　${current?esc(current.start+'〜'+current.end):'未登録'}</span>
  <span class="help">共通のキャンペーン　${esc(H.sharedCampaignLabel())}</span>
 </div>
 <fieldset class="report-export-periods mt"><legend>出力する期間</legend>${periodChoice}</fieldset>
 ${paid?'<input type="hidden" name="jobs" value="true"><p class="mt">求人別実績と期間の合計を出力します。案件でまとめている場合は小計も入ります。</p>':`<fieldset class="report-export-sections mt"><legend>Excelに入れる表</legend>${tabs.map(([key,label])=>`<label><input type="checkbox" name="${key}" ${(key==='jobDetails'?opt.jobs:opt[key])?'checked':''}><span><strong>${label}</strong><span ${key==='comparison'?'data-export-comparison-status':key==='campaigns'?'data-export-campaign-description':key==='applicants'?'data-export-applicant-description':''}>${descriptions[key]}</span></span></label>`).join('')}</fieldset>
 <div class="mt" data-export-job-grouping><label class="stack">求人別実績のまとめ方<select name="jobGrouping">${jobGroupings.map(([key,label])=>`<option value="${key}" ${key===grouping?'selected':''}>${label}</option>`).join('')}</select></label></div>`}
 ${combined?'':`<div class="mt" data-export-comparison-target hidden><label class="stack">期間比較の対象<select name="tableReport">${comparisonTargets.map(([key,label])=>`<option value="${key}" ${key===tableView?'selected':''}>${label}</option>`).join('')}</select></label></div>`}
 <p class="report-export-order mt">画面で選んだ絞り込みと並び順を引き継ぎます。</p>
 ${paid?'':`<div class="report-export-options mt"><label><input type="checkbox" name="internal">内部向けの施策メモも含める</label></div><p class="help mt">歩留まりは、黄色の入力欄を変更すると割合と単価を再計算します。</p>`}
 ${paid?'':`<div class="report-name-update mt" data-export-name-update hidden>
  <div class="flex wrap"><button type="button" data-export-name-choose>氏名を更新</button><span class="help">氏名入りの元の応募者CSVを選ぶと、登録済みの応募記録の空欄に氏名を補えます。</span></div>
  <input type="file" name="applicantNameUpdate" accept=".csv,text/csv" multiple hidden aria-label="氏名入りの応募者CSV">
  <p class="help" data-export-name-status role="status"></p>
 </div>`}
 <div class="desk-export-footer"><button class="primary" type="submit">Excelをダウンロード</button><span class="help" data-report-progress role="status"></span></div></form>`);
 const form=document.getElementById('single-report-form');
 refreshMonths(form);refreshNameUpdate(form);
}
export function installEvents(){
 document.addEventListener('click',event=>{
  if(event.target.closest('[data-single-report]'))open();
  const form=event.target.closest('[data-export-name-choose]')?.form;
  if(!form||busy)return;
  if(!H.state().applicantFiles?.length){
   form.querySelector('[data-export-name-status]').textContent='この支店に応募者データを登録すると氏名を更新できます。';
   return;
  }
  const field=form.elements.applicantNameUpdate;
  field.value='';field.click();
 });
 document.addEventListener('change',event=>{
  const field=event.target,form=field.form;
  if(form?.id!=='single-report-form')return;
  if(field.name==='applicantMeeting')refreshNameUpdate(form);
  if(field.name==='applicantNameUpdate'&&field.files.length&&!busy){
   const files=[...field.files];field.value='';void updateApplicantNames(form,files);
  }
  if(['periodMode','month','comparison','tableReport','jobDetails'].includes(field.name))refreshMonths(form);
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;if(form.id!=='single-report-form')return;event.preventDefault();if(busy)return;
  const status=form.querySelector('[data-report-progress]'),button=form.querySelector('[type=submit]');
  try{
   const {periods,paid}=exportContext(form),{current}=periods;
   busy=true;button.disabled=true;status.textContent='レポートを作成しています…';await new Promise(resolve=>requestAnimationFrame(resolve));
   const fields=new FormData(form),options=Object.fromEntries([...workbookSections.map(([key])=>key),'internal'].map(key=>[key,fields.has(key)]));
   const groupBy=fields.get('jobGrouping')||'saved',detailKind=groupBy==='pivot'?'pivot':'jobs';
   if(fields.has('jobDetails'))options[detailKind]=true;
   const tableChoice=fields.get('tableReport'),tableReport=tableChoice==='details'?detailKind:tableChoice;
   const state=H.state(),datasets=H.datasets(),activeReport=performanceTabs.some(([key])=>key===H.view())?H.view():'campaigns';
   const monthly=!paid&&!spansMultipleMonths(current)&&fields.get('periodMode')==='monthly',month=String(fields.get('month')||'');
   if(monthly&&!validMonth(month))throw Error('出力する年月を確認してください。');
   const base={state,datasets,periods,place:H.place(),campaigns:H.sharedCampaignNames(),summarize:(rows,id,fields)=>H.summarizeRows(rows,{datasetId:id,...fields}).values,activeReport,tableReport,options,combinedJobDetails:true};
   let output,date;
   if(monthly){
    const monthlyReports=[month,previousMonth(month)].filter(Boolean).map(key=>{
     const current=H.monthPeriod(key);
     const snapshots=current?H.snapshotsForPeriods({current,previous:null},options,activeReport,null,groupBy):{};
     return {month:key,current,snapshots};
    });
    const [newer,older]=monthlyReports;
    let monthComparison,earlierReport,oldestReport;
    const historyOptions=Object.fromEntries(performanceTabs.map(([key])=>[key,options[key]]));
    const historyReport=month=>{
     const current=H.monthPeriod(month);
     if(isFullMonth(current))return {month,current,snapshots:H.snapshotsForPeriods({current,previous:null},historyOptions,null,null,groupBy)};
    };
    if(isFullMonth(older?.current)&&Object.values(historyOptions).some(Boolean)){
     earlierReport=historyReport(previousMonth(older.month));
     if(earlierReport)oldestReport=historyReport(previousMonth(earlierReport.month));
    }
    if(options.comparison&&newer?.current&&older?.current){
     const comparisonPeriods={current:newer.current,previous:older.current};
     monthComparison={periods:comparisonPeriods,snapshot:H.snapshotsForPeriods(comparisonPeriods,{},tableReport,tableReport,groupBy)[tableReport]};
    }
    output={monthlyReports,monthComparison,earlierReport,oldestReport};
    date=monthlyReports.map(item=>item.month).join('・');
   }else{
    const snapshots=H.reportSnapshots(options,activeReport,tableReport,true,groupBy),range=current?.monthRange;
    output={snapshots,snapshot:snapshots[activeReport]};
    date=range?range.startMonth+'〜'+range.endMonth:current?.end.slice(0,7)||'試算';
   }
   if(options.unapplied){
    const basis=monthly?(output.monthlyReports[0]?.current||{end:month+'-01',rows:[]}):current;
    output.unappliedReport=H.unappliedReport(basis);
   }
   if(options.inRangeJobs){
    const throughMonth=monthly?month:current?.end?.slice(0,7)||calendarMonth();
    const months=H.reportMonths().filter(key=>key<=throughMonth).map(key=>({
     month:key,lines:H.inRangeJobLines(H.monthPeriod(key))
    }));
    output.inRangeJobHistory={throughMonth,months};
   }
   if(options.applicantMeeting){
    const reports=output.monthlyReports??[{current,snapshots:output.snapshots}];
    output.applicantMeetings=reports.map(applicantMeetingData);
   }
   const report=buildWorkbook({...base,...output});
   const reportName=options.applicantMeeting?'運用レポート（打ち合わせ用）.xlsx':paid?'最新月の有料求人.xlsx':'運用レポート.xlsx';
   const filename=[base.place.replace(/[\\/:*?"<>|]/g,'_'),date,reportName].join('_');
   H.download(filename,reportXlsx(report),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
   status.textContent=`${report.sheets.length}タブのレポートを作成しました。`;H.toast('タブ別の運用レポートをダウンロードしました。');
  }catch(error){status.textContent=error.message;H.toast(error.message);}finally{busy=false;button.disabled=false;}
 });
}
