import * as BM from './budget-months.js?v=8708d85663246715';
import * as C from './core.js?v=8708d85663246715';

export const validMonth=value=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(String(value||''));
export const monthOf=d=>C.validDate(d?.start)&&C.validDate(d?.end)&&d.start.slice(0,7)===d.end.slice(0,7)?d.start.slice(0,7):'';
export const monthLabel=month=>validMonth(month)?month.slice(0,4)+'年'+Number(month.slice(5))+'月':'月をまたぐ期間';
export function lastDayOf(month){
 const [year,number]=month.split('-').map(Number);
 return `${month}-${new Date(Date.UTC(year,number,0)).getUTCDate()}`;
}
function applicantMonthBounds(month){
 return {start:C.shiftDate(month+'-01',-1),end:C.shiftDate(lastDayOf(month),1)};
}
export function applicantMonthRows(file,month){
 if(!month||file.month===month)return file.rows;
 return file.month?[]:file.rows.filter(row=>row.date.startsWith(month));
}
const token=()=>crypto.randomUUID();
const time=()=>new Date().toISOString();
const stamp=data=>(data.datasets||[]).map(d=>[d.id,d.start,d.end,d.rows.length]).sort().map(x=>x.join('|')).join('\n');
const applicantStamp=data=>(data.applicantFiles||[]).map(f=>[f.id,f.rows.length,f.importedAt]).sort().map(x=>x.join('|')).join('\n');
export function parts(d){return Array.isArray(d.parts)?d.parts:[{id:d.id,name:d.name,start:d.start,end:d.end,rowCount:d.rows.length,importedAt:d.importedAt||'',contentHash:d.contentHash||'',excludedCount:d.excludedRows?.length||0,sourceRowCount:d.sourceRowCount??d.rows.length}];}
export function slots(data){
 const out=new Map(),ensure=month=>{if(!validMonth(month))return null;if(!out.has(month))out.set(month,{month,datasets:[],applicantFiles:[]});return out.get(month);};
 for(const month of [...(data.monthSlots||[]),...Object.keys(data.budgetMonths||{})])ensure(month);
 for(const d of data.datasets||[]){const slot=ensure(monthOf(d));if(slot)slot.datasets.push(d);}
 for(const f of data.applicantFiles||[]){const months=f.month?[f.month]:new Set(f.rows.map(row=>row.date.slice(0,7)));for(const month of months)ensure(month)?.applicantFiles.push(f);}
 return [...out.values()].sort((a,b)=>b.month.localeCompare(a.month));
}
export function applicantParts(file,month=''){
 const parts=Array.isArray(file.parts)&&file.parts.length?file.parts:[{id:file.id,name:file.name,importedAt:file.importedAt||''}],ids=new Set(parts.map(p=>p.id)),counts=new Map();let unknownRows=0;
 for(const row of applicantMonthRows(file,month)){const owner=row.sourcePartId||(parts.length===1?parts[0].id:'');if(ids.has(owner))counts.set(owner,(counts.get(owner)||0)+1);else unknownRows++;}
 return {parts:parts.map(p=>({...p,rowCount:counts.get(p.id)||0,deletable:(counts.get(p.id)||0)>0||unknownRows===0})),unknownRows};
}
function taggedApplicantRows(file,month){const parts=Array.isArray(file.parts)&&file.parts.length?file.parts:[{id:file.id,name:file.name}],fallback=parts.length===1?parts[0].id:'';return applicantMonthRows(file,month).map(r=>r.sourcePartId||!fallback?r:{...r,sourcePartId:fallback});}
export function removeApplicantPart(data,fileId,partId,month,{now=time()}={}){
 if(!validMonth(month))throw Error('応募者データの年月を確認してください。');const file=(data.applicantFiles||[]).find(f=>f.id===fileId);if(!file)throw Error('応募者ファイルが見つかりません。');const info=applicantParts(file,month),part=info.parts.find(p=>p.id===partId);if(!part)throw Error('元CSVが見つかりません。');if(!part.deletable)throw Error('この旧データはCSVごとの内訳が未記録です。月単位で整理してください。');
 const inMonth=row=>(file.month||row.date.slice(0,7))===month;
 const tagged=taggedApplicantRows(file,month),remove=new Set(tagged.filter(r=>r.sourcePartId===partId).map(r=>r.id)),rows=file.rows.filter(r=>!inMonth(r)||!remove.has(r.id)),remainingElsewhere=rows.some(r=>r.sourcePartId===partId||!r.sourcePartId&&info.parts.length===1),parts=info.parts.filter(p=>p.id!==partId||remainingElsewhere).map(({rowCount,deletable,...p})=>p);
 data.applicantFiles=data.applicantFiles.filter(f=>f.id!==fileId);if(rows.length)data.applicantFiles.push({...file,rows,parts,importedAt:now});log(data,{kind:'applicants',action:'remove-part',month,at:now,from:tagged.length,to:rows.filter(inMonth).length,files:[part.name]});return data;
}
function withoutApplicantMonths(files,months){
 return files.flatMap(file=>{
  if(file.month)return months.has(file.month)?[]:[file];
  const rows=file.rows.filter(row=>!months.has(row.date.slice(0,7)));
  return rows.length?[{...file,rows}]:[];
 });
}
export function normalizeMonthly(data){
 data.monthSlots??=[];data.monthHistory??=[];
 if(data.monthDataVersion!==1){data.followLatest=true;data.compareAuto=true;data.scope='current';data.monthDataVersion=1;}
 return data;
}
export function selectPeriods(data,datasets=data.datasets){
 const ordered=[...datasets].sort((a,b)=>a.end.localeCompare(b.end)||a.start.localeCompare(b.start)||String(a.updatedAt||'').localeCompare(String(b.updatedAt||'')));
 if(data.followLatest!==false||!ordered.some(d=>d.id===data.current))data.current=ordered.at(-1)?.id||'';
 const current=ordered.find(d=>d.id===data.current),previous=ordered.filter(d=>current&&d.id!==current.id&&d.end<current.start&&(!monthOf(current)||monthOf(d)!==monthOf(current))).at(-1);
 if(data.compareAuto!==false)data.previous=previous?.id||'';
 else if(!ordered.some(d=>d.id===data.previous)||data.previous===data.current)data.previous='';
 return {current:ordered.find(d=>d.id===data.current)||null,previous:ordered.find(d=>d.id===data.previous)||null};
}
export function evaluationIds(data,datasets=data.datasets){
 const current=datasets.find(d=>d.id===data.current);if(!current)return [];
 if(data.scope==='pair')return [...new Set([data.current,data.previous].filter(id=>datasets.some(d=>d.id===id)))];
 if(data.scope==='all')return datasets.filter(d=>d.end<=current.end).map(d=>d.id);
 return [current.id];
}
export function combineAds(input,{month,id=token(),now=time(),revision=1,links={}}={}){
 if(!validMonth(month)||!input.length)throw Error('保存する年月とCSVを確認してください。');
 const first=input[0];if(input.some(d=>monthOf(d)!==month))throw Error('月をまたぐ広告CSVは月別に出力してください。月別の数値を日割りで推定しません。');
 if(input.some(d=>d.start!==first.start||d.end!==first.end))throw Error('分割CSVの開始日・終了日が一致していません。追加は同じ集計期間のCSVを指定してください。期間が延びた月途中の更新は「月のデータを入れ替える」を使ってください。');
 const rows=[],fileParts=[],seen=new Map(),partIds=new Set(),hashes=new Set();
 for(const d of input){
  for(const part of parts(d)){if(partIds.has(part.id))throw Error('同じ分割ファイルが重複しています。');partIds.add(part.id);if(part.contentHash&&hashes.has(part.contentHash))throw Error('同じ内容のCSVが重複しています。１つだけ指定してください。');if(part.contentHash)hashes.add(part.contentHash);fileParts.push({...part});}
  for(const row of d.rows){const key=C.resolveKey(row.key,links);if(seen.has(key))throw Error('分割CSVに同じ求人が重複しています：'+(row.ref||row.title)+'。複製求人の別の参照番号は残し、同じ求人の重複を取り除いてください。');seen.set(key,true);rows.push({...row,sourcePartId:row.sourcePartId||d.id});}
 }
 if(!rows.length&&input.some(d=>d.excludedRows?.length))throw Error('件数逆転行の除外後に、取り込める求人がありません。対象のCSVを確認してください。');
 if(rows.length>250000)throw Error('１か月の広告実績は２５万原稿以内で指定してください。');
 return {id,name:monthLabel(month)+'の実績',month,start:first.start,end:first.end,rows,parts:fileParts,updatedAt:now,revision,warnings:input.flatMap(d=>d.warnings||[]),excludedRows:input.flatMap(d=>(d.excludedRows||[]).map(r=>({...r,sourcePartId:r.sourcePartId||d.id})))};
}
export function prepareAds(data,incoming,{mode='replace',targetMonth='',idFactory=token,now=time(),consolidate=false}={}){
 if(!['replace','append'].includes(mode))throw Error('保存方法を選んでください。');
 const groups=new Map();
 for(const d of incoming){const month=monthOf(d);if(!month)throw Error('月をまたぐ広告CSVは月別に出力してください。');if(targetMonth&&month!==targetMonth)throw Error('選択した年月とCSVの集計期間が一致していません。保存先または開始日・終了日を確認してください。');if(!groups.has(month))groups.set(month,[]);groups.get(month).push(d);}
 if(consolidate&&targetMonth&&validMonth(targetMonth)&&!groups.size)groups.set(targetMonth,[]);
 if(!groups.size)throw Error('取り込むCSVがありません。');
 let datasets=[...data.datasets];const summaries=[];
 for(const [month,add]of groups){
  const old=datasets.filter(d=>monthOf(d)===month),source=mode==='append'?[...old,...add]:add;
  const replacement=combineAds(source,{month,id:idFactory(),now,links:data.links,revision:Math.max(0,...old.map(d=>d.revision||1))+1});
  const oldEnd=old.map(d=>d.end).sort().at(-1)||'',earlier=mode==='replace'&&oldEnd>replacement.end;
  datasets=datasets.filter(d=>monthOf(d)!==month);C.assertNoOverlap(datasets,replacement,k=>C.resolveKey(k,data.links));datasets.push(replacement);
  summaries.push({month,mode,oldIds:old.map(d=>d.id),oldFiles:old.flatMap(parts),newFiles:parts(replacement),oldRows:old.reduce((n,d)=>n+d.rows.length,0),newRows:replacement.rows.length,oldEnd,start:replacement.start,end:replacement.end,earlier,replacementId:replacement.id,excludedRows:replacement.excludedRows||[],metrics:C.totals(replacement.rows)});
 }
 return {kind:'ads',base:stamp(data),datasets,summaries,now};
}
function log(data,entry){data.monthHistory=[...(data.monthHistory||[]),entry].slice(-100);}
export function applyAds(data,plan,{confirmEarlier=false}={}){
 if(plan.kind!=='ads'||plan.base!==stamp(data))throw Error('保存済みの実績が変わりました。取り込み内容を再確認してください。');
 if(plan.summaries.some(s=>s.earlier)&&!confirmEarlier)throw Error('保存済みより短い集計期間へ入れ替えることを確認してください。');
 const removed=new Set(plan.summaries.flatMap(s=>s.oldIds)),added=plan.summaries.map(s=>s.replacementId);
 if(Array.isArray(data.selectedDatasetIds))data.selectedDatasetIds=[...new Set([...data.selectedDatasetIds.filter(id=>!removed.has(id)),...added])];
 const changed=plan.summaries.find(s=>s.oldIds.includes(data.current));if(changed)data.current=changed.replacementId;
 data.datasets=plan.datasets;data.monthViewYear=plan.summaries.map(s=>s.month).sort().at(-1).slice(0,4);data.monthSlots=[...new Set([...(data.monthSlots||[]),...plan.summaries.map(s=>s.month)])];
 for(const s of plan.summaries)log(data,{kind:'ads',action:s.mode,month:s.month,at:plan.now,from:s.oldRows,to:s.newRows,files:s.newFiles.map(p=>p.name),datasetId:s.replacementId});
 selectPeriods(data);return data;
}
export function prepareApplicants(data,input,{mode='replace',targetMonth='',idFactory=token,now=time()}={}){
 if(!['replace','append'].includes(mode))throw Error('応募者データの保存方法を選んでください。');
 if(targetMonth&&!validMonth(targetMonth))throw Error('応募者データを保存する年月を確認してください。');
 const allowed=targetMonth?applicantMonthBounds(targetMonth):null;
 const byMonth=new Map();
 for(const file of input)for(const row of file.rows){
  const month=targetMonth||row.date.slice(0,7);
  if(!validMonth(month))throw Error('応募受付日の年月を確認してください。');
  if(allowed&&(row.date<allowed.start||row.date>allowed.end))throw Error('保存先の月から前後１日を超える受付日があります。CSVの対象期間か、保存先の年月を確認してください。');
  if(!byMonth.has(month))byMonth.set(month,[]);
  byMonth.get(month).push({row,file});
 }
 if(!byMonth.size)throw Error('応募者データがありません。');
 const stored=data.applicantFiles||[],files=withoutApplicantMonths(stored,new Set(byMonth.keys())),summaries=[];
 for(const [month,entries]of byMonth){
  const oldFiles=stored.filter(file=>applicantMonthRows(file,month).length),old=oldFiles.flatMap(f=>taggedApplicantRows(f,month)),rows=new Map(mode==='append'?old.map(r=>[r.id,r]):[]);let repeated=0;
  for(const {row,file}of entries){if(rows.has(row.id))repeated++;rows.set(row.id,{...row,sourcePartId:file.id});}
  if(rows.size>250000)throw Error('１か月の応募者データは２５万記録以内で指定してください。');
  const dates=[...rows.values()].map(r=>r.date).sort(),names=[...new Set(entries.map(x=>x.file.name))],id=idFactory();
  files.push({id,name:monthLabel(month)+'の応募者',month,encoding:'mixed',importedAt:now,parts:[...new Map([...(mode==='append'?oldFiles.flatMap(f=>f.parts?.length?f.parts:[{id:f.id,name:f.name,importedAt:f.importedAt||''}]):[]),...entries.map(x=>({id:x.file.id,name:x.file.name,importedAt:now}))].map(part=>[part.id,part])).values()],rows:[...rows.values()]});
  summaries.push({month,mode,oldRows:old.length,newRows:rows.size,repeated,files:names,start:dates[0],end:dates.at(-1),boundaryRows:dates.filter(date=>!date.startsWith(month)).length});
 }
 return {kind:'applicants',base:applicantStamp(data),files,summaries,now};
}
export function applyApplicants(data,plan){
 if(plan.kind!=='applicants'||plan.base!==applicantStamp(data))throw Error('応募者データが変わりました。取り込み内容を再確認してください。');
 data.applicantFiles=plan.files;data.monthViewYear=plan.summaries.map(s=>s.month).sort().at(-1).slice(0,4);data.monthSlots=[...new Set([...(data.monthSlots||[]),...plan.summaries.map(s=>s.month)])];
 for(const s of plan.summaries)log(data,{kind:'applicants',action:s.mode,month:s.month,at:plan.now,from:s.oldRows,to:s.newRows,files:s.files});return data;
}
export function removePart(data,datasetId,partId,{idFactory=token,now=time()}={}){
 const d=data.datasets.find(d=>d.id===datasetId);if(!d)throw Error('対象の実績が見つかりません。');const keep=parts(d).filter(p=>p.id!==partId);if(keep.length===parts(d).length)throw Error('分割ファイルが見つかりません。');
 const rows=d.rows.filter(r=>(r.sourcePartId||d.id)!==partId),next=keep.length&&rows.length?{...d,id:idFactory(),rows,excludedRows:(d.excludedRows||[]).filter(r=>(r.sourcePartId||d.id)!==partId),parts:keep,updatedAt:now,revision:(d.revision||1)+1}:null;
 data.datasets=data.datasets.filter(x=>x.id!==d.id);if(next)data.datasets.push(next);
 if(Array.isArray(data.selectedDatasetIds)){const was=data.selectedDatasetIds.includes(d.id);data.selectedDatasetIds=data.selectedDatasetIds.filter(id=>id!==d.id);if(was&&next)data.selectedDatasetIds.push(next.id);}
 if(data.current===d.id)data.current=next?.id||'';log(data,{kind:'ads',action:'remove-part',month:monthOf(d),at:now,from:d.rows.length,to:rows.length,files:parts(d).filter(p=>p.id===partId).map(p=>p.name)});selectPeriods(data);return data;
}
export function removeMonth(data,month,{ads=true,applicants=true,budgets=false,now=time()}={}){
 if(!validMonth(month)||!ads&&!applicants&&!budgets)throw Error('削除する年月とデータを選んでください。');
 if(ads){const ids=new Set(data.datasets.filter(d=>monthOf(d)===month).map(d=>d.id));data.datasets=data.datasets.filter(d=>!ids.has(d.id));if(Array.isArray(data.selectedDatasetIds))data.selectedDatasetIds=data.selectedDatasetIds.filter(id=>!ids.has(id));}
 if(applicants)data.applicantFiles=withoutApplicantMonths(data.applicantFiles||[],new Set([month]));
 if(budgets)BM.removeBudgetMonth(data,month);
 log(data,{kind:'month',action:'delete',month,at:now,ads,applicants,budgets});selectPeriods(data);return data;
}
export function validateMonthly(data){
 if(data.monthSlots!==undefined&&(!Array.isArray(data.monthSlots)||data.monthSlots.length>1200||data.monthSlots.some(m=>!validMonth(m))))throw Error('年月の保存枠を確認してください。');
 if(data.monthHistory!==undefined&&(!Array.isArray(data.monthHistory)||data.monthHistory.length>100))throw Error('月別更新の履歴を確認してください。');
 for(const f of data.applicantFiles||[]){
  if(f.month!==undefined){
   if(!validMonth(f.month))throw Error('応募者データの保存月を確認してください。');
   const {start,end}=applicantMonthBounds(f.month);
   if(f.rows.some(row=>row.date<start||row.date>end))throw Error('応募者データが保存月の前後１日を超えています。');
  }
  if(f.parts){if(!Array.isArray(f.parts))throw Error('応募者CSVの元ファイル情報を確認してください。');const ids=new Set();for(const p of f.parts){if(typeof p.id!=='string'||typeof p.name!=='string'||ids.has(p.id))throw Error('応募者CSVの元ファイル情報を確認してください。');ids.add(p.id);}if(f.rows.some(row=>row.sourcePartId!==undefined&&!ids.has(row.sourcePartId)))throw Error('応募記録と元CSVの対応を確認してください。');}
 }
 for(const d of data.datasets||[]){if(d.month!==undefined&&(d.month!==monthOf(d)||!Array.isArray(d.parts)))throw Error('月別の実績と集計期間が一致しません。');if(d.parts){const ids=new Set();for(const p of d.parts){if(typeof p.id!=='string'||ids.has(p.id)||typeof p.name!=='string'||p.start!==d.start||p.end!==d.end)throw Error('分割CSVの保存情報を確認してください。');ids.add(p.id);}if(d.rows.some(r=>!ids.has(r.sourcePartId)))throw Error('原稿と分割CSVの対応が正しくありません。');}}
 return data;
}
