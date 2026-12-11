import * as C from './core.js?v=8708d85663246715';
import * as M from './months.js?v=8708d85663246715';
import * as BM from './budget-months.js?v=8708d85663246715';
import {campaignKey} from './budgets.js?v=8708d85663246715';

export const budgetSourceKey=entry=>JSON.stringify([entry.source||'手入力',entry.importedAt||'',entry.sheet||'']);

export function sourceSummary(data,month,{datasetId}={}){
 if(!M.validMonth(month))throw Error('参照元を確認する年月を選んでください。');
 const selected=new Set(data.selectedDatasetIds??data.datasets.map(d=>d.id));
 const datasets=data.datasets.filter(d=>M.monthOf(d)===month&&(!datasetId||d.id===datasetId));
 const ads=datasets.flatMap(d=>M.parts(d).map(part=>({kind:'ads',id:part.id,datasetId:d.id,name:part.name,rows:part.rowCount??d.rows.filter(r=>(r.sourcePartId||d.id)===part.id).length,start:d.start,end:d.end,importedAt:part.importedAt||d.updatedAt||'',reference:d.id===data.current?'基準期間':d.id===data.previous?'比較期間':selected.has(d.id)?'保管中':'集計対象から外れている',excluded:part.excludedCount||0})));
 const applicants=[];let applicantRows=0,unknownRows=0;
 for(const file of data.applicantFiles||[]){const rows=M.applicantMonthRows(file,month);if(!rows.length)continue;applicantRows+=rows.length;const info=M.applicantParts(file,month);unknownRows+=info.unknownRows;const dates=rows.map(row=>row.date).sort();for(const part of info.parts)applicants.push({kind:'applicants',id:part.id,fileId:file.id,name:part.name,rows:part.rowCount,unknown:info.unknownRows>0&&!part.deletable,deletable:part.deletable,importedAt:part.importedAt||file.importedAt||'',start:dates[0],end:dates.at(-1)});}
 const budget=BM.monthBudget(data,month),campaigns=new Set(datasets.flatMap(d=>d.rows.map(row=>campaignKey(row.campaign)))),budgets=Object.values(budget.campaignBudgets||{}).filter(entry=>!datasetId||campaigns.has(entry.key)).map(entry=>({...entry,kind:'budget',budgetKind:entry.kind,name:entry.source||'手入力',rows:1})),groups=new Map();
 for(const entry of budgets){const key=budgetSourceKey(entry);if(!groups.has(key))groups.set(key,{key,name:entry.name,importedAt:entry.importedAt||'',sheet:entry.sheet||'',entries:[]});groups.get(key).entries.push(entry);}
 const branchSource=budget.branchSource?.kind==='campaign-totals'?'キャンペーン予算の合計をコピーして保存':budget.branchSource?.kind==='manual'?'手入力で保存':'保存済みの月額予算（元資料未記録）';
 return {month,datasets,ads,applicants,applicantRows,unknownRows,budget,budgets,budgetSources:[...groups.values()],branchSource,adRows:datasets.reduce((n,d)=>n+d.rows.length,0),adMetrics:C.totals(datasets.flatMap(d=>d.rows)),budgetNames:[...new Set(budgets.map(e=>e.name))]};
}

export function dataCounts(data){return {months:M.slots(data).length,adRows:data.datasets.reduce((n,d)=>n+d.rows.length,0),applicantRows:(data.applicantFiles||[]).reduce((n,f)=>n+f.rows.length,0),adFiles:data.datasets.reduce((n,d)=>n+M.parts(d).length,0)};}

export function describeRemoval(data,target){
 const summary=sourceSummary(data,target.month),base={...target,rows:0,spend:null,applications:null};
 if(target.kind==='ads'){
  const source=summary.ads.find(x=>x.datasetId===target.datasetId&&x.id===target.partId);if(!source)throw Error('広告実績の元CSVが見つかりません。');const dataset=summary.datasets.find(d=>d.id===target.datasetId),rows=dataset.rows.filter(r=>(r.sourcePartId||dataset.id)===target.partId),metrics=C.totals(rows);return {...base,label:source.name,rows:rows.length,spend:metrics.spend,applications:metrics.applications,note:'このCSVに含まれる求人実績だけを削除します。他のCSV・応募者データ・予算は残ります。'};
 }
 if(target.kind==='applicants'){
  const source=summary.applicants.find(x=>x.fileId===target.fileId&&x.id===target.partId);if(!source)throw Error('応募者の元CSVが見つかりません。');if(!source.deletable)throw Error('旧データのCSV別内訳が未記録です。この月の応募者データ単位で削除してください。');return {...base,label:source.name,rows:source.rows,note:'選んだ月の、このCSVに対応する現在の応募記録を削除します。同じ記録の上書き前の内容には戻しません。他の月は残ります。'};
 }
 if(target.kind==='budget'){
  const entry=summary.budgets.find(e=>e.key===target.key);if(!entry)throw Error('キャンペーン予算が見つかりません。');return {...base,label:entry.campaign,rows:1,note:'この月のキャンペーン予算だけを削除します。配分試算用の月額予算は別設定です。'};
 }
 if(target.kind==='budget-source'){const source=summary.budgetSources.find(group=>group.key===target.sourceKey);if(!source)throw Error('予算の元資料が見つかりません。');return {...base,label:source.name,rows:source.entries.length,note:'この月の、この元資料に対応するキャンペーン予算を削除します。配分用月額は別の保存値として残ります。'};}
 if(target.kind==='branch-budget')return {...base,label:M.monthLabel(target.month)+'の配分用月額予算',note:'月額予算・消化額・試算基準日を削除します。キャンペーン別の予算は残ります。'};
 if(target.kind==='ads-month')return {...base,label:M.monthLabel(target.month)+'の広告実績',rows:summary.adRows,spend:summary.adMetrics.spend,applications:summary.adMetrics.applications,note:'この月の広告実績を削除します。応募者データ・予算・他の月は残ります。'};
 if(target.kind==='applicants-month')return {...base,label:M.monthLabel(target.month)+'の応募者データ',rows:summary.applicantRows,note:'この月の応募者データを削除します。広告実績・予算・他の月は残ります。'};
 if(target.kind==='budget-month')return {...base,label:M.monthLabel(target.month)+'の予算',rows:summary.budgets.length,note:'この月のキャンペーン予算と配分用月額予算を削除します。広告実績・応募者データ・他の月は残ります。'};
 throw Error('削除するデータを確認してください。');
}

export function removeSource(data,target,options={}){
 describeRemoval(data,target);
 if(target.kind==='ads')return M.removePart(data,target.datasetId,target.partId,options);
 if(target.kind==='applicants')return M.removeApplicantPart(data,target.fileId,target.partId,target.month,options);
 if(target.kind==='budget'){const book={...BM.monthBudget(data,target.month).campaignBudgets};delete book[target.key];BM.saveBudgetMonth(data,target.month,{campaignBudgets:book});return data;}
 if(target.kind==='budget-source'){const book=Object.fromEntries(Object.entries(BM.monthBudget(data,target.month).campaignBudgets).filter(([,entry])=>budgetSourceKey(entry)!==target.sourceKey));BM.saveBudgetMonth(data,target.month,{campaignBudgets:book});return data;}
 if(target.kind==='branch-budget'){BM.saveBudgetMonth(data,target.month,{budget:'',spentOverride:'',planDate:'',branchSource:null});return data;}
 return M.removeMonth(data,target.month,{ads:target.kind==='ads-month',applicants:target.kind==='applicants-month',budgets:target.kind==='budget-month',...options});
}
