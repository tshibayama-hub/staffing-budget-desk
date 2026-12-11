import * as T from './table-ui.js?v=8708d85663246715';
import * as C from './core.js?v=8708d85663246715';
import * as P from './pivot.js?v=8708d85663246715';
import * as R from './reports.js?v=8708d85663246715';
import * as K from './cases.js?v=8708d85663246715';
import {selectableCampaign} from './campaign-routing.js?v=8708d85663246715';
import {coverageNotes,isFullMonth,monthCoverage,monthPeriod,previousMonth} from './report-periods.js?v=8708d85663246715';
import {monthOf} from './months.js?v=8708d85663246715';
import {listingSummary} from './listing-status.js?v=8708d85663246715';

let H,context='',draft=null,model=null,signature='',expanded={},pageIndex=0,detailState=null,detailsOpen=true,settingsOpen;
let showUnapplied=false,unappliedModel=null;
let summaries=new WeakMap();
const S=()=>H.state(),D=()=>H.datasets();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numbers=new Intl.NumberFormat('ja-JP');
const n=v=>v===null||v===undefined?'—':numbers.format(v);
const presets=[['company','企業名のみ',['company']],['companyJobs','企業名→求人',['company','title']],['caseJobs','案件コード→求人',['caseCode','title']],['area','都道府県→市区町村→求人',['pref','city','title']]];
const clone=v=>structuredClone(v);
export function configure(hooks){H=hooks;context='';draft=null;detailState=null;detailsOpen=true;settingsOpen=undefined;showUnapplied=false;invalidate();}
export function invalidate(){signature='';model=null;unappliedModel=null;summaries=new WeakMap();}
function sources(){
 return H.reportPeriods?.()||{current:D().find(d=>d.id===S().current),previous:D().find(d=>d.id===S().previous)};
}
function pivotModel(source,previousSource,rule,shared,summarize){
 const names=shared===null?null:new Set(shared);
 const limit=dataset=>dataset&&names!==null?{...dataset,rows:dataset.rows.filter(row=>names.has(row.campaign))}:dataset;
 const result=P.buildPivot(limit(source),limit(previousSource),rule,{summarize});
 const byCampaign=rows=>new Map(rule.byCampaign?R.groupByCampaign(rows).map(({campaign,rows})=>[campaign,rows]):[]);
 return {...result,source,previousSource,shared,campaignRows:byCampaign(result.rows),oldCampaignRows:byCampaign(result.oldRows)};
}
function sync(){
 const scope=H.scope(),shared=H.sharedCampaignNames?.()??null,rule=P.settings(S()),next=JSON.stringify([scope,rule,shared,S().combineReposts!==false]);
 const {current:source,previous:previousSource}=sources();
 if(scope!==context){context=scope;draft=null;detailState=null;settingsOpen=false;showUnapplied=false;}
 if(next!==signature||model?.source!==source||model?.previousSource!==previousSource){
  signature=next;
  summaries=new WeakMap();model=pivotModel(source,previousSource,rule,shared,cachedSummary);expanded={};detailsOpen=true;pageIndex=0;
 }
 return model;
}
function cachedSummary(rows,datasetId,dataset){if(!summaries.has(rows))summaries.set(rows,H.summarizeRows(rows,{datasetId,dataset,includeJobCount:true}));return summaries.get(rows).values;}
function viewModel(){
 const regular=sync();
 if(!showUnapplied)return regular;
 if(unappliedModel?.regular===regular)return unappliedModel.result;
 const review=H.unappliedReview(regular.source),rule={...regular.rule,byCampaign:true,showDiff:false};
 const result=pivotModel(review.period,null,rule,regular.shared,(rows,id)=>cachedSummary(rows,id,review.period));
 result.review=review;
 unappliedModel={regular,result};
 return result;
}
function sum(rows,old=false,m=model){
 const dataset=old?m.previousSource:m.source;
 return cachedSummary(rows,dataset?.id,dataset);
}
const columnsFor=m=>m.review?R.unappliedColumns:R.metricColumns;
const options=(selected,exclude=[])=>P.dimensions.filter(([key])=>!exclude.includes(key)).map(([key,label])=>`<option value="${key}" ${selected===key?'selected':''}>${label}</option>`).join('');
function controls(m){
 const rule=draft||m.rule,names=[...new Set([...(m.source?.rows||[]),...(m.previousSource?.rows||[])].map(r=>r.campaign))].filter(name=>selectableCampaign(name)&&(m.shared===null||m.shared.includes(name))).sort((a,b)=>a.localeCompare(b,'ja'));
 return `<details class="card mb pivot-controls" data-pivot-settings="1" ${settingsOpen?'open':''}><summary><strong>集計項目：${esc(rule.axes.map(P.dimensionLabel).join(' → '))}</strong><span>項目・コード・対象を変更</span></summary><div class="pivot-config-body"><div class="between wrap"><div><span class="section-label">GROUP BY</span><h2>集計する項目と順番</h2><p class="help">左から大きな枠→内訳の順です。数値の項目は固定です。</p></div><span class="chip">会社・アカウントごとに保存</span></div><div class="pivot-presets mt">${presets.map(([key,label])=>`<button type="button" class="small" data-pivot-preset="${key}">${label}</button>`).join('')}</div><form id="pivot-form" data-scope="${esc(context)}"><div class="pivot-axes mt" aria-label="集計する項目の順番">${rule.axes.map((key,i)=>`<div class="pivot-axis"><span class="pivot-axis-number">${i+1}</span><strong>${P.dimensionLabel(key)}</strong><div class="flex gap8"><button type="button" class="ghost small" data-pivot-move="${i}" data-step="-1" aria-label="${P.dimensionLabel(key)}を前へ" ${i===0?'disabled':''}>←</button><button type="button" class="ghost small" data-pivot-move="${i}" data-step="1" aria-label="${P.dimensionLabel(key)}を後ろへ" ${i===rule.axes.length-1?'disabled':''}>→</button><button type="button" class="ghost small" data-pivot-remove="${i}" aria-label="${P.dimensionLabel(key)}を外す" ${rule.axes.length===1?'disabled':''}>×</button></div></div>`).join('<span class="pivot-arrow" aria-hidden="true">→</span>')}</div>${rule.axes.length<P.dimensions.length?`<div class="flex wrap mt"><label class="stack">内訳を追加<select name="addField" aria-label="追加する集計項目">${options('',rule.axes)}</select></label><button type="button" class="small" data-pivot-add="1">＋項目を追加</button></div>`:''}<div class="pivot-options mt"><label><input name="byCampaign" type="checkbox" ${rule.byCampaign?'checked':''}>キャンペーンごとに分ける</label>${m.previousSource?`<label><input name="showDiff" type="checkbox" ${rule.showDiff?'checked':''}>比較期間との差を表示</label>`:''}</div><details class="pivot-advanced mt" ${rule.axes.includes('caseCode')?'open':''}><summary>案件コードの読み取り方</summary><p class="help mt">求人名から独立したコードを読み取ります。複数の候補は未判別とし、条件に含まれる年数・金額を自動で案件と決めません。</p><div class="pivot-field-grid mt"><label class="stack">コードの形式<select name="codeType"><option value="prefix" ${!rule.code.digitsOnly?'selected':''}>指定した先頭の英数字＋数字</option><option value="digits" ${rule.code.digitsOnly?'selected':''}>数字だけ</option></select></label><label class="stack">先頭の英数字（複数可）<input name="prefix" value="${esc(rule.code.prefix)}" maxlength="300" placeholder="例　c, t"></label><label class="stack">数字部分の桁数（任意）<input name="digits" type="number" min="1" max="20" step="1" value="${esc(rule.code.digits)}" placeholder="指定なし"></label></div><p class="help mt">英字の大文字・小文字、全角・半角はそろえて集計します。先頭の０は残します。先頭を複数使う場合は c, t のように区切ります。コードなし・未判別の行も合計に含みます。手動の案件グループはこの項目には使いません。</p></details><details class="pivot-advanced mt"><summary>この画面でさらに絞るキャンペーン（${rule.campaigns===null?'すべて':n(rule.campaigns.length)+'件を指定'}）</summary><label class="mt"><input name="allCampaigns" type="checkbox" ${rule.campaigns===null?'checked':''}>共通対象のすべて</label><p class="help mt">キャンペーン別で選んだ対象の中から、さらに絞る場合だけ指定してください。</p><div class="pivot-campaigns mt">${names.map(name=>`<label><input name="campaign" type="checkbox" value="${esc(name)}" ${rule.campaigns===null||rule.campaigns.includes(name)?'checked':''}>${esc(name)}</label>`).join('')}</div></details><details class="pivot-advanced mt" ${rule.filter.query?'open':''}><summary>絞り込みと並べ替え${rule.filter.query?'（条件あり）':''}</summary><div class="pivot-field-grid mt"><label class="stack">絞り込む項目<select name="filterField">${options(rule.filter.field)}</select></label><label class="stack">一致する方法<select name="filterMatch"><option value="contains" ${rule.filter.match==='contains'?'selected':''}>文字を含む</option><option value="exact" ${rule.filter.match==='exact'?'selected':''}>完全一致</option></select></label><label class="stack">値（空欄で解除）<input name="filterQuery" value="${esc(rule.filter.query)}" maxlength="500" placeholder="企業名やIDなど"></label><label class="stack">並べ替える項目<select name="sort">${T.columns.map(([key,label])=>`<option value="${key}" ${rule.sort===key?'selected':''}>${label}</option>`).join('')}</select></label><label class="stack">順序<select name="direction"><option value="-1" ${rule.direction===-1?'selected':''}>降順（大きい順）</option><option value="1" ${rule.direction===1?'selected':''}>昇順（小さい順）</option></select></label></div></details><div class="flex wrap mt"><button class="primary" type="submit">この条件で集計・保存</button><button type="button" class="small ghost" data-pivot-reset="1">保存した条件に戻す</button>${draft?'<span class="help">項目の変更は適用前です</span>':''}</div></form></div></details>`;
}
function metricCells(values,previous,m){const {rule}=m;return columnsFor(m).map(([key,,kind])=>`<td class="num ${['applications','allPeople'].includes(key)&&values[key]>0?'applications-cell':''}">${H.metricValue(values,key,kind)}${previous&&rule.showDiff&&!key.startsWith('age')?H.delta(values[key]??null,previous[key]??null,kind==='percent'?'pct':kind==='yen'?'yen':'num',['cpa','allPeopleCpa','qualifiedCPA','cpc','cpas','cpi'].includes(key)):''}</td>`).join('');}
function previousPivots(m){
 if(m.history)return m.history;
 m.history=[];
 let month=monthOf(m.source);
 for(let i=0;month&&i<2;i++){
  month=previousMonth(month);
  if(!month)break;
  const prior=H.monthPeriod?H.monthPeriod(month):monthPeriod(D(),month,S().links);
  if(!isFullMonth(prior))break;
  m.history.push(pivotModel(prior,null,m.rule,m.shared,cachedSummary));
 }
 return m.history;
}
function noApplications(node,m,values){
 if(m.review)return R.unappliedTrend(node.rows);
 if(R.applicationObservation(values)!=='zero')return null;
 const history=[new Map([[node.id,'zero']])];
 for(const past of previousPivots(m)){
  const original=past.nodes.get(node.id);
  const status=original?R.applicationObservation(cachedSummary(original.rows,past.source.id)):null;
  if(status!=='zero')break;
  history.push(new Map([[node.id,status]]));
 }
 return R.latestApplicationStatus([node.id],history);
}
function campaignHeading(m,name){
 const rows=m.campaignRows.get(name)||[],values=sum(rows,false,m),old=m.previousSource?sum(m.oldCampaignRows.get(name)||[],true,m):null;
 return `<tr class="pivot-campaign-heading"><th scope="row">${esc(name)}<span class="job-meta">キャンペーン合計／${n(values.jobCount)}求人</span></th>${metricCells(values,old,m)}<td></td></tr>`;
}
const nodeUrls=(node,rule)=>!node.children.length&&rule.axes.includes('title')?R.postingUrls(node.rows):[];
function groupRow(node,m,repeated=false){
 const open=expanded[node.id]??detailsOpen,values=sum(node.rows,false,m),old=m.previousSource?sum(node.previousRows,true,m):null,isJob=node.field==='title'&&!node.children.length;
 const trend=noApplications(node,m,values),urls=nodeUrls(node,m.rule),listing=node.children.length?'':listingSummary(node.rows,S());
 const url=urls.length>1?`<button class="small ghost" data-pivot-detail="${esc(node.id)}">求人URL ${n(urls.length)}件</button>`:T.postingLink(urls[0]);
 const displayedCode=m.rule.axes.slice(0,node.depth).includes('caseCode')?K.codeInfo(node.label,m.rule.code.prefix,m.rule.code).value:'',label=isJob?K.titleWithoutCode(node.label,m.rule.code,displayedCode):node.label;
 const title=isJob?`<button class="job-title" ${node.rows.length===1?`data-detail="${esc(C.resolveKey(node.rows[0].key,S().links))}"`:`data-pivot-detail="${esc(node.id)}"`}>${esc(label)}</button>${trend?'':T.applicationStatus(values)}`:`<span class="pivot-group-name"><span class="tiny muted">${P.dimensionLabel(node.field)}</span><strong>${esc(node.label)}</strong></span><button class="pivot-inline-count" data-pivot-detail="${esc(node.id)}" title="元の原稿を確認">${n(values.jobCount)}求人</button>`;
 return `<tr class="${isJob?'pivot-leaf':'pivot-parent'} ${trend?'paid-quiet '+trend:R.applicationAppearance(values).className} ${repeated?'pivot-repeated':''}" data-pivot-row="${esc(node.id)}" ${repeated?'data-pivot-context="1"':''}><td class="pivot-label"><div class="pivot-node" style="--pivot-depth:${Math.min(node.depth,4)}">${node.children.length?`<button class="case-toggle" data-pivot-toggle="${esc(node.id)}" aria-expanded="${open}" aria-label="${esc(node.label)}の内訳を${open?'閉じる':'開く'}">${open?'▾':'▸'}</button>`:'<span class="pivot-leaf-mark" aria-hidden="true"></span>'}${title}${listing?`<span class="chip listing-status">${esc(listing)}</span>`:''}${repeated?'<span class="tiny muted">合計を再掲</span>':''}</div></td>${metricCells(values,old,m)}<td class="posting-column">${url}</td></tr>`;
}
function labelFilter(m){
 H.modal(`${H.modalHead('集計項目・求人の絞り込み')}<form id="pivot-label-filter" class="body" data-scope="${esc(H.scope())}"><label class="stack">項目<select name="field">${options(m.rule.filter.field)}</select></label><label class="stack mt">一致する方法<select name="match"><option value="contains" ${m.rule.filter.match==='contains'?'selected':''}>文字を含む</option><option value="exact" ${m.rule.filter.match==='exact'?'selected':''}>完全一致</option></select></label><label class="stack mt">値<input name="query" value="${esc(m.rule.filter.query)}" maxlength="500" placeholder="求人名・企業名・IDなど"></label><div class="flex wrap mt"><button class="primary">この条件で絞り込む</button><button type="button" data-report-kind="pivot" data-report-remove="label">条件を解除</button></div></form>`);
}
export function page(){
 const m=viewModel(),nodes=P.visibleNodes(m,expanded,detailsOpen),page=P.pageNodes(m,nodes,pageIndex);pageIndex=page.index;
 const columns=columnsFor(m),total=sum(m.rows,false,m),old=m.previousSource?sum(m.oldRows,true,m):null,tableSettings={...m.rule,filters:{...m.rule.filters,...(m.rule.filter.query?{label:{query:m.rule.filter.query}}:{})}};
 let campaign='';const body=page.rows.map(node=>{const heading=m.rule.byCampaign&&campaign!==node.campaign&&node.campaign!=='-'?campaignHeading(m,node.campaign):'';campaign=node.campaign;return heading+groupRow(node,m,page.contextIds.has(node.id));}).join('');
 const mode=H.unappliedReview?`<div class="segmented mb" role="group" aria-label="集計の表示"><button class="small" data-pivot-history="normal" aria-pressed="${!m.review}">期間の実績</button><button class="small" data-pivot-history="unapplied" aria-pressed="${!!m.review}">${R.unappliedTitle}・累計</button></div>`:'';
 const summary=m.review?`<div class="note neutral mb"><strong>${R.unappliedTitle}・累計</strong><p class="help mt">${m.review.basis?`判定の基準　${esc(monthCoverage(m.review.basis))} ／ 累計の期間　${esc(m.source.start+'〜'+m.source.end)}`:'選んだ月の広告実績CSVを登録すると集計できます。'}</p><p class="help mt">${R.unappliedCostNote} ${R.noApplicationNote}</p></div>`:'';
 return `${controls(model)}${mode}${summary}${m.issues.length?`<div class="note neutral mb"><strong>ID・案件コードを判別できない原稿：${n(m.issues.length)}本</strong><p class="help mt">未判別のグループにも実績を１回ずつ含めています。</p></div>`:''}${m.employmentMissing?`<div class="note neutral mb">雇用形態が未記録の原稿：${n(m.employmentMissing)}本。元CSVを同じ月へ入れ替えると反映できます。</div>`:''}<div class="kpis pivot-kpis"><div class="card kpi"><div class="label">集計対象</div><div class="value">${n(total.jobCount)}<span class="unit">求人</span></div></div><div class="card kpi"><div class="label">${m.review?'応募なし期間の費用':'Indeed応募数'}</div><div class="value">${m.review?H.metricValue(total,'quietSpend','yen'):`${n(total.applications)}<span class="unit">件</span>`}</div></div><div class="card kpi"><div class="label">${m.review?'累計Indeed費用':'全経路応募者数（重複除外）'}</div><div class="value">${m.review?H.metricValue(total,'spend','yen'):`${n(total.allPeople)}<span class="unit">人</span>`}</div></div></div><section class="card flush pivot-results"><div class="card-head between wrap"><div><h2>${esc(m.rule.axes.map(P.dimensionLabel).join(' → '))}</h2><p class="help">合計と求人内訳を一緒に表示します。列名で並べ替え、⌄で絞り込めます。</p></div><div class="flex wrap gap8"><button class="small" data-pivot-expand="1">内訳を表示</button><button class="small" data-pivot-collapse="1">合計だけ表示</button><button class="small" data-pivot-export="1" ${!m.rows.length?'disabled':''}>集計CSVを保存</button></div></div><div class="report-color-tools">${T.applicationLegend(true,true)}</div><div class="report-table-tools">${T.sortControls('pivot',m.rule)}<button class="small" data-report-kind="pivot" data-report-column="label">求人名・IDなどで絞る</button><button class="small ghost" data-pivot-clear-filters="1">絞り込みを解除</button></div>${T.chips('pivot',tableSettings.filters,[['label',P.dimensionLabel(m.rule.filter.field),'text'],...R.metricColumns])}<div class="table-wrap review-scroll" tabindex="0" aria-label="項目別の合計と求人別数値"><table class="extended-table pivot-table"><thead><tr>${T.header('pivot',['label','集計項目／求人','text'],tableSettings)}${columns.map(column=>column[0]==='quietSpend'?`<th scope="col" class="num">${column[1]}</th>`:T.header('pivot',column,tableSettings)).join('')}<th scope="col" class="posting-column">求人URL</th></tr></thead><tbody>${body||`<tr><td colspan="${columns.length+2}" class="empty">${m.review?'２か月以上応募がない求人は、選択条件内にありません。':'条件に一致する求人がありません。絞り込み条件を確認してください。'}</td></tr>`}</tbody><tfoot><tr><td>絞り込み後の全体<br><span class="job-meta">${n(total.jobCount)}求人を集計</span></td>${metricCells(total,old,m)}<td></td></tr></tfoot></table></div><div class="pagination"><span>${page.start}〜${page.end}／${n(page.total)}行${page.contextIds.size?'（親の合計を再掲）':''}</span><div class="flex gap8"><button class="small" data-pivot-page="-1" ${pageIndex===0?'disabled':''}>前へ</button><span>${pageIndex+1}／${page.pages}</span><button class="small" data-pivot-page="1" ${pageIndex+1>=page.pages?'disabled':''}>次へ</button></div></div></section><p class="help mt">数値の絞り込みは求人ごとに適用し、合計も対象の求人から再計算します。親の合計と内訳は重ねて加算しません。５０行ごとに表示し、ページが分かれても親の合計を再掲します。</p><details class="pivot-explanation mt"><summary>お仕事ID・求人IDと数値の計算方法</summary><p class="help mt">カテゴリーからお仕事ID・求人IDを分け、複数候補は未判別に残します。CSVは最下層の分類のみ出力し、親の合計は二重加算しません。比較値は比較期間自身の属性から同じ階層を集計します。</p>${H.metricNote()}</details>`;
}
function readForm(){const form=document.querySelector('#pivot-form');if(!form||form.dataset.scope!==H.scope())throw Error('会社・アカウントが変わりました。画面を開き直してください。');settingsOpen=form.closest('[data-pivot-settings]')?.open??settingsOpen;const f=new FormData(form),base=clone(draft||sync().rule);return {...base,byCampaign:f.has('byCampaign'),showDiff:model.previousSource?f.has('showDiff'):base.showDiff,campaigns:f.has('allCampaigns')?null:f.getAll('campaign').map(String),code:{prefix:K.prefixes(f.get('prefix')).join(', '),digitsOnly:f.get('codeType')==='digits',digits:String(f.get('digits')||'')},filter:{field:String(f.get('filterField')),match:String(f.get('filterMatch')),query:String(f.get('filterQuery')||'').trim()},sort:String(f.get('sort')),direction:Number(f.get('direction'))};}
function saveRule(rule){
 P.validateSettings(rule);
 const state=S(),old=P.settings(state).code;
 if(old.prefix!==rule.code.prefix||old.digitsOnly!==rule.code.digitsOnly||String(old.digits)!==String(rule.code.digits)){
  state.caseGrouping={...K.grouping(state.caseGrouping),...rule.code};state.caseCollapsed={};
 }
 state.pivotSettings=rule;draft=null;model=null;settingsOpen=false;H.save();T.renderKeepingScroll(H,'.pivot-results .review-scroll');H.toast('この会社・アカウントの集計条件を保存しました。');}
