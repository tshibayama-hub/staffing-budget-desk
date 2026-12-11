import * as C from './core.js?v=a101a13b47c5a2b6';
import {validMonth, monthLabel, monthOf, lastDayOf as lastDay} from './months.js?v=a101a13b47c5a2b6';

export const calendarMonth=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit'}).format(date);
export const spansMultipleMonths=period=>!!period?.monthRange&&period.monthRange.startMonth!==period.monthRange.endMonth;

export function previousMonth(month) {
 if(!validMonth(month))return '';
 const [year,number]=month.split('-').map(Number);
 const result=number===1?`${year-1}-12`:`${year}-${String(number-1).padStart(2,'0')}`;
 return validMonth(result)?result:'';
}

function nextMonth(month) {
 const [year, number]=month.split('-').map(Number);
 return number===12?`${year+1}-01`:`${year}-${String(number+1).padStart(2,'0')}`;
}

export function monthsBetween(startMonth,endMonth) {
 if(!validMonth(startMonth)||!validMonth(endMonth)||startMonth>endMonth)return [];
 const months=[];
 for(let month=startMonth;month<=endMonth;month=nextMonth(month))months.push(month);
 return months;
}

export function reportMonths(datasets) {
 const months=new Set(datasets.flatMap(d=>monthsBetween(d.start.slice(0,7),d.end.slice(0,7))));
 return [...months].sort();
}

export function monthPeriod(datasets,month,links={}) {
 if(!validMonth(month))return null;
 const sources=datasets.filter(dataset=>monthOf(dataset)===month);
 if(sources.length<2)return sources[0]||null;
 const result=buildMonthReport(sources,{startMonth:month,endMonth:month},links);
 const start=sources.map(source=>source.start).sort()[0],end=sources.map(source=>source.end).sort().at(-1);
 return {...result,start,end,name:monthLabel(month)};
}

export function isFullMonth(period) {
 const month=monthOf(period);
 return !!month&&period.start===month+'-01'&&period.end===lastDay(month)&&!period.monthRange?.partial.length;
}

export function monthCoverage(period) {
 if(!period)return '広告実績CSV未登録';
 const dates=`${period.start.replaceAll('-','/')}〜${period.end.replaceAll('-','/')}`,month=monthOf(period);
 return dates+(isFullMonth(period)?'（月全体）':month?'（一部の日付）':'');
}

// A job can change campaign or category ID between CSV reporting periods.
// Preserve both scopes and use the last metadata within each scope.
export function buildMonthReport(datasets,{startMonth,endMonth},links={}) {
 const months=monthsBetween(startMonth,endMonth);
 if(!months.length)throw Error('開始月と終了月を確認してください。');
 const start=`${startMonth}-01`,end=lastDay(endMonth);
 const overlaps=datasets.filter(d=>d.start<=end&&d.end>=start);
 const sources=overlaps.filter(d=>d.start>=start&&d.end<=end).sort((a,b)=>a.end.localeCompare(b.end)||a.start.localeCompare(b.start));
 const skipped=overlaps.filter(d=>d.start<start||d.end>end);
 const groups=new Map();
 for(const source of sources)for(const row of source.rows){
  const key=JSON.stringify([C.resolveKey(row.key,links),row.campaign,C.norm(C.categoryJobId(row))]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 const rows=[...groups.values()].map(records=>({...records.at(-1),...C.totals(records)}));
 const missing=months.filter(month=>!sources.some(d=>d.start<=lastDay(month)&&d.end>=`${month}-01`));
 const partial=months.filter(month=>{
  if(missing.includes(month))return false;
  const days=new Set();
  for(const source of sources){
   if(source.start>lastDay(month)||source.end<`${month}-01`)continue;
   const first=source.start.startsWith(month)?Number(source.start.slice(8)):1;
   const last=source.end.startsWith(month)?Number(source.end.slice(8)):Number(lastDay(month).slice(8));
   for(let day=first;day<=last;day++)days.add(day);
  }
  return days.size<Number(lastDay(month).slice(8));
 });
 return {id:`month-report:${startMonth}:${endMonth}`,name:`${monthLabel(startMonth)}〜${monthLabel(endMonth)}`,start,end,rows,
  monthRange:{startMonth,endMonth,months,missing,partial,skipped,sources}};
}

const shiftedApplicantMonths=new WeakMap();
function shiftedMonthByRecord(files){
 if(!shiftedApplicantMonths.has(files)){
  const months=new Map();
  for(const file of files)if(file.month)for(const row of file.rows){
   if(!row.date.startsWith(file.month))months.set(row.id,file.month);
  }
  shiftedApplicantMonths.set(files,months);
 }
 return shiftedApplicantMonths.get(files);
}

// Keep a boundary record in the month chosen at import even if its calendar
// month also contains a copy of the same application.
export function applicantSources(files,datasets) {
 if(!files?.length||!datasets.length)return [];
 const ranges=datasets.map(dataset=>[dataset.start.slice(0,7),dataset.end.slice(0,7)]);
 const included=month=>ranges.some(([start,end])=>month>=start&&month<=end);
 const selected=[],shifted=shiftedMonthByRecord(files);
 const owns=(id,month)=>!shifted.has(id)||shifted.get(id)===month;
 for(const file of files){
  if(file.month){
   if(!included(file.month))continue;
   selected.push(shifted.size?{...file,rows:file.rows.filter(row=>owns(row.id,file.month))}:file);
   continue;
  }
  const rows=file.rows.filter(row=>{const month=row.date.slice(0,7);return included(month)&&owns(row.id,month);});
  if(rows.length)selected.push({...file,rows});
 }
 return selected;
}

export function storedApplicantMonths(files) {
 const months=new Set();
 for(const file of files){
  if(file.month){months.add(file.month);continue;}
  for(const row of file.rows)months.add(row.date.slice(0,7));
 }
 return months;
}

export function coverageNotes(dataset,applicantFiles) {
 const range=dataset?.monthRange;
 if(!range)return [];
 const format=months=>months.map(monthLabel).join('、');
 const missing=new Set(range.missing),applicantMonths=applicantFiles?storedApplicantMonths(applicantFiles):null;
 const noApplicants=applicantMonths?range.months.filter(month=>!missing.has(month)&&!applicantMonths.has(month)):[];
 return [
  `${range.months.length-range.missing.length}／${range.months.length}か月の広告実績を集計`,
  range.missing.length?`広告CSV未登録・対象外の月　${format(range.missing)}`:'',
  range.partial.length?`一部の日付のみ収録　${format(range.partial)}`:'',
  range.skipped.length?`指定期間の境界をまたぐ${range.skipped.length}件のCSVは、期間全体を選ぶと集計できます。`:'',
  noApplicants.length?`応募者CSV未登録の月　${format(noApplicants)}。全経路・年齢は照合できた分を表示します。`:''
 ].filter(Boolean);
}
