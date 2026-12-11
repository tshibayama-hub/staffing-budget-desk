import * as BM from './budget-months.js?v=8708d85663246715';
import {budgetSummary} from './budgets.js?v=8708d85663246715';
import * as M from './months.js?v=8708d85663246715';
import * as C from './core.js?v=8708d85663246715';

let H,applicantTarget='',applicantMode='replace',applicantScope='',candidate=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=x=>new Intl.NumberFormat('ja-JP').format(x),yen=x=>'¥'+n(Math.round(x));
const S=()=>H.state();
const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit'}).format(new Date());
const date=iso=>Number.isFinite(Date.parse(iso))?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(iso)):'旧データ';
export function configure(hooks){H=hooks;}
export const hasPending=()=>candidate!==null;
export function startApplicants({month='',mode='replace'}={}){applicantTarget=month;applicantMode=mode;applicantScope=H.scope();const input=document.getElementById('applicant-input');input.value='';input.click();}
function planApplicants(mode=applicantMode,targetMonth=applicantTarget){
 return M.prepareApplicants(S(),candidate,{mode,targetMonth,idFactory:H.uid});
}
function applicantReview(mode=applicantMode,targetMonth=applicantTarget){
 applicantMode=mode;
 applicantTarget=targetMonth;
 let plan,error;
 try{plan=planApplicants();}catch(cause){error=cause.message;}
 const summaries=(plan?.summaries||[]).map(summary=>`<div class="month-import-summary mt">
  <strong>${M.monthLabel(summary.month)}</strong>
  <p>${n(summary.oldRows)}記録→${n(summary.newRows)}記録${summary.repeated?'／同じ記録ID'+n(summary.repeated)+'件を統合':''}</p>
  <p class="help">応募受付日の範囲：${summary.start}〜${summary.end}<br>${summary.files.map(esc).join('／')}</p>
  ${summary.boundaryRows?`<p class="help">前月末・翌月初の${n(summary.boundaryRows)}記録を含みます。CSVの受付日はそのまま保存します。</p>`:''}
 </div>`).join('');
 H.modal(`${H.modalHead('応募者データの月別更新を確認')}<form class="body" id="monthly-applicants-form" data-month-scope="${esc(applicantScope)}">
  <div class="grid2">
   <label class="stack">保存先の年月<input type="month" name="targetMonth" data-month-applicant-target="1" min="2000-01" max="2099-12" value="${esc(targetMonth)}"></label>
   <label class="stack">保存方法<select name="mode" data-month-applicant-mode="1"><option value="replace" ${mode==='replace'?'selected':''}>応募者データを入れ替える</option><option value="append" ${mode==='append'?'selected':''}>応募者データへ追加する</option></select></label>
  </div>
  <p class="help mt">年月を指定すると、前月末・翌月初の１日分も指定月に含めます。空欄の場合は受付日で月ごとに分けて保存します。</p>
  <p class="help mt">CSVにある氏名はこのブラウザーに保存し、応募者確認メモで使用します。</p>
  <div class="note neutral mt">${mode==='replace'?'更新する月の全件CSVをまとめて指定してください。その月の古い応募者データを置き換え、他の月は残します。':'同じ応募記録IDは追加CSVの内容で更新します。同一人物の複数応募と、同じ応募記録の再取り込みは分けて扱います。'}</div>
  ${error?`<p class="error mt" role="alert">${esc(error)}</p>`:summaries}
  <div class="flex wrap mt"><button class="primary" type="submit" ${error?'disabled':''}>この内容で保存する</button><button type="button" data-month-action="cancel-applicants">取り消す</button></div>
 </form>`);
}
export function beginApplicants(files){candidate=files;if(!applicantScope)applicantScope=H.scope();H.navigate('setup');try{applicantReview();}catch(error){candidate=null;throw error;}}
export function panel(){
 const data=S(),slots=M.slots(data),years=Array.from({length:100},(_,i)=>String(2000+i)),year=years.includes(String(data.monthViewYear))?String(data.monthViewYear):slots[0]?.month.slice(0,4)||currentMonth().slice(0,4),visible=slots.filter(s=>s.month.startsWith(year)),legacy=data.datasets.filter(d=>!M.monthOf(d));
 return `<section class="card mb month-manager" id="monthly-data"><div class="between wrap"><div><h2>年月ごとのデータ</h2><p class="help">${esc(H.place())}の保存枠です。月途中の更新は同じ月へ入れ替え、先月などのデータは比較用に残せます。</p></div><span class="chip">${slots.length}か月／広告${n(data.datasets.reduce((sum,d)=>sum+d.rows.length,0))}原稿</span></div><div class="month-manager-tools mt"><label class="stack">表示する年<select data-month-year="1" aria-label="データを表示する年">${years.map(y=>`<option value="${y}" ${y===year?'selected':''}>${y}年</option>`).join('')}</select></label><form id="month-slot-form"><label class="stack">新しい年月の枠<input name="month" type="month" required value="${year+'-'+currentMonth().slice(5)}" min="2000-01" max="2099-12"></label><button type="submit" class="small">枠を追加</button></form><div class="month-reference"><span class="chip">${data.followLatest!==false?'最新月を自動で参照':'基準月を手動で選択中'}</span><button class="small" data-month-action="latest">最新月を使う</button></div></div><div class="note neutral mt"><strong>通常の改善判断は基準月のみ。</strong>比較月は別に選べます。複数月を合算する場合だけ「判断に使う実績」を変更してください。CSVの追加順ではなく、集計期間で最新を選びます。</div><div class="table-wrap mt"><table class="month-table"><thead><tr><th>年月</th><th>広告実績</th><th>応募者データ</th><th>予算</th><th>操作</th></tr></thead><tbody>${visible.map(slot=>{
 const budget=BM.monthBudget(data,slot.month),budgetSum=budgetSummary(Object.values(budget.campaignBudgets)),ads=[...slot.datasets].sort((a,b)=>a.end.localeCompare(b.end)),selected=ads.find(d=>d.id===data.current),latest=ads.at(-1),records=new Set(slot.applicantFiles.flatMap(f=>M.applicantMonthRows(f,slot.month).map(r=>r.id))),fileParts=ads.flatMap(d=>M.parts(d).map(part=>({part,dataset:d}))),canCombine=ads.length>1&&ads.every(d=>d.start===ads[0].start&&d.end===ads[0].end);
 return `<tr data-month-slot="${slot.month}"><td><strong>${M.monthLabel(slot.month)}</strong><button class="small mt" data-source-month="${slot.month}">参照元を管理</button>${selected?'<span class="badge good mt">基準月</span>':''}${ads.some(d=>d.id===data.previous)?'<span class="badge mt">比較月</span>':''}${latest?`<button class="small mt" data-month-current="${esc(latest.id)}">この月を見る</button>`:'<span class="job-meta">未登録</span>'}</td><td>${ads.length?`<strong>${n(ads.reduce((sum,d)=>sum+d.rows.length,0))}原稿／${fileParts.length}ファイル</strong>${ads.map(d=>`<div class="job-meta">${d.start}〜${d.end}／費用${yen(C.totals(d.rows).spend)}${d.excludedRows?.length?'<br>件数逆転'+n(d.excludedRows.length)+'行を除外／費用'+yen(d.excludedRows.reduce((sum,r)=>sum+r.spend,0))+'・応募'+n(d.excludedRows.reduce((sum,r)=>sum+r.applications,0))+'件':''}${d.updatedAt?'<br>更新：'+date(d.updatedAt):''}</div>`).join('')}${ads.length>1?`<div class="month-legacy">旧形式の${ads.length}期間を保持しています。${canCombine?'<button class="small" data-month-combine="'+slot.month+'">分割CSVを１枠にまとめる</button>':'期間を自動では足し合わせません。更新時にこの月の全件を入れ替えられます。'}</div>`:''}<details class="mt"><summary>保存ファイルを確認・削除</summary>${fileParts.map(({part,dataset})=>`<div class="month-part"><span class="break">${esc(part.name)}<span class="job-meta">${n(part.rowCount??dataset.rows.filter(r=>(r.sourcePartId||dataset.id)===part.id).length)}原稿</span></span><button class="small" data-month-part="${esc(part.id)}" data-part-dataset="${esc(dataset.id)}">削除</button></div>`).join('')}</details>`:'<p class="help">広告実績は未登録です。</p>'}</td><td><strong>${n(records.size)}記録</strong><p class="help">CSV収録の応募記録<br>他求人・未照合を含む</p>${slot.applicantFiles.length?`<div class="job-meta">更新：${date(slot.applicantFiles.map(f=>f.importedAt||'').sort().at(-1))}</div>`:''}<button class="small mt" data-month-applicants="${slot.month}">応募者CSVを更新</button></td><td><strong>${budget.budget!==''?yen(Number(budget.budget)):'支店予算未設定'}</strong><p class="help">キャンペーン予算${budgetSum.count}件${budgetSum.budget!==null?'<br>合計'+yen(budgetSum.budget):''}</p><button class="small mt" data-budget-month-settings="${slot.month}">この月の予算を設定</button></td><td><div class="month-actions"><button class="primary small" data-month-upload="${slot.month}">広告CSVを${ads.length?'更新':'登録'}</button>${ads.length?`<button class="small" data-month-append="${slot.month}">分割CSVを追加</button>`:''}<button class="small ghost" data-month-delete="${slot.month}">この月の削除設定</button></div></td></tr>`;
 }).join('')||'<tr><td colspan="5" class="empty">この年の月別データはまだありません。年月の枠を追加するか、CSVを読み込んでください。</td></tr>'}</tbody></table></div><p class="help mt">１か月分が複数CSVでも、同じ開始日・終了日のファイルをまとめて登録できます。追加は同じ期間の別求人に使い、累計期間が延びた更新は入れ替えてください。入れ替え後は古い月途中の実績を重ねて保存しません。</p>${legacy.length?`<details class="mt"><summary>月をまたぐ旧形式データ（${legacy.length}期間）</summary>${legacy.map(d=>`<div class="file-row between"><span>${esc(d.name)}<span class="job-meta">${d.start}〜${d.end}</span></span><button class="small" data-delete-dataset="${esc(d.id)}">削除</button></div>`).join('')}<p class="help">月別の内訳がないため自動分割しません。月別CSVで登録し直すまで、そのまま残します。</p></details>`:''}${data.monthHistory?.length?`<details class="mt"><summary>月別の更新履歴（${data.monthHistory.length}件）</summary>${[...data.monthHistory].reverse().slice(0,20).map(h=>`<div class="month-history"><strong>${M.monthLabel(h.month)}</strong><span>${h.kind==='applicants'?'応募者':h.kind==='ads'?'広告実績':'月のデータ'}／${{replace:'入れ替え',append:'追加・結合','remove-part':'ファイル削除',delete:'削除'}[h.action]||esc(h.action)}</span><span>${h.from!==undefined?n(h.from)+'→'+n(h.to)+'件／':''}${date(h.at)}</span></div>`).join('')}</details>`:''}</section>`;
}
export function installEvents(){
 document.addEventListener('close',event=>{if(event.target.id==='modal')candidate=null;},true);
 document.addEventListener('click',event=>{const el=event.target.closest('button');if(!el)return;const d=el.dataset;try{
  if(d.monthUpload||d.monthAppend){H.startAdUpload({month:d.monthUpload||d.monthAppend,mode:d.monthAppend?'append':'replace'});return;}
  if(d.monthApplicants){startApplicants({month:d.monthApplicants});return;}
  if(d.monthAction==='cancel-applicants'){candidate=null;H.closeModal();return;}
  if(d.monthAction==='latest'){const latest=[...S().datasets].sort((a,b)=>a.end.localeCompare(b.end)).at(-1);if(latest&&Array.isArray(S().selectedDatasetIds)&&!S().selectedDatasetIds.includes(latest.id))S().selectedDatasetIds.push(latest.id);S().followLatest=true;S().scope='current';M.selectPeriods(S(),H.datasets());H.save();H.render();H.toast('最新月を基準にしました。');return;}
  if(d.monthCurrent){if(Array.isArray(S().selectedDatasetIds)&&!S().selectedDatasetIds.includes(d.monthCurrent))S().selectedDatasetIds.push(d.monthCurrent);S().current=d.monthCurrent;S().followLatest=false;S().scope='current';M.selectPeriods(S(),H.datasets());H.save();H.navigate('overview');return;}
  if(d.monthCombine){H.reviewAds(M.prepareAds(S(),[],{mode:'append',targetMonth:d.monthCombine,consolidate:true,idFactory:H.uid}));return;}
  if(d.monthPart){const dataset=S().datasets.find(x=>x.id===d.partDataset),part=M.parts(dataset).find(p=>p.id===d.monthPart);H.modal(`${H.modalHead('保存ファイルを削除する')}<form id="month-part-delete-form" class="body" data-month-scope="${esc(H.scope())}" data-dataset="${esc(dataset.id)}" data-part="${esc(part.id)}"><strong>${esc(part.name)}</strong><p class="help mt">このファイルに含まれる求人だけを、この月の集計から削除します。他の分割ファイルと過去月は残します。</p><button class="primary mt" type="submit">この保存ファイルを削除する</button></form>`);return;}
  if(d.monthDelete){H.modal(`${H.modalHead(M.monthLabel(d.monthDelete)+'の削除設定')}<form id="month-delete-form" class="body" data-month-scope="${esc(H.scope())}" data-month="${d.monthDelete}"><p>削除するデータを選んでください。</p><div class="month-delete-options mt"><label><input type="checkbox" name="ads" checked>この月の広告実績</label><label><input type="checkbox" name="applicants" checked>この月の応募者データ</label><label><input type="checkbox" name="budgets" checked>この月の予算</label><label><input type="checkbox" name="slot">空になった年月の枠も削除</label></div><p class="help mt">他の月は残します。再登録には元のCSV、または保存済みの設定バックアップが必要です。</p><button class="primary mt" type="submit">選んだデータを削除する</button></form>`);}
 }catch(error){H.toast(error.message);}});
 document.addEventListener('change',event=>{try{if(event.target.dataset.monthYear){S().monthViewYear=event.target.value;H.save();H.render();}else if(event.target.dataset.monthApplicantMode)applicantReview(event.target.value);else if(event.target.dataset.monthApplicantTarget){applicantReview(applicantMode,event.target.value);document.querySelector('[data-month-applicant-target]')?.focus({preventScroll:true});}}catch(error){H.toast(error.message);}});
 document.addEventListener('submit',event=>{
  const form=event.target;if(!['month-slot-form','monthly-applicants-form','month-delete-form','month-part-delete-form'].includes(form.id))return;event.preventDefault();try{
   if(form.id!=='month-slot-form'&&form.dataset.monthScope!==H.scope())throw Error('保存先の会社・支店・アカウントが変わりました。開き直してください。');
   const f=new FormData(form);
   if(form.id==='month-slot-form'){const month=String(f.get('month'));if(!M.validMonth(month))throw Error('年月を確認してください。');S().monthSlots=[...new Set([...(S().monthSlots||[]),month])];S().monthViewYear=month.slice(0,4);}
   else if(form.id==='monthly-applicants-form'){const plan=planApplicants(String(f.get('mode')),String(f.get('targetMonth')||''));M.applyApplicants(S(),plan);candidate=null;H.closeModal();}
   else if(form.id==='month-delete-form'){M.removeMonth(S(),form.dataset.month,{ads:f.has('ads'),applicants:f.has('applicants'),budgets:f.has('budgets')});if(f.has('slot'))S().monthSlots=S().monthSlots.filter(m=>m!==form.dataset.month);H.closeModal();}
   else {M.removePart(S(),form.dataset.dataset,form.dataset.part,{idFactory:H.uid});H.closeModal();}
   H.save();H.render();H.toast('年月ごとのデータを保存しました。');
  }catch(error){H.toast(error.message);}
 });
}