function showDetail(id,index=0){
 const m=viewModel(),node=m.nodes.get(id);if(!node)throw Error('集計内容が変わりました。もう一度開いてください。');detailState={id,index,scope:H.scope(),signature};const rows=node.rows.slice(index*25,(index+1)*25),max=Math.max(1,Math.ceil(node.rows.length/25));
 H.modal(`${H.modalHead('集計した原稿の確認')}<div class="body"><h3 class="break">${esc(node.path.map(p=>p.label).join(' → '))}</h3><p class="help mt">${esc(node.campaign)}／${n(node.rows.length)}原稿。元のIDやカテゴリーをそのまま確認できます。</p><div class="table-wrap mt"><table><thead><tr><th>求人</th><th>元のカテゴリー</th><th>お仕事ID</th><th>求人ID</th><th>雇用形態</th><th>求人URL</th></tr></thead><tbody>${rows.map(row=>`<tr><td><button class="job-title" data-detail="${esc(C.resolveKey(row.key,S().links))}">${esc(row.title)}</button></td><td class="break">${esc(row.category||'未記録')}</td><td>${esc(P.cell(row,'workId',m.rule.code).label)}</td><td>${esc(P.cell(row,'jobId',m.rule.code).label)}</td><td>${esc(row.employment||'未記録')}</td><td>${T.postingLink(R.postingUrls([row])[0])}</td></tr>`).join('')}</tbody></table></div><div class="pagination"><span>${index*25+1}〜${Math.min((index+1)*25,node.rows.length)}／${n(node.rows.length)}原稿</span><div class="flex gap8"><button class="small" data-pivot-detail-page="-1" ${index===0?'disabled':''}>前の原稿</button><span>${index+1}／${max}</span><button class="small" data-pivot-detail-page="1" ${index+1>=max?'disabled':''}>次の原稿</button></div></div></div>`);
}
export function exportRows(){
 const m=viewModel(),columns=columnsFor(m),compare=!!m.previousSource&&m.rule.showDiff,header=[...(m.rule.byCampaign?['キャンペーン']:[]),...m.rule.axes.map(P.dimensionLabel),'求人数',...columns.map(([,label])=>label),'求人URL',...(compare?R.metricColumns.map(([,label])=>'比較期間：'+label):[])];
 return [header,...m.leafNodes.map(node=>{const values=sum(node.rows,false,m),old=compare?sum(node.previousRows,true,m):null;return [...(m.rule.byCampaign?[node.campaign]:[]),...node.path.map(p=>p.field==='title'?K.titleWithoutCode(p.label,m.rule.code,node.path.find(part=>part.field==='caseCode')?.label):p.label),values.jobCount,...columns.map(([key])=>values[key]??''),nodeUrls(node,m.rule).join('\n'),...(compare?R.metricColumns.map(([key])=>old[key]??''):[])];})];
}
export function reportSnapshot({includeTable=false,detached=false,review=null}={}){
 const {current,previous}=review?{current:review.period,previous:null}:sources(),memo=new WeakMap();
 const summarize=detached?(rows,datasetId)=>{
  if(!memo.has(rows))memo.set(rows,H.summarizeRows(rows,{datasetId,dataset:review?.period,includeJobCount:true}).values);
  return memo.get(rows);
 }:cachedSummary;
 const saved=P.settings(S()),reportRule=review?{...saved,byCampaign:true,showDiff:false}:saved;
 const m=detached?pivotModel(current,previous,reportRule,H.sharedCampaignNames?.()??null,summarize):sync(),rule=m.rule;
 const reportLine=node=>{
  const path=[];for(let part=node;part;part=m.nodes.get(part.parentId))path.unshift({id:part.id,field:part.field,label:part.label,status:part.status});
  const values=summarize(node.rows,m.source?.id);
  return {kind:node.children.length||node.field!=='title'?'group':'job',campaign:node.campaign,label:node.label,field:node.field,path,depth:node.depth,urls:nodeUrls(node,rule),latestApplication:review?R.unappliedTrend(node.rows):!detached?noApplications(node,m,values):null,listingStatus:node.children.length?'':listingSummary(node.rows,S()),values,previous:summarize(node.previousRows,m.previousSource?.id),...K.reportCaseInfo(node.rows,{rule:rule.code,links:S().links,useManual:false,mergeByCode:rule.axes.includes('caseCode'),campaignLabel:node.campaign})};
 };
 return {mode:'pivot',screen:'項目を選んで集計',label:rule.axes.map(P.dimensionLabel).join(' → '),byCampaign:rule.byCampaign,campaigns:rule.campaigns===null?m.shared:rule.campaigns.filter(name=>m.shared===null||m.shared.includes(name)),axes:[...rule.axes],codeRule:{...rule.code},rows:m.rows,jobCount:summarize(m.rows,m.source?.id).jobCount,oldRows:m.oldRows,
  lines:P.visibleNodes(m,detached?{}:expanded,detached||detailsOpen).map(reportLine),
  ...(includeTable?{tableLines:P.visibleNodes(m,{},true).filter(node=>!node.children.length).map(reportLine)}:{}),compare:!!rule.showDiff&&!!m.previousSource,
  conditions:['並び順：'+(rule.sort==='label'?'集計項目':R.metricColumns.find(([key])=>key===rule.sort)?.[1]||rule.sort)+'／'+(rule.direction<0?'降順':'昇順'),rule.byCampaign?'キャンペーンごとに分ける':'選択キャンペーンを合算',rule.filter.query?P.dimensionLabel(rule.filter.field)+'：'+rule.filter.query+'／'+(rule.filter.match==='exact'?'完全一致':'文字を含む'):'',rule.campaigns!==null?'この画面のキャンペーン：'+(rule.campaigns.join('／')||'対象なし'):'',rule.axes.includes('caseCode')?'案件コード：'+K.codeRuleLabel(rule.code)+(rule.code.digits?'／数字'+rule.code.digits+'桁':''):'',...T.describeFilters(rule.filters)].filter(Boolean)};
}
export function unappliedReport(period){
 const review=H.unappliedReview(period);
 return {...review,snapshot:reportSnapshot({detached:true,review})};
}
export function installEvents(){
 document.addEventListener('toggle',event=>{if(event.target.dataset?.pivotSettings&&event.target.isConnected)settingsOpen=event.target.open;},true);
 document.addEventListener('change',event=>{const el=event.target;if(el.dataset.reportKind!=='pivot'||!el.dataset.reportSetting)return;try{const rule=clone(sync().rule);rule[el.dataset.reportSetting]=el.dataset.reportSetting==='direction'?Number(el.value):el.value;saveRule(rule);}catch(error){H.toast(error.message);}});
 document.addEventListener('submit',event=>{
  const form=event.target;if(form.id!=='pivot-label-filter'&&!(form.id==='report-filter-form'&&form.dataset.kind==='pivot'))return;event.preventDefault();
  try{if(form.dataset.scope!==H.scope())throw Error('会社・アカウントが変わりました。開き直してください。');const rule=clone(sync().rule);
   if(form.id==='pivot-label-filter'){const f=new FormData(form);rule.filter={field:String(f.get('field')),query:String(f.get('query')||'').trim(),match:String(f.get('match'))};}
   else {const key=form.dataset.key,column=R.metricColumns.find(c=>c[0]===key),filter=T.readFilter(form,column);rule.filters??={};if(filter)rule.filters[key]=filter;else delete rule.filters[key];}
   H.closeModal();saveRule(rule);
  }catch(error){H.toast(error.message);}
 });
 document.addEventListener('submit',event=>{if(event.target.id!=='pivot-form')return;event.preventDefault();try{saveRule(readForm());}catch(error){H.toast(error.message);}});
 document.addEventListener('click',event=>{const el=event.target.closest('button');if(!el)return;const d=el.dataset;try{
  if(d.reportKind==='pivot'&&d.reportSort){const rule=clone(sync().rule);rule.direction=d.direction?Number(d.direction):rule.sort===d.reportSort?-rule.direction:d.reportSort==='label'?1:-1;rule.sort=d.reportSort;H.closeModal();saveRule(rule);}
  else if(d.reportKind==='pivot'&&d.reportColumn){const m=sync();if(d.reportColumn==='label')labelFilter(m);else {const column=R.metricColumns.find(c=>c[0]===d.reportColumn);if(column)H.modal(T.filterDialog('pivot',column,m.rule.filters?.[column[0]]||{},H.scope(),H.modalHead,'条件は求人ごとに適用し、合計も対象の求人から再計算します。'));}}
  else if(d.reportKind==='pivot'&&d.reportRemove){const rule=clone(sync().rule);if(d.reportRemove==='label')rule.filter.query='';else delete rule.filters?.[d.reportRemove];H.closeModal();saveRule(rule);}
  else if(d.pivotClearFilters){const rule=clone(sync().rule);rule.filters={};rule.filter.query='';saveRule(rule);}
  else if(d.pivotPreset){draft=readForm();draft.axes=clone(presets.find(p=>p[0]===d.pivotPreset)[2]);T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotAdd){draft=readForm();const key=document.querySelector('#pivot-form [name="addField"]').value;if(!draft.axes.includes(key))draft.axes.push(key);T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotRemove!==undefined){draft=readForm();if(draft.axes.length>1)draft.axes.splice(Number(d.pivotRemove),1);T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotMove!==undefined){draft=readForm();const i=Number(d.pivotMove),to=i+Number(d.step);if(to>=0&&to<draft.axes.length)[draft.axes[i],draft.axes[to]]=[draft.axes[to],draft.axes[i]];T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotReset){settingsOpen=true;draft=null;T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotHistory){
   showUnapplied=d.pivotHistory==='unapplied';expanded={};detailsOpen=true;pageIndex=0;H.render();
   document.querySelector('[data-pivot-history][aria-pressed="true"]')?.focus({preventScroll:true});
  }
  else if(d.pivotToggle){sync();expanded[d.pivotToggle]=!(expanded[d.pivotToggle]??detailsOpen);T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotCollapse){expanded={};detailsOpen=false;pageIndex=0;T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotExpand){expanded={};detailsOpen=true;pageIndex=0;T.renderKeepingScroll(H,'.pivot-results .review-scroll');}
  else if(d.pivotPage){pageIndex=Math.max(0,pageIndex+Number(d.pivotPage));T.renderKeepingScroll(H,'.pivot-results .review-scroll',{resetTop:true});}
  else if(d.pivotDetail){showDetail(d.pivotDetail);}
  else if(d.pivotDetailPage){if(!detailState||detailState.scope!==H.scope()||detailState.signature!==signature)throw Error('集計内容が変わりました。原稿の一覧を開き直してください。');showDetail(detailState.id,Math.max(0,detailState.index+Number(d.pivotDetailPage)));}
  else if(d.pivotExport){const m=viewModel();H.download((m.review?R.unappliedTitle:'項目別の集計')+'.csv',C.csvExport([['会社・アカウント',H.place()],['集計期間',m.source?m.source.start+'〜'+m.source.end:'未選択'],...coverageNotes(m.source).map(note=>['集計状況',note]),['比較期間',m.previousSource?m.previousSource.start+'〜'+m.previousSource.end:'比較なし'],['共通キャンペーン対象',m.shared===null?'全キャンペーン':m.shared.length?m.shared.join('／'):'対象なし'],['集計方法','最下層の分類のみ出力。親の合計は含めず、原稿は１回ずつ計上。率は小数（１＝１００％）。'],['全経路指標','基準期間・求人へ照合した応募者記録数。率＝記録数÷Indeedクリック数。単価＝Indeed費用÷記録数。'],['絞り込み',JSON.stringify(m.rule)],[],...exportRows()]),'text/csv;charset=utf-8');}
 }catch(error){H.toast(error.message);}});
}
