import * as T from './table-ui.js?v=8708d85663246715';
import * as ReportExport from './report-export-ui.js?v=8708d85663246715';
import * as RP from './report-periods.js?v=8708d85663246715';
import {readBackup,createBackup} from './backup.js?v=8708d85663246715';
import * as PU from './pivot-ui.js?v=8708d85663246715';
import * as SU from './source-ui.js?v=8708d85663246715';
import * as BM from './budget-months.js?v=8708d85663246715';
import * as M from './months.js?v=8708d85663246715';
import * as MU from './month-ui.js?v=8708d85663246715';
import * as F from './features.js?v=8708d85663246715';
import * as C from './core.js?v=8708d85663246715';
import {routeCampaigns,unifyCampaignNames} from './campaign-routing.js?v=8708d85663246715';
import * as W from './workspaces.js?v=8708d85663246715';
import * as O from './sa-ui.js?v=8708d85663246715';
import {readRoot,writeRoot} from './storage.js?v=8708d85663246715';
const $=s=>document.querySelector(s),STORE='staffing-budget-desk-v1';
const fmt=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:0}),dec=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1});
const n=x=>x===null||x===undefined?'—':fmt.format(x),yen=x=>x===null||x===undefined?'—':'¥'+n(x),pct=x=>x===null||x===undefined?'—':(x*100).toFixed(2)+'％';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=s=>esc(s),uid=()=>crypto.randomUUID?.()||'local-'+Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),x=>x.toString(16).padStart(2,'0')).join(''),shortDate=s=>s.replaceAll('-','/');
let state=W.blankAnalysis(),root=null,importBusy=false,uploadTarget='',uploadMonth='',importMode='replace',excludeCountAnomalies=true,adImportPlan=null,adImportScope='';
let entityCache=null,rangeCache=null,datasetCache=null,jobEntityCache=null,monthCache=null,rangePickerOpen=false,reportComparing=false,exportPeriods=null;
let mobileNavOpen=false;
const openSetupPanels=new Set();
let showDiff=true,onlyCurrent=true,saveState='このブラウザーに保存済み',saveRevision=0;
let view='overview',query='',filter='all',statusFilter='all',page=0,sort='spend',sortDir=-1,pending=[],matchPage=0,matchCache=null,planResult=null;
const names={setup:'会社・支店の設定',sources:'月別データ・参照元',overview:'判断サマリー',operations:'目標・運用レビュー',campaigns:'キャンペーン別の実績',jobs:'求人の実績比較',pivot:'項目を選んで集計',analysis:'応募・設定範囲の分析',applicants:'応募者の照合',match:'継続案件の照合',plan:'キャンペーン・配分',feedback:'補足して更新',data:'保存・バックアップ'};
const icons={pivot:'▧',sources:'▱',operations:'◈',setup:'▱',analysis:'▧',campaigns:'▥',applicants:'◎',feedback:'✎',overview:'▦',jobs:'▤',match:'⇄',plan:'◫',data:'↥'};
const navigationGroups=[
 ['実績を見る',['overview','campaigns','jobs','analysis']],
 ['データを準備する',['setup','sources','data']],
 ['改善・予算配分',['operations','plan','match','feedback']]
];
const reportViews=new Set(['campaigns','jobs','pivot']);
const monthViews=new Set([...reportViews,'analysis','applicants']);
const titleForView=()=>names[view==='pivot'?'jobs':view];
const goalTypes={efficiency:'応募効率を改善したい',volume:'応募数を増やしたい',occupation:'特定の職種を集めたい',area:'特定のエリアを集めたい',other:'その他・個別の目的'};
function workspacePicker(){const company=W.selectedCompany(root);return `<div class="workspace-picker"><label class="stack">会社<select id="company-picker">${root.companies.map(c=>`<option value="${attr(c.id)}" ${c.id===root.activeCompany?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label class="stack">支店・アカウント<select id="branch-picker">${company.branches.map(b=>`<option value="${attr(b.id)}" ${b.id===root.activeBranch?'selected':''}>${esc(b.name)}</option>`).join('')}</select></label><button class="small branch-search-button" data-action="find-branch">支店・アカウントを検索</button><div class="flex gap8"><button class="small" data-action="add-company">＋会社</button><button class="small" data-action="add-branch">＋支店・アカウント</button></div></div>`;}
function sidebar(){
 const active=view==='pivot'?'jobs':view==='applicants'?'analysis':view;
 return `<aside class="sidebar">
  <div class="desk-brand-row">
   <div class="brand"><span class="brand-icon" aria-hidden="true"><i></i><i></i><i></i></span>予算配分デスク</div>
   <button class="desk-menu-toggle" type="button" data-action="toggle-desk-menu" aria-controls="desk-navigation" aria-expanded="${mobileNavOpen}">メニュー</button>
  </div>
  <div id="desk-navigation" class="desk-navigation" ${mobileNavOpen?'data-mobile-open':''}>
   ${workspacePicker()}
   <nav aria-label="主な画面">${navigationGroups.map(([label,keys])=>`<div class="desk-nav-group">
    <span class="desk-nav-label">${label}</span>
    ${keys.map(key=>`<button type="button" data-view="${key}" class="${active===key?'active':''}" ${active===key?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icons[key]}</span>${names[key]}</button>`).join('')}
   </div>`).join('')}</nav>
  </div>
 </aside>`;
}
function overviewLinks(){
 const links=[
  ['campaigns','キャンペーン別に見る','費用・応募数を見て、確認する対象を絞る'],
  ['jobs','求人別・項目別に見る','求人や案件ごとの実績を見比べる'],
  ['analysis','応募者を分析する','応募経路や年齢の内訳を見る']
 ];
 return `<nav class="desk-overview-links" aria-label="実績の見方">${links.map(([key,label,description])=>`<button type="button" data-view="${key}"><strong>${label}</strong><span>${description}</span></button>`).join('')}</nav>`;
}
function emptyGuide(){
 const excluded=state.datasets.length>0;
 return `<section class="desk-empty card">
  <h2>${excluded?'分析に使う月を選ぶ':'まず、広告実績CSVを追加'}</h2>
  <p>${excluded?'保存した月から今回見る実績を選べます。':'Indeedの広告実績を読み込むと、キャンペーン別・求人別の表が表示されます。'}</p>
  <div class="flex wrap gap8">${excluded?'<button class="primary" data-setup-section="analysis-periods">分析に使う月を選ぶ</button>':'<button class="primary" data-action="upload">広告実績CSVを追加</button><button data-action="restore">バックアップから読み込む</button>'}</div>
 </section>`;
}
function screenBody(records,m,b){if(!datasets().length&&!['setup','sources','data','operations'].includes(view)){planResult=null;return emptyGuide();}return view==='pivot'?PU.page():view==='sources'?SU.page():view==='operations'?O.page(records):view==='analysis'?F.analysisPage(records):view==='campaigns'?F.campaigns(records):view==='applicants'?F.applicantsPage(records):view==='feedback'?F.feedbackPage(records):view==='setup'?setupPage():view==='overview'?overview(records,m,b):view==='jobs'?jobs(records):view==='match'?matches(records):view==='plan'?planner(records):dataPage();}
function contextStrip(){const ctx=state.context,goal=ctx.goal||state.sa?.briefs?.branch?.outcome||'';const long=goal.length>120;return `<section class="context-strip mb"><div><div class="tiny muted">今回の分析／${esc(currentPlace())}</div><strong>${esc(ctx.name||'今回の分析')}</strong><p class="small-text">${esc(goal?goal.slice(0,120)+(long?'…':''):'目的は未設定です。「会社・支店の設定」で入力できます。')}</p><div class="tiny muted">分析対象${datasets().length}期間／保存済み${state.datasets.length}期間</div>${ctx.background||ctx.referral||long?`<details class="context-details"><summary>目的・背景・横展開の方針を確認</summary>${long?`<p>目的：${esc(goal)}</p>`:''}${ctx.background?`<p>背景：${esc(ctx.background)}</p>`:''}${ctx.referral?`<p>横展開：${esc(ctx.referral)}</p>`:''}</details>`:''}</div><button class="small" data-view="setup">目的・対象データを選ぶ</button></section>`;}
function setupSettings(){const c=W.selectedCompany(root),b=W.selectedBranch(root),ctx=state.context,selected=datasets();return `<div class="card mb"><div class="between wrap"><div><h2>${esc(c.name)}／${esc(b.name)}</h2><p class="help">この単位でデータ・照合・判断基準・予算・キャンペーン構成を保存します。</p></div><div class="flex wrap gap8"><button class="small" data-view="sources">月別データ・参照元を管理</button><button class="small" data-action="rename-company">会社名を変更</button><button class="small" data-action="rename-branch">支店名を変更</button></div></div><div class="note neutral mt">会社名・目的は後から変更できます。CSVを追加すると比較を始められます。支店がない会社は「支店指定なし」のまま使えます。全社分を扱う場合は、全社分のCSVを読み込む作業枠を作成してください。別支店のデータは自動では合算しません。</div></div><div class="grid2"><section class="card"><h2>今回の分析の目的・背景（メモ）</h2><form id="context-form" data-context-scope="${attr(W.scopeKey(root))}" class="mt"><label class="stack">今回の分析名<input name="analysisName" maxlength="100" required value="${attr(ctx.name)}" placeholder="例：来月の広告配分を見直す"></label><label class="stack mt">主な目的<select name="goalType">${Object.entries(goalTypes).map(([k,v])=>`<option value="${k}" ${ctx.goalType===k?'selected':''}>${v}</option>`).join('')}</select></label><label class="stack mt">具体的な要望・達成したいこと<textarea name="goal" rows="3" maxlength="1500" placeholder="例：福岡市の事務職で応募を増やしたい。採用優先の案件は２件。">${esc(ctx.goal)}</textarea></label><label class="stack mt">現状・背景・制約<textarea name="background" rows="3" maxlength="2000" placeholder="例：応募単価が目標より高い。終了案件が増えた。予算は据え置き。">${esc(ctx.background)}</textarea></label><label class="stack mt">横展開できる職種・案件<textarea name="referral" rows="2" maxlength="1500" placeholder="どんな応募者を、どの案件に紹介できるか">${esc(ctx.referral)}</textarea></label><label class="stack mt">配分案の作り方<select name="allocationMode"><option value="balanced" ${ctx.allocationMode==='balanced'?'selected':''}>応募効率とキャンペーン優先度を使う</option><option value="priority" ${ctx.allocationMode==='priority'?'selected':''}>キャンペーン優先度を中心に使う</option></select></label><p class="help mt">文章の目的から優先求人を推測しません。配分画面で目的別キャンペーンを作り、該当求人と優先度を設定してください。優先度中心の場合、効率係数は１になります。</p><button class="primary mt" type="submit">目的・背景を保存する</button></form></section><section class="card" id="analysis-periods"><h2>比較・集計に使う月</h2><p class="help mt">読み込み済みの実績から選びます。チェックを外しても元データは残り、期間比較・照合・配分の判断から外れます。</p><div class="between mt"><span class="chip">${selected.length}／${state.datasets.length}期間を選択</span><div class="flex gap8"><button class="small" data-action="select-all-data">すべて選ぶ</button><button class="small" data-action="select-no-data">すべて外す</button></div></div>${state.datasets.map(d=>`<label class="dataset-option"><input type="checkbox" data-analysis-dataset="${attr(d.id)}" ${selected.some(x=>x.id===d.id)?'checked':''}><span><strong class="break">${esc(d.name)}</strong><span class="job-meta" style="display:block">${periodLabel(d)}／${d.rows.length}求人／費用${yen(C.totals(d.rows).spend)}</span></span></label>`).join('')||'<div class="empty">この支店のデータはまだありません。<br>「CSVを追加」から読み込んでください。</div>'}<div class="flex wrap mt"><button class="small" data-action="manage-imports">CSVの設定へ</button><button class="primary small" data-view="overview">選んだ実績を見る →</button></div><div class="note neutral mt">基準月と比較月は、選んだ期間から指定できます。通常の判断は基準月のみです。目的と背景は配分画面でも表示されます。入力途中の内容もこの支店に保存します。</div></section></div>`;}
function workspaceList(){
 const rows=root.companies.flatMap(company=>company.branches.map(branch=>{
  const selected=company.id===root.activeCompany&&branch.id===root.activeBranch;
  return `<tr>
   <td>${esc(company.name)}</td><td>${esc(branch.name)}</td>
   <td>${esc(branch.data.context?.name||'今回の分析')}<div class="job-meta">${esc(branch.data.context?.goal||'目的未設定')}</div></td>
   <td class="num">${n(branch.data.datasets.length)}期間</td>
   <td><div class="flex wrap gap8">
    <button class="small" type="button" data-switch-company="${attr(company.id)}" data-switch-branch="${attr(branch.id)}" ${selected?'disabled':''}>${selected?'選択中':'開く'}</button>
    <button class="small workspace-delete" type="button" data-delete-branch="${attr(branch.id)}" data-branch-company="${attr(company.id)}" aria-label="${attr(company.name+'／'+branch.name+'を削除')}">削除</button>
   </div></td>
  </tr>`;
 })).join('');
 return `<section class="card flush" id="workspace-list">
  <div class="card-head between wrap">
   <h2>会社・支店の一覧</h2>
   <div class="flex wrap gap8"><button class="small" data-action="add-company">＋会社を追加</button><button class="small" data-action="add-branch">＋この会社に支店を追加</button></div>
  </div>
  <div class="table-wrap" tabindex="0" aria-label="会社・支店の一覧"><table style="min-width:650px">
   <thead><tr><th>会社</th><th>支店・アカウント</th><th>分析名・目的</th><th class="num">保存データ</th><th>操作</th></tr></thead>
   <tbody>${rows}</tbody>
  </table></div>
 </section>`;
}
function setupPanel(key,title,description,body){
 return `<details class="desk-setup-panel" data-setup-panel="${key}" ${openSetupPanels.has(key)?'open':''}>
  <summary><strong>${title}</strong><span>${description}</span></summary>
  <div class="desk-setup-panel-body">${body}</div>
 </details>`;
}
function setupPage(){
 return `${pendingImportPanel()}${F.setupImports()}<div class="desk-setup-panels">
  ${setupPanel('months','保存済みの月別データ','更新・参照元の確認',MU.panel())}
  ${setupPanel('budget','予算を設定する','月額予算・キャンペーン予算',F.budgetSetup())}
  ${setupPanel('workspaces','支店・アカウントの管理','追加・切り替え・削除',workspaceList())}
  ${setupPanel('advanced','会社・支店と分析の設定','名称・分析対象月・案件のまとめ方',setupSettings()+F.caseGroupingControls())}
 </div>`;
}
function revealSetupSection(id){
 const section=document.getElementById(id);
 if(!section)return;
 const panel=section.closest('[data-setup-panel]');
 if(panel){openSetupPanels.add(panel.dataset.setupPanel);panel.open=true;}
 section.scrollIntoView({block:'start'});
 const heading=section.querySelector('h2');
 if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
}
document.addEventListener('toggle',event=>{
 const panel=event.target,key=panel.dataset?.setupPanel;
 if(!key||!panel.isConnected)return;
 if(panel.open)openSetupPanels.add(key);else openSetupPanels.delete(key);
},true);
function resetTransient(){clearTimeout(inputTimer);openSetupPanels.clear();rangePickerOpen=false;reportComparing=false;query='';filter='all';statusFilter='all';onlyCurrent=true;page=0;matchPage=0;matchCache=null;planResult=null;pending=[];uploadTarget='';uploadMonth='';adImportPlan=null;}
function switchWorkspace(companyId,branchId){try{state=W.switchScope(root,companyId,branchId,{pending:pending.length+(adImportPlan||MU.hasPending()?1:0),busy:importBusy});resetTransient();if($('#modal').open)$('#modal').close();save();render();window.scrollTo(0,0);}catch(e){toast(e.message);render();}}
function editWorkspace(kind){if(hasPendingImports())return toast('CSVの取り込みを完了するか、取り消してから会社・支店を編集してください。');const company=W.selectedCompany(root),branch=W.selectedBranch(root);const title=({'company':'新しい会社を追加','branch':'支店・アカウントを追加','rename-company':'会社名を変更','rename-branch':'支店名を変更'})[kind];openModal(`${modalHead(title)}<form class="body" id="workspace-form" data-kind="${kind}"><p class="help mb">${kind==='branch'?esc(company.name)+'に、新しい作業枠を追加します。':kind==='company'?'新しい会社はデータ・目的・予算が空の状態から始まります。':'データを維持して名前を変更します。'}</p><label class="stack">${kind==='company'||kind==='rename-company'?'会社名':'支店・アカウント名'}<input name="workspaceName" maxlength="120" required value="${attr(kind==='rename-company'?company.name:kind==='rename-branch'?branch.name:'')}" placeholder="${kind==='company'?'会社名を入力':'例：福岡支店／Indeedアカウント①'}"></label>${kind==='company'?'<label class="stack mt">最初の支店・アカウント<input name="branchName" maxlength="120" value="支店指定なし"></label>':''}<button type="submit" class="primary mt">${kind.startsWith('rename')?'名前を保存する':'追加する'}</button></form>`);}
function toast(s){const x=$('#toast');x.textContent=s;x.classList.add('show');setTimeout(()=>x.classList.remove('show'),5000);}
function setSaveStatus(label){saveState=label;const el=document.querySelector('[data-save-status]');if(el){el.textContent=label;el.dataset.state=label==='未保存'?'error':'ok';}}
function save(){
 entityCache=null;PU.invalidate();BM.captureBudgetMonth(state);F.invalidate();matchCache=null;
 if(!root)return Promise.resolve(false);
 W.selectedBranch(root).data=state;
 const revision=++saveRevision;
 setSaveStatus('保存中…');
 return writeRoot(root).then(()=>{
  if(revision===saveRevision)setSaveStatus('このブラウザーに保存済み');
  return true;
 }).catch(()=>{
  if(revision===saveRevision)setSaveStatus('未保存');
  toast('ブラウザーに保存できません。設定バックアップを保存してください。');
  return false;
 });
}
function datasets(){
 if(datasetCache?.state!==state||datasetCache.datasets!==state.datasets||datasetCache.selection!==state.selectedDatasetIds){
  datasetCache={state,datasets:state.datasets,selection:state.selectedDatasetIds,value:routeCampaigns(unifyCampaignNames(W.analysisDatasets(state)))};
 }
 return datasetCache.value;
}
function currentPlace(){return W.selectedCompany(root).name+'／'+W.selectedBranch(root).name;}
function getDs(id){return datasets().find(d=>d.id===id);}
function periodLabel(d){return d?`${d.monthRange?d.name+'／':M.monthOf(d)?M.monthLabel(M.monthOf(d))+'／':''}${shortDate(d.start)}〜${shortDate(d.end)}`:'なし';}
function periodOptionLabel(d){return M.monthOf(d)?`${M.monthLabel(M.monthOf(d))}（${Number(d.start.slice(8))}日〜${Number(d.end.slice(8))}日）`:`${shortDate(d.start)}〜${shortDate(d.end)}`;}
function periodControl(id,label,selected,list,optional=false){return `<label class="period-control"><span>${label}</span><select id="${id}" aria-label="${label}" aria-describedby="${id}-period-range">${optional?'<option value="">比較なし</option>':''}${list.map(d=>`<option value="${attr(d.id)}" ${d.id===selected?.id?'selected':''}>${periodOptionLabel(d)}</option>`).join('')}</select><span class="period-range number" id="${id}-period-range">${selected?`${shortDate(selected.start)}〜${shortDate(selected.end)}（${C.dayCount(selected)}日間）`:'比較月を選ぶと、前月などの実績との差を表示します。'}</span></label>`;}
function pickDates(){M.selectPeriods(state,datasets());const d=getDs(state.current);BM.activateBudgetMonth(state,d?.end?.slice(0,7)||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit'}).format(new Date()));}
function evalIds(){return exportPeriods?[exportPeriods.current?.id].filter(Boolean):M.evaluationIds(state,datasets());}
function monthlyPeriod(month){
 const available=datasets();
 if(monthCache?.available!==available||monthCache.links!==state.links)monthCache={available,links:state.links,periods:new Map()};
 if(!monthCache.periods.has(month))monthCache.periods.set(month,RP.monthPeriod(available,month,state.links));
 return monthCache.periods.get(month);
}
function reportMonths(){return [...new Set(datasets().map(M.monthOf).filter(Boolean))].sort().reverse();}
function selectReportMonth(month){
 const dataset=datasets().filter(item=>M.monthOf(item)===month).sort((a,b)=>a.end.localeCompare(b.end)).at(-1);
 if(!dataset)return;
 state.current=dataset.id;state.followLatest=false;
 delete state.reportRange;
 page=0;rangePickerOpen=false;reportComparing=false;
 save();render();$('#report-month')?.focus({preventScroll:true});
}
function reportPeriods(){
 if(exportPeriods)return exportPeriods;
 const range=monthViews.has(view)&&state.reportRange;
 if(!range){
  const current=getDs(state.current);
  if(monthViews.has(view)&&(!reportViews.has(view)||!reportComparing)){
   const month=M.monthOf(current);
   return {current:month?monthlyPeriod(month):current,previous:null};
  }
  return {current,previous:getDs(state.previous)};
 }
 const available=datasets();
 if(rangeCache?.state!==state||rangeCache.available!==available||rangeCache.range!==range||rangeCache.links!==state.links){
  rangeCache={state,available,range,links:state.links,periods:{current:RP.buildMonthReport(available,range,state.links),previous:null}};
 }
 return rangeCache.periods;
}
function reportEntities(){
 const {current,previous}=reportPeriods(),available=datasets();
 const ids=new Set([...(current?.monthRange?[]:evalIds()),current?.id,previous?.id].filter(Boolean)),key=[...ids].join('|');
 if(jobEntityCache?.state!==state||jobEntityCache.available!==available||jobEntityCache.key!==key||jobEntityCache.links!==state.links){
  const selected=available.filter(dataset=>ids.has(dataset.id));
  for(const item of [current,previous])if(item&&!selected.some(dataset=>dataset.id===item.id))selected.push(item);
  jobEntityCache={state,available,key,links:state.links,records:C.entities(selected,state.links)};
 }
 return jobEntityCache.records;
}
function es(){if(!entityCache||entityCache.state!==state)entityCache={state,records:C.entities(datasets(),state.links)};return entityCache.records;}
function ensureGroups(records){
 const known=new Set(state.groups.map(group=>group.id));
 for(const {latest} of records){const id=C.groupId(latest);if(known.has(id))continue;known.add(id);state.groups.push({id,name:latest.campaign,purpose:'目的未設定',priority:3,cap:'',manual:'',add:0,note:''});}
}
function groupOf(e){return state.overrides[e.key]?.group||C.groupId(e.latest);}
function badge(c){return `<span class="badge ${c.id}">${esc(c.label)}</span>`;}
function mFor(e,id){return C.displayPeriodMetrics(e,id);}
function delta(a,b,kind='num',low=false){return T.delta(a,b,kind,low);}
const metricTotals=new WeakMap();
function datasetTotals(dataset){
 if(!dataset)return C.displayPeriodMetrics({history:[]},'');
 if(!metricTotals.has(dataset))metricTotals.set(dataset,C.totals(dataset.rows));
 return metricTotals.get(dataset);
}
const pageDescriptions={
 setup:'会社・支店を選び、分析に使うデータを追加します。',
 sources:'月を選び、保存している広告実績・応募者データ・予算を確認します。',
 overview:'応募数・応募単価・費用を確認し、内訳から改善点を探します。',
 campaigns:'キャンペーンを選び、費用と応募の実績を確認します。',
 jobs:'求人ごとの数値を確認し、案件でまとめて見比べられます。',
 pivot:'企業名・案件コードなど、見たい項目で求人の実績をまとめます。',
 analysis:'照合済みの応募者数、年代の内訳、設定範囲内の割合を確認します。',
 applicants:'応募記録の照合結果と重複を確認します。',
 operations:'支店全体の実績と歩留まりから、目標や予算に合わせて改善案を比べます。',
 plan:'キャンペーンに予算をどう振り分けるか試算します。',
 match:'名称やIDが変わった求人の対応を確認します。',
 feedback:'求人やキャンペーンの事情を補足し、改善案の判断に反映します。',
 data:'設定と実績を保存し、別のブラウザーに引き継ぎます。'
};
function topbar(){
 const place=esc(currentPlace());
 return `<header class="topbar desk-topbar">
  <button type="button" class="desk-workspace-switch" data-action="find-branch" aria-label="会社・支店を切り替える" title="${place}">
   <span>表示中の会社・支店</span><strong>${place}</strong>
  </button>
  <div class="topbar-actions">
   <span class="private" data-save-status data-state="${saveState==='未保存'?'error':'ok'}" role="status">${esc(saveState)}</span>
   <button class="small ghost" data-action="usage-guide">使い方</button>
   <button class="small desk-data-button" data-action="manage-imports">データ追加・更新</button>
   <button class="small ${datasets().length?'primary':''}" data-single-report="1">Excel出力</button>
  </div>
 </header>`;
}
function referenceDetails(){
 return `<details class="desk-reference-details"><summary>CSV・予算の参照元</summary>${SU.referenceStrip()}</details>`;
}
function reportControls(period){
 const jobView=['jobs','pivot'].includes(view);
 const sources=period?.monthRange?'':referenceDetails();
 const shared=view==='campaigns'?'':F.sharedCampaignStrip();
 const ageSettings=period?.rows.length&&['campaigns','analysis'].includes(view)?'<button class="small ghost" data-action="report-age-settings">年齢範囲を設定</button>':'';
 return `<section class="desk-report-controls" aria-label="表示条件">
  ${jobView?jobReportModes():''}
  ${toolbar()}
  ${shared||sources||ageSettings?`<div class="desk-report-scope">${shared}${jobView?F.jobCampaignControls():''}${sources}${ageSettings}</div>`:''}
 </section>`;
}
function render(){
 pickDates();
 const available=datasets(),periods=reportPeriods(),range=!!periods.current?.monthRange;
 const simulationView=view==='operations'&&state.sa?.tab==='simulation',isReport=reportViews.has(view);
 const records=['jobs','analysis'].includes(view)?reportEntities():['overview','operations','match','plan'].includes(view)?es():[];
 if(view==='plan')ensureGroups(records);
 const currentTotal=datasetTotals(getDs(state.current)),prevTotal=view==='overview'?datasetTotals(getDs(state.previous)):null;
 if(!state.rules.targetCPA&&currentTotal.cpa){state.rules.targetCPA=Math.round(currentTotal.cpa);state.rules.wasteSpend=Math.round(currentTotal.cpa);}
 const context=!simulationView&&available.length&&['overview','plan','operations'].includes(view)?contextStrip():'';
 const displayOptions=!available.length?'':monthViews.has(view)?reportControls(periods.current):`
  ${['overview','plan','operations'].includes(view)?toolbar():''}
  ${!simulationView&&['overview','plan','operations','match'].includes(view)?referenceDetails():''}`;
 const content=range&&!periods.current.rows.length?`<section class="card desk-empty"><h2>指定した期間の実績がありません</h2><p>期間を広げるか、月別データから実績CSVを追加してください。</p><button class="small" data-view="sources">月別データを確認する</button></section>`:screenBody(records,currentTotal,prevTotal);
 $('#app').innerHTML=`<a class="desk-skip-link" href="#desk-page-title">本文へ移動</a><div class="shell">
  ${sidebar()}
  <main class="main">
   ${topbar()}
   <div class="content ${simulationView?'simulation-content':''} ${isReport?'report-content':''}">
    <header class="page-head desk-page-head">
     <div><h1 id="desk-page-title" tabindex="-1">${titleForView()}</h1><p>${pageDescriptions[view]}</p></div>
     ${view==='jobs'&&available.length?`<button class="small" data-action="export-jobs">${periods.previous?'比較CSV':'実績CSV'}を保存</button>`:''}
    </header>
    ${view==='overview'&&available.length?overviewLinks():''}
    ${context}
    ${displayOptions}
    ${isReport&&available.length?F.campaignRoutingNotice():''}
    ${content}
    <div class="footer">CSVの実績から判断を支援します。媒体上の予算・掲載設定は変更しません。</div>
   </div>
  </main>
 </div>`;
}
function focusPage(){
 window.scrollTo(0,0);
 $('#desk-page-title')?.focus({preventScroll:true});
}
function toolbar(){
 const compare=!['analysis','applicants','operations'].includes(view),judgment=['overview','jobs','plan'].includes(view);
 const monthView=monthViews.has(view),comparing=reportViews.has(view)&&reportComparing,range=monthView&&state.reportRange,picker=monthView&&(rangePickerOpen||range);
 const modes=monthView?`<div class="segmented report-period-modes" role="group" aria-label="集計期間の種類"><button class="small" data-action="period-single" aria-pressed="${!picker&&!comparing}">月別の実績</button>${reportViews.has(view)?`<button class="small" data-action="period-compare" aria-pressed="${!picker&&comparing}">期間比較</button>`:''}<button class="small" data-action="period-range" aria-pressed="${!!picker}">複数月を集計</button></div>`:'';
 if(picker)return modes+rangeControls(range);
 if(monthView&&!comparing)return modes+monthToolbar();
 return modes+`<div class="toolbar"><div class="period-controls">${periodControl('current','基準月・期間',getDs(state.current),datasets())}${compare?periodControl('previous','比較月・期間',getDs(state.previous),datasets().filter(d=>d.id!==state.current),true):''}</div><div class="period-actions"><span class="chip">${state.followLatest!==false?'最新月を自動参照':'基準月を手動選択'}</span><button class="small" data-month-action="latest">最新月へ</button></div>${judgment?`<label class="toolbar-judgment">判断に使う実績<select id="scope"><option value="all" ${state.scope==='all'?'selected':''}>選択データ全体（複数月を合算）</option><option value="pair" ${state.scope==='pair'?'selected':''}>基準月＋比較月を合算</option><option value="current" ${state.scope==='current'?'selected':''}>基準月・期間のみ（通常）</option></select></label>`:''}</div>`;
}
function monthToolbar(){
 const months=reportMonths(),{current}=reportPeriods(),selected=M.monthOf(current),today=RP.calendarMonth();
 const quick=[[today,'今月'],[RP.previousMonth(today),'先月']].filter(([month])=>month);
 if(!months.length)return `<div class="toolbar">${periodControl('current','集計期間',current,datasets())}</div>`;
 return `<section class="toolbar month-report-toolbar" aria-label="月別の実績"><div class="month-report-choices"><div class="flex wrap gap8" role="group" aria-label="今月と先月">${quick.map(([month,label])=>`<button class="small" data-report-month="${month}" aria-pressed="${month===selected}" ${months.includes(month)?'':'disabled'}><strong>${label}</strong> ${M.monthLabel(month)}${months.includes(month)?'':'・未登録'}</button>`).join('')}</div><label class="stack">表示する年月<select id="report-month">${selected?'':`<option value="" selected>${esc(periodOptionLabel(current))}</option>`}${months.map(month=>`<option value="${month}" ${selected===month?'selected':''}>${M.monthLabel(month)}</option>`).join('')}</select></label></div><div class="month-report-label"><span class="desk-field-label">データの収録期間</span><strong class="number">${esc(RP.monthCoverage(current))}</strong></div></section>`;
}
function rangeControls(range){
 const {current}=reportPeriods(),months=RP.reportMonths(datasets()),latest=current?.end.slice(0,7)||months.at(-1);
 const bounds=[...new Set([...months,range?.startMonth,range?.endMonth].filter(Boolean))].sort();
 const options=RP.monthsBetween(bounds[0],bounds.at(-1));
 const select=(key,label,value)=>`<label class="period-control"><span>${label}</span><select name="${key}" required>${options.map(month=>`<option value="${month}" ${month===value?'selected':''}>${M.monthLabel(month)}</option>`).join('')}</select></label>`;
 const [total,...warnings]=RP.coverageNotes(current,state.applicantFiles||[]);
 const paidChoice=view==='jobs'?`<label class="latest-paid-choice"><input type="checkbox" name="latestPaidOnly" ${latestPaidOnly()?'checked':''}>最新月（終了月）に広告費がかかった求人のみ</label>`:'';
 return `<section class="toolbar range-toolbar" aria-label="実績の集計期間"><form id="report-range-form" class="period-controls" data-scope="${attr(W.scopeKey(root))}">${select('startMonth','開始月',range?.startMonth||latest)}${select('endMonth','終了月',range?.endMonth||latest)}<button class="primary" type="submit">集計する</button>${paidChoice}</form>${range?`<div class="range-coverage"><strong>${esc(current.name)}</strong><span class="chip">${esc(total)}</span><button class="small ghost" data-view="sources">参照元を確認</button>${warnings.map(note=>`<p class="help coverage-warning">${esc(note)}</p>`).join('')}</div>`:'<p class="help">選んだ開始月から終了月まで、保存済みの実績をまとめます。</p>'}</section>`;
}
function jobReportModes(){
 return `<div class="desk-job-view"><span class="desk-field-label">表示する表</span><div class="segmented job-report-modes" role="group" aria-label="求人の実績の見方"><button data-view="jobs" aria-pressed="${view==='jobs'}">求人別</button><button data-view="pivot" aria-pressed="${view==='pivot'}">項目別</button></div>${view==='jobs'?'<button class="small ghost" data-action="job-case-settings">案件のまとめ方・表示設定</button>':''}</div>`;
}
function overview(records,m,b){const relevant=records.filter(e=>e.history.some(r=>r.datasetId===state.current));const active=relevant.filter(e=>C.isActive(e,state.overrides));const ids=evalIds();const cs=active.map(e=>({e,m:C.periodMetrics(e,ids)})).map(x=>({...x,c:F.classify(x.e,x.m)}));const counts=id=>cs.filter(x=>x.c.id===id).length;const concentration=[...(getDs(state.current)?.rows||[])].sort((a,b)=>b.spend-a.spend).slice(0,5);const topShare=m.spend?concentration.reduce((s,r)=>s+r.spend,0)/m.spend:0;const periods=[...datasets()].sort((a,b)=>a.end.localeCompare(b.end));
 return `${O.summary()}<div class="kpis"><div class="card kpi"><div class="label">基準期間の応募数</div><div class="value number">${n(m.applications)}<span class="unit">件</span></div>${delta(m.applications,b.applications)}<div class="foot">応募率${pct(m.cvr)}</div></div><div class="card kpi teal"><div class="label">基準期間の応募単価</div><div class="value number">${yen(m.cpa)}</div>${delta(m.cpa,b.cpa,'yen',true)}<div class="foot">消化額${yen(m.spend)}</div></div><div class="card kpi"><div class="label">配分対象の求人</div><div class="value number">${n(active.length)}<span class="unit">件</span></div><div class="foot">基準期間掲載${n(relevant.length)}件のうち</div><div class="foot">募集状態・手動設定を反映</div></div><div class="card kpi"><div class="label">上位５求人の費用占有率</div><div class="value number">${(topShare*100).toFixed(1)}<span class="unit">％</span></div><div class="foot">クリックの入り方と応募を確認</div><div class="foot">基準期間の消化額ベース</div></div></div><div class="note neutral mb">期間ごとの集計日数が異なる場合、応募数・費用の増減には日数差も含まれます。CTR・CPC・応募率・応募単価は合計から再計算しています。</div><div class="grid2"><section class="card"><div class="between"><div><div class="section-label">PERIOD COMPARISON</div><h2>期間ごとの実績</h2></div><span class="tiny muted">全求人・募集終了を含む</span></div><div class="chart-grid">${periods.map(d=>{const t=C.totals(d.rows);return `<div class="period-box ${d.id===state.current?'active':''}"><div class="tiny muted">${periodLabel(d)}<br>${C.dayCount(d)}日間／${d.rows.length}求人</div><div class="big number">${n(t.applications)}<span class="small-text muted">応募</span></div><div class="tiny">CPA${yen(t.cpa)}<br>費用${yen(t.spend)}<br>CPC${yen(t.cpc)}／応募率${pct(t.cvr)}</div></div>`;}).join('')}</div><div class="source-count tiny muted">応募ゼロの応募単価は未算出として表示。比率の単純平均は使いません。</div></section><section class="card"><div class="section-label">NEXT REVIEW</div><h2>構成を見直す手がかり</h2><div class="signal-list"><div class="signal between"><div><h3>${badge({id:'good',label:'増額検討'})}</h3><p>件数と応募単価が判断基準を満たす</p></div><button class="signal-count number" data-review-filter="good" aria-label="増額検討の求人を見る" ${!counts('good')?'disabled':''}>${counts('good')}<span>件→</span></button></div><div class="signal between"><div><h3>${badge({id:'review',label:'構成見直し候補'})}</h3><p>クリック・費用・応募率から確認する</p></div><button class="signal-count number" data-review-filter="review" aria-label="構成見直し候補の求人を見る" ${!counts('review')?'disabled':''}>${counts('review')}<span>件→</span></button></div><div class="signal between"><div><h3>${badge({id:'watch',label:'追加検証・様子見'})}</h3><p>少数応募やクリック不足を含む</p></div><button class="signal-count number" data-review-filter="watch" aria-label="追加検証・様子見の求人を見る" ${!counts('watch')?'disabled':''}>${counts('watch')}<span>件→</span></button></div></div><button class="small mt" data-view="jobs">求人ごとの根拠を見る →</button></section></div><section class="card flush mt"><div class="card-head between"><div><div class="section-label">SPEND CONCENTRATION</div><h2>予算が入っている求人</h2></div><span class="tiny muted">基準期間・費用上位５件</span></div><div class="table-wrap"><table><thead><tr><th>求人</th><th class="num">クリック</th><th class="num">応募</th><th class="num">消化額</th><th class="num">費用占有率</th><th class="num">応募率</th></tr></thead><tbody>${concentration.map(r=>`<tr><td><button class="job-title" data-detail="${attr(C.resolveKey(r.key,state.links))}">${esc(r.title)}</button><div class="job-meta">${esc(r.ref)}／${esc(r.status)}</div></td><td class="num">${n(r.clicks)}</td><td class="num">${n(r.applications)}</td><td class="num">${yen(r.spend)}</td><td class="num">${pct(m.spend?r.spend/m.spend:0)}</td><td class="num">${pct(C.metrics(r).cvr)}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">CSVを追加してください。</td></tr>'}</tbody></table></div></section>`;
}
function rulesPanel(){return `<details class="card mb"><summary>判断基準を確認・変更する</summary><p class="help mb">１００クリックで１応募を運用上の目安に設定。比較用CPAは初期データの基準期間実績から入力しています。件数基準３件は変更可能な仮の設定です。自動除外は行いません。</p><div class="rule-box"><label class="stack">確認クリック数<input type="number" min="1" step="1" data-rule="clickThreshold" value="${state.rules.clickThreshold}"></label><label class="stack">基準応募率（％）<input type="number" min="0.01" step="0.01" data-rule="cvr" value="${state.rules.cvr*100}"></label><label class="stack">判断に使う応募件数<input type="number" min="1" step="1" data-rule="minApps" value="${state.rules.minApps}"></label><label class="stack">比較用CPA（円）<input type="number" min="1" data-rule="targetCPA" value="${state.rules.targetCPA}"></label><label class="stack">ゼロ応募の費用確認額<input type="number" min="0" data-rule="wasteSpend" value="${state.rules.wasteSpend}"></label></div></details>`;}
function latestPaidOnly(){return view==='jobs'&&state.reportRange?.latestPaidOnly===true;}
function jobOptions(){return {query,filter,statusFilter,onlyCurrent,sort,sortDir,page,showDiff,latestPaidOnly:latestPaidOnly()};}
function filtered(records){return F.filtered(records,jobOptions());}
const rememberedJobOptions=new Map();
function jobs(records){const options=jobOptions();rememberedJobOptions.set(W.scopeKey(root),{...options});return F.jobs(records,options);}
function pairKey(a,b){return [a,b].sort().join('|');}
function matches(records){if(!matchCache)matchCache=C.suggestions(records,state.datasets,state.links);const suggestions=matchCache.filter(x=>!state.rejected.includes(pairKey(x.a,x.b)));const map=new Map(records.map(e=>[e.key,e]));const shown=suggestions.slice(matchPage*8,matchPage*8+8);return `<div class="note mb">参照番号が同じ求人を自動照合しています。参照番号がない場合は求人URLを使用します。名称が似ている別番号の求人は、候補として表示し、確認するまで合算しません。同時期に存在する別求人は重複集計を避けるため統合できません。</div><div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="card kpi"><div class="label">照合後の求人</div><div class="value">${records.length}<span class="unit">件</span></div><div class="foot">対象データ${datasets().reduce((s,d)=>s+d.rows.length,0)}行</div></div><div class="card kpi"><div class="label">複数期間に存在</div><div class="value">${records.filter(e=>e.periods.size>1).length}<span class="unit">件</span></div><div class="foot">同じ識別子・確認済み統合</div></div><div class="card kpi"><div class="label">手動確認の候補</div><div class="value">${suggestions.length}<span class="unit">組</span></div><div class="foot">類似名称・企業・勤務地から抽出</div></div></div><details class="card mb"><summary>候補にない求人を手動で照合する</summary><p class="help mb">同一の継続案件であると確認できたものを選びます。単に横展開できる別案件は統合せず、キャンペーンにまとめてください。</p><div class="form-grid"><label class="stack">求人Ａ<select id="manual-a">${records.map(e=>`<option value="${attr(e.key)}">${esc(e.latest.ref)}：${esc(e.latest.title)}</option>`).join('')}</select></label><label class="stack">求人Ｂ<select id="manual-b">${records.map(e=>`<option value="${attr(e.key)}">${esc(e.latest.ref)}：${esc(e.latest.title)}</option>`).join('')}</select></label><div style="align-self:end"><button data-action="manual-merge">同一の継続案件として確認</button></div></div></details><div class="between mb"><h2>継続案件か確認する</h2><span class="tiny muted">名称類似度は判断の補助です。</span></div>${shown.map(p=>{const a=map.get(p.a),b=map.get(p.b);return `<section class="card mb"><div class="between mb"><span class="badge">${esc(p.reason)}</span><span class="tiny muted">名称の類似度${Math.round(p.score*100)}％</span></div><div class="match-pair">${[a,b].map((e,i)=>`${i?'<div class="match-arrow">→</div>':''}<div class="match-box"><button class="job-title" data-detail="${attr(e.key)}">${esc(e.latest.title)}</button><div class="job-meta">${esc(e.latest.ref)}／${esc(e.latest.pref+e.latest.city)}<br>${e.history.map(r=>`${shortDate(r.start)}〜${shortDate(r.end)}`).join('<br>')}</div></div>`).join('')}</div><div class="flex mt"><button class="primary small" data-merge-a="${attr(a.key)}" data-merge-b="${attr(b.key)}">同一の継続案件と確認</button><button class="small" data-reject-a="${attr(a.key)}" data-reject-b="${attr(b.key)}">別案件として扱う</button></div></section>`;}).join('')||'<div class="card empty">未確認の類似候補はありません。<br>参照番号による継続照合は求人詳細から確認できます。</div>'}<div class="between mt"><button class="small" data-action="match-prev" ${matchPage===0?'disabled':''}>前へ</button><span class="tiny muted">${matchPage+1}／${Math.max(1,Math.ceil(suggestions.length/8))}</span><button class="small" data-action="match-next" ${(matchPage+1)*8>=suggestions.length?'disabled':''}>次へ</button></div><details class="card mt"><summary>手動照合の履歴（${Object.keys(state.links).length}件）</summary>${Object.entries(state.links).map(([a,b])=>`<div class="file-row between"><span class="tiny break">${esc(a)} → ${esc(b)}</span><button class="small" data-unlink="${attr(a)}">照合を解除</button></div>`).join('')||'<p class="help">手動照合はまだありません。</p>'}</details>`;}
function buildPlan(records){const ids=evalIds();const present=records.filter(e=>e.history.some(r=>r.datasetId===state.current));const active=present.filter(e=>C.isActive(e,state.overrides));const review=active.filter(e=>F.classify(e,C.periodMetrics(e,ids)).id==='review');const kept=state.mode==='current'?active:active.filter(e=>!review.includes(e));
 const groups=state.groups.map(g=>{const members=kept.filter(e=>groupOf(e)===g.id),add=state.mode==='replenish'?Number(g.add||0):0;const rows=members.map(e=>F.judgmentMetrics(e));const m=C.totals(rows);return {...g,count:members.length+add,known:members.length,added:add,members,metrics:m,minApps:state.rules.minApps,targetCPA:Number(state.targets?.cpa)||state.rules.targetCPA};});return {groups,present,active,review,kept};}
function planner(records){const model=buildPlan(records),ids=evalIds();let error='';planResult=null;const hasBudget=state.budget!=='';try{if(hasBudget&&F.planBudget().amount===null)throw Error('配分対象の費用を確認してください。');if(hasBudget)planResult=C.allocation({budget:F.planBudget().amount,groups:model.groups,target:state.density,useDensityCap:false,useJobCount:false,useEfficiency:state.context.allocationMode!=='priority'});}catch(e){error=e.message;}
 const result=planResult;const memberList=model.present.filter(e=>!query||C.norm(e.latest.title+e.latest.ref+e.latest.city).includes(C.norm(query))).filter(e=>filter==='all'||F.classify(e,C.periodMetrics(e,ids)).id===filter);page=Math.min(page,Math.max(0,Math.ceil(memberList.length/25)-1));const count=model.groups.reduce((s,g)=>s+g.count,0);
 return `${F.budgetControls()}${O.planNotes(model.groups)}<div class="between wrap mb"><div class="mode-tabs">${[['current','現状の構成'],['review','見直し候補を仮除外'],['replenish','仮除外＋新規補充']].map(([k,v])=>`<button data-mode="${k}" class="${state.mode===k?'active':''}">${v}</button>`).join('')}</div><button class="small" data-action="add-group">＋目的別キャンペーンを作る</button></div><div class="note neutral mb">対象：基準期間に存在する求人のうち、最新CSVの募集状態と手動設定で対象にした求人。見直し候補${model.review.length}件の仮除外は、構成を比較するためのシナリオです。追加予定数を試す場合は「仮除外＋新規補充」を選んでください。</div>${error?`<div class="error mb">${esc(error)}</div>`:''}${result?`<div class="plan-total"><div class="card"><div class="tiny muted">配分案の合計</div><div class="value number">${yen(result.allocated)}</div><div class="tiny muted">今回の配分対象額</div></div><div class="card"><div class="tiny muted">未配分・確保する予算</div><div class="value number">${yen(result.reserve)}</div><div class="tiny muted">上限を超える予算は配り切りません</div></div><div class="card"><div class="tiny muted">構成原稿の本数</div><div class="value number">${count}<span class="unit small-text">件</span> </div><div class="tiny muted">見直し・追加の仮定を含む原稿本数</div></div></div>`:'<div class="note mb">月額予算を入力すると、キャンペーンごとの配分案を計算します。</div>'}<section class="card flush"><div class="card-head between"><div><h2>目的と構成から予算を配る</h2><p class="help">キャンペーン名を押すと、目的・横展開の方針を編集できます。優先度は１が最も高く、５が最も低い設定です。</p></div><button class="small" data-action="export-plan" ${!result?'disabled':''}>配分案CSVを保存</button></div><div class="table-wrap review-scroll" tabindex="0" aria-label="キャンペーン配分表・横と縦にスクロール可能"><table class="plan-table"><thead><tr><th>キャンペーン／目的</th><th class="num">対象求人</th><th>追加予定求人</th><th>優先度</th><th>任意の月額上限</th><th>固定予算</th><th class="num">参考CPA</th><th class="num">１求人平均</th><th class="num">配分案</th></tr></thead><tbody>${model.groups.map(g=>{const r=result?.groups.find(x=>x.id===g.id);return `<tr><td style="min-width:250px"><button class="job-title" data-edit-group="${attr(g.id)}">${esc(g.name)}</button><div class="job-meta">${esc(g.purpose||'目的未設定')}<br>${esc(g.note||'横展開の方針は未設定')}</div></td><td class="num">${g.count}<div class="delta">既存原稿${g.known}本${g.added?`＋仮定${g.added}件`:''}</div></td><td><input aria-label="${attr(g.name)}の追加予定求人数" type="number" min="0" step="1" data-group="${attr(g.id)}" data-field="add" ${state.mode!=='replenish'?'disabled':''} title="仮除外＋新規補充を選ぶと入力できます" value="${g.add||0}"></td><td><select aria-label="${attr(g.name)}の優先度" data-group="${attr(g.id)}" data-field="priority">${[1,2,3,4,5].map(v=>`<option value="${v}" ${Number(g.priority)===v?'selected':''}>${C.priorityLabel(v)}</option>`).join('')}</select></td><td><input class="wide" aria-label="${attr(g.name)}の上限" type="number" min="0" step="1" placeholder="指定なし" data-group="${attr(g.id)}" data-field="cap" value="${attr(g.cap)}"></td><td><input class="wide" aria-label="${attr(g.name)}の固定予算" type="number" min="0" step="1" placeholder="自動計算" data-group="${attr(g.id)}" data-field="manual" value="${attr(g.manual)}"></td><td class="num">${yen(g.metrics.cpa)}<div class="delta">${g.metrics.applications}応募／${g.metrics.clicks}クリック</div></td><td class="num">${r&&g.count?yen(r.amount/g.count):'—'}</td><td class="num"><strong>${r?yen(r.amount):'—'}</strong>${r?`<div class="weight">効率係数×${r.factor.toFixed(2)}</div>`:''}</td></tr>`;}).join('')}</tbody></table></div></section><div class="grid2 mt"><div class="card"><h3>計算の根拠</h3><p class="help mt">自動配分の重み＝優先度の係数（６−優先度）×効率係数。優先度１の係数は５、優先度５の係数は１です。掲載本数だけでは配分額を増やしません。効率係数は比較用CPA÷構成求人の実績CPAを０.５〜１.５に制限します。応募${state.rules.minApps}件未満は係数１とし、少数応募で過度に優遇しません。固定予算を先に確保し、残りを重みに応じて、設定上限まで配分します。${state.context.allocationMode==='priority'?'今回は優先度中心の配分を選択しているため、効率係数はすべて１です。':''}</p><p class="help mt">修正日を記録した求人の効率計算は、修正翌日以降を全期間として含むCSVだけで行います。追加予定求人は「仮除外＋新規補充」のときだけ件数に加算します。実績がないため応募予測には含めません。</p></div><div class="card"><h3>過去実績が続いた場合の参考応募数</h3>${result?result.groups.filter(g=>g.amount>0).map(g=>{const reference=g.metrics.applications>=state.rules.minApps&&g.metrics.cpa>0&&g.count?g.amount*(g.known/g.count)/g.metrics.cpa:null;return `<div class="between source-count"><span class="small-text">${esc(g.name)}</span><strong class="number">${reference===null?'試算対象外':dec.format(reference)+'件'}</strong></div>`;}).join('')||'<p class="help mt">配分がありません。</p>':'<p class="help mt">月額予算を入力してください。</p>'}<p class="help mt">既存求人に相当する予算÷参考CPAの単純計算です。増額・除外によるCPC変化や応募者の重複、採用・稼働は予測しません。</p></div></div><section class="card flush mt"><div class="card-head"><h2>キャンペーンを構成する求人</h2><p class="help">対象の切り替え・キャンペーンの移動は、この配分案の中に保存されます。</p></div><div class="table-tools flex wrap"><input type="search" id="search" value="${attr(query)}" placeholder="求人名・参照番号・エリアで検索"><select id="filter">${[['all','すべての判断'],['review','構成見直し候補'],['good','増額検討'],['watch','追加検証・様子見']].map(([k,v])=>`<option value="${k}" ${filter===k?'selected':''}>${v}</option>`).join('')}</select><span class="tiny muted">基準期間の${model.present.length}求人／対象${model.active.length}求人</span></div><div class="table-wrap"><table style="min-width:850px"><thead><tr><th>配分対象</th><th>求人</th><th>配分先キャンペーン</th><th>判断期間の実績と根拠</th></tr></thead><tbody>${memberList.slice(page*25,page*25+25).map(e=>{const m=C.periodMetrics(e,ids),c=F.classify(e,m);return `<tr><td class="checkcell"><label><input type="checkbox" data-active="${attr(e.key)}" ${C.isActive(e,state.overrides)?'checked':''}>対象</label><div class="job-meta">CSV：${esc(e.latest.status||'不明')}</div></td><td><button class="job-title" data-detail="${attr(e.key)}">${esc(e.latest.title)}</button><div class="job-meta">${esc(e.latest.ref)}／${esc(e.latest.city)}</div></td><td><select aria-label="${attr(e.latest.ref)}の配分先" data-assignment="${attr(e.key)}">${state.groups.map(g=>`<option value="${attr(g.id)}" ${groupOf(e)===g.id?'selected':''}>${esc(g.name)}</option>`).join('')}</select></td><td>${badge(c)}<div class="reason">${esc(c.reason)}<br>${yen(m.spend)}／${m.clicks}クリック／${m.applications}応募</div></td></tr>`;}).join('')||'<tr><td colspan="4" class="empty">一致する求人がありません。</td></tr>'}</tbody></table></div><div class="pagination"><span>${memberList.length}件中${memberList.length?page*25+1:0}〜${Math.min((page+1)*25,memberList.length)}件</span><div class="flex gap8"><button class="small" data-action="prev" ${page===0?'disabled':''}>前へ</button><span>${page+1}／${Math.max(1,Math.ceil(memberList.length/25))}</span><button class="small" data-action="next" ${(page+1)*25>=memberList.length?'disabled':''}>次へ</button></div></div></section>${F.compositionNote(model)}<section class="card mt"><h3>原稿を絞ったときに残る職種・エリア</h3>${O.composition(model)}</section>${rulesPanel()}`;
}
const fieldNames={title:'求人名',campaign:'キャンペーン',company:'企業名',ref:'参照番号・求人ID',url:'求人URL',pref:'都道府県',city:'市区町村',occupation:'職種',employment:'雇用形態',status:'募集状態',impressions:'表示回数',clicks:'クリック数',starts:'応募開始数',category:'カテゴリー（お仕事ID・求人IDの元データ）',applications:'応募数',spend:'費用'};
function pendingImportPanel(){return `${pending.length?`<section class="card mt" id="pending-ad-import"><div class="between mb"><h2>月別の保存先・期間・列を確認</h2><button class="small" data-action="cancel-import">取り消す</button></div><p class="help">保存先：${esc(currentPlace())}${uploadMonth?'／'+M.monthLabel(uploadMonth):'／CSVの集計期間の年月'}。１か月分が複数CSVの場合は、全ファイルをまとめて指定してください。</p><label class="stack mt">保存方法<select id="monthly-import-mode"><option value="replace" ${importMode==='replace'?'selected':''}>月のデータを入れ替える（累計更新・月末確定）</option><option value="append" ${importMode==='append'?'selected':''}>分割CSVを同じ月へ追加する（同じ集計期間）</option></select></label><label class="mt"><input type="checkbox" id="exclude-count-anomalies" ${excludeCountAnomalies?'checked':''}>件数が逆転する行を除外する（費用の有無を問わない）</label><p class="help mt">件数が整合する求人は費用０円でも残します。除外する行の件数・費用・応募数は次の画面で確認できます。数値の欠損・負の数・数値以外の入力は、自動除外せず確認を求めます。</p>${pending.map((p,i)=>`<div class="file-row"><h3 class="break">${esc(p.name)}</h3><p class="help">${p.parsed.rows.length}行／文字コード${esc(p.encoding)}</p><div class="form-grid mt"><label class="stack">開始日<input type="date" data-pending="${i}" data-pfield="start" value="${p.start}"></label><label class="stack">終了日<input type="date" data-pending="${i}" data-pfield="end" value="${p.end}"></label><div class="help" style="align-self:end">集計期間を確認してください。<br>求人の作成日・更新日ではありません。</div></div><details><summary>列の対応を確認・変更する</summary><div class="mapping-grid">${Object.entries(fieldNames).map(([k,label])=>`<label class="stack">${label}${C.required.includes(k)?'（必須）':''}<select data-pending="${i}" data-mapping="${k}"><option value="-1">指定なし</option>${p.parsed.headers.map((h,j)=>`<option value="${j}" ${p.mapping[k]===j?'selected':''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div></details></div>`).join('')}<button class="primary mt" data-action="commit-import">${pending.length}ファイルの反映内容を確認</button><div id="import-error" class="mt"></div></section>`:''}`;}
function dataPage(){return `<section class="card"><h2>設定とデータを保存・移行する</h2><p class="help mt">会社・支店、実績、応募者の照合、補足、配分案をまとめて保存できます。CSVの追加・整理は会社・支店の設定から行います。</p><div class="flex wrap mt"><button class="primary" data-action="backup">設定バックアップを保存</button><button data-action="restore">バックアップを読み込む</button><button class="small" data-action="manage-imports">会社・支店のデータ設定へ</button></div><p class="help mt">バックアップには実績・応募者の最小限の照合情報が含まれます。読み込みは現在の作業内容を置き換えます。</p></section>`;}

function openModal(html){const el=$('#modal');el.innerHTML=html;el.showModal();}
function modalHead(title){return `<div class="between"><h2 id="desk-dialog-title">${title}</h2><button class="ghost small" data-action="close-modal" aria-label="閉じる">✕</button></div>`;}
const hasPendingImports=()=>!!(pending.length||adImportPlan||MU.hasPending()||importBusy);
const finishImportBeforeDeletion='CSVの取り込みを完了するか、取り消してから削除してください。';
function openBranchRemoval(companyId,branchId){
 if(hasPendingImports())return toast(finishImportBeforeDeletion);
 const company=root.companies.find(entry=>entry.id===companyId),branch=company?.branches.find(entry=>entry.id===branchId);
 if(!branch)return toast('削除する支店・アカウントが見つかりません。');
 const applications=(branch.data.applicantFiles||[]).reduce((count,file)=>count+file.rows.length,0);
 openModal(`${modalHead('支店・アカウントを削除')}
  <form id="delete-branch-form" class="body" data-company-id="${attr(companyId)}" data-branch-id="${attr(branchId)}">
   <dl class="branch-delete-target">
    <dt>会社</dt><dd>${esc(company.name)}</dd>
    <dt>支店・アカウント</dt><dd>${esc(branch.name)}</dd>
    <dt>保存データ</dt><dd>広告実績 ${n(branch.data.datasets.length)}期間／応募記録 ${n(applications)}件</dd>
   </dl>
   <p class="mt">このデスクに保存した対象の広告実績・応募者データ・予算・設定を削除します。復元には削除前のバックアップが必要です。</p>
   ${company.branches.length===1?'<p class="help mt">削除後は、同じ会社に空の「支店指定なし」を作成します。</p>':''}
   <p id="delete-branch-error" class="error mt" role="alert" hidden></p>
   <div class="flex wrap gap8 mt">
    <button type="button" data-action="close-modal" autofocus>キャンセル</button>
    <button type="button" data-action="backup">全社のバックアップを保存</button>
    <button type="submit" class="confirm-workspace-delete">削除する</button>
   </div>
  </form>`);
}
async function commitBranchRemoval(form){
 if(form.getAttribute('aria-busy')==='true')return;
 const errorBox=form.querySelector('#delete-branch-error');
 const showError=message=>{errorBox.textContent=message;errorBox.hidden=false;};
 if(hasPendingImports())return showError(finishImportBeforeDeletion);
 const {companyId,branchId}=form.dataset;
 let next;
 try{next=W.removeBranch(root,{companyId,branchId,replacementId:uid()});}
 catch(error){showError(error.message);return;}
 const modal=form.closest('dialog'),buttons=[...modal.querySelectorAll('button')],confirm=form.querySelector('[type=submit]');
 errorBox.hidden=true;
 form.setAttribute('aria-busy','true');
 buttons.forEach(button=>{button.disabled=true;});
 confirm.textContent='削除中…';
 clearTimeout(contextDraftSaveTimer);
 ++saveRevision;
 setSaveStatus('保存中…');
 try{await writeRoot(next);}
 catch{
  setSaveStatus('未保存');
  form.removeAttribute('aria-busy');
  buttons.forEach(button=>{button.disabled=false;});
  confirm.textContent='削除する';
  showError('削除結果を保存できませんでした。再度お試しください。');
  return;
 }
 const scopeChanged=W.scopeKey(next)!==W.scopeKey(root);
 root=next;
 rememberedJobOptions.delete(companyId+'/'+branchId);
 if(scopeChanged){
  state=W.activeData(root);
  resetTransient();
  entityCache=null;
  F.invalidate();
  PU.invalidate();
 }
 view='setup';
 modal.close();
 openSetupPanels.add('workspaces');
 setSaveStatus('このブラウザーに保存済み');
 render();
 revealSetupSection('workspace-list');
 toast('支店・アカウントを削除しました。');
}
$('#modal').addEventListener('cancel',event=>{
 if(event.target.querySelector('#delete-branch-form[aria-busy="true"]'))event.preventDefault();
});
document.addEventListener('submit',event=>{
 if(event.target.id!=='delete-branch-form')return;
 event.preventDefault();
 commitBranchRemoval(event.target);
});
function openBranchSearch(){
 openModal(`${modalHead('支店・アカウントを検索')}<div class="body"><label class="stack">会社名・支店名で検索<input id="branch-search" type="search" placeholder="例　クリエ　広島" autofocus></label><p id="branch-search-count" class="help mt" aria-live="polite"></p><div id="branch-search-results" class="branch-search-results" aria-label="検索結果"></div></div>`);
 renderBranchSearch('');
}
function renderBranchSearch(value){
 const terms=String(value).normalize('NFKC').split(/\s+/).map(C.norm).filter(Boolean),matches=[];
 for(const company of root.companies)for(const branch of company.branches){
  const name=C.norm(company.name+' '+branch.name);
  if(terms.every(term=>name.includes(term)))matches.push({company,branch});
 }
 $('#branch-search-count').textContent=matches.length>100?`${matches.length}件のうち先頭１００件を表示。会社名・支店名で絞り込めます。`:`${matches.length}件`;
 $('#branch-search-results').innerHTML=matches.slice(0,100).map(({company,branch})=>`<button class="branch-search-result" data-switch-company="${attr(company.id)}" data-switch-branch="${attr(branch.id)}"><strong>${esc(branch.name)}</strong><span>${esc(company.name)}${company.id===root.activeCompany&&branch.id===root.activeBranch?'／選択中':''}</span></button>`).join('')||'<p class="help">一致する支店・アカウントがありません。</p>';
}
document.addEventListener('input',event=>{if(event.target.id==='branch-search')renderBranchSearch(event.target.value);});
document.addEventListener('submit',event=>{
 const form=event.target;if(form.id!=='report-range-form')return;event.preventDefault();
 try{
  if(form.dataset.scope!==W.scopeKey(root))throw Error('会社・支店が変わりました。期間を選び直してください。');
  const fields=new FormData(form),startMonth=fields.get('startMonth'),endMonth=fields.get('endMonth');
  if(!RP.monthsBetween(startMonth,endMonth).length)throw Error('終了月は開始月以降を選んでください。');
  const paid=view==='jobs'?fields.has('latestPaidOnly'):state.reportRange?.latestPaidOnly===true;
  state.reportRange={startMonth,endMonth,...(paid?{latestPaidOnly:true}:{})};page=0;save();render();
 }catch(error){toast(error.message);}
});
function showUsageGuide(){
 openModal(`${modalHead('はじめての使い方')}<div class="body usage-guide">
  <ol class="usage-steps">
   <li><span aria-hidden="true">１</span><div><h3>会社・支店を選んで、広告実績CSVを追加</h3><p>取り込む月と保存先を確認します。年代や応募経路も見たい場合は応募者CSVを追加します。</p></div></li>
   <li><span aria-hidden="true">２</span><div><h3>見る月とキャンペーンを選ぶ</h3><p>「キャンペーン別の実績」で選んだ対象は、求人別・項目別・応募分析でも使われます。</p></div></li>
   <li><span aria-hidden="true">３</span><div><h3>求人の内訳を見て、必要な表を保存</h3><p>求人の画面では「求人別」「項目別」を切り替えられます。表を渡すときは上部の「Excel出力」を使います。</p></div></li>
  </ol>
  <details class="usage-details"><summary>数値表の使い方</summary><p>列名で並べ替え、列名の横にある⌄で条件を指定できます。表は横にスクロールできます。Indeed応募数は広告実績CSVの件数、全経路応募者数は重複を除いた人数です。</p></details>
  <p class="help mt">別の端末へデータを引き継ぐときは「保存・バックアップ」を使います。</p>
  <div class="flex wrap mt"><button class="primary" data-help-view="setup">データ追加へ</button><button data-help-view="campaigns">キャンペーン別の実績へ</button><button data-help-view="data">保存・バックアップへ</button></div>
 </div>`);
}

function detail(key){const e=es().find(x=>x.key===key);if(!e)return;const selected=reportPeriods().current?.monthRange?reportEntities().find(item=>item.key===key):null,m=C.periodMetrics(selected||e,selected?[reportPeriods().current.id]:evalIds()),c=F.classify(selected||e,m),g=state.groups.find(g=>g.id===groupOf(e));openModal(`${modalHead('求人の実績と照合履歴')}<div class="body"><h2>${esc(e.latest.title)}</h2><p class="tiny muted mt">${esc(e.latest.pref+e.latest.city)}／${esc(e.latest.company)}</p><div class="flex wrap mt">${badge(c)}<span class="tiny muted">${esc(c.reason)}</span></div><div class="note neutral mt">${esc(e.key.startsWith('ref:')?'参照番号を基準に同一求人を照合。':e.key.startsWith('url:')?'求人URLを基準に同一求人を照合。':'識別番号なし。別期間との照合は手動で確認してください。')}名称が異なる場合も、以下の元データを残しています。</div><div class="table-wrap mt"><table class="detail-history"><thead><tr><th>集計期間／その期間の求人名</th><th class="num">表示</th><th class="num">クリック</th><th class="num">CTR</th><th class="num">CPC</th><th class="num">応募</th><th class="num">応募率</th><th class="num">CPA</th><th class="num">費用</th></tr></thead><tbody>${e.history.map(r=>{const m=C.metrics(r);return `<tr><td><div class="tiny muted">${shortDate(r.start)}〜${shortDate(r.end)}</div><div class="small-text" style="min-width:210px">${esc(r.title)}</div>${r.sourceCampaign?`<div class="tiny muted">CSVのキャンペーン　${esc(r.sourceCampaign)}<br>カテゴリーの求人ID　${esc(C.categoryJobId(r)||'未確認')}<br>集計先　${esc(r.campaign)}</div>`:''}</td><td class="num">${n(m.impressions)}</td><td class="num">${n(m.clicks)}</td><td class="num">${pct(m.ctr)}</td><td class="num">${yen(m.cpc)}</td><td class="num">${n(m.applications)}</td><td class="num">${pct(m.cvr)}</td><td class="num">${yen(m.cpa)}</td><td class="num">${yen(m.spend)}</td></tr>`;}).join('')}</tbody></table></div>${F.applicantDetail(e)}${O.jobDetail(e)}<div class="detail-grid mt"><div><h3>配分案での扱い</h3><label class="mt"><input type="checkbox" data-active="${attr(e.key)}" ${C.isActive(e,state.overrides)?'checked':''}>配分対象にする</label><p class="help mt">最新CSVの記載：${esc(e.latest.status||'募集状態不明')}<br>設定先：${esc(g?.name||'未設定')}<br>横展開の方針：${esc(g?.note||'未設定')}</p></div><div><h3>確認メモ</h3><textarea style="width:100%;min-height:90px;margin-top:12px" data-memo="${attr(e.key)}" placeholder="必要人数、横展開先、残す理由など">${esc(state.overrides[e.key]?.memo||'')}</textarea></div></div>${C.canonicalUrl(e.latest.url)?`<a class="small-text" style="display:inline-block;margin-top:18px" href="${attr(e.latest.url)}" target="_blank" rel="noopener noreferrer">元の求人を確認 ↗</a>`:''}</div>`);}
function editGroup(id){const g=state.groups.find(g=>g.id===id)||{id:uid(),name:'',purpose:'',priority:3,cap:'',manual:'',add:0,note:''};openModal(`${modalHead(id?'キャンペーンの目的を編集':'目的別キャンペーンを作る')}<form id="group-form" data-id="${attr(g.id)}" class="body"><label class="stack">キャンペーン名<input name="name" value="${attr(g.name)}" maxlength="100" required placeholder="例：福岡市・事務系の登録者を集める"></label><label class="stack mt">お客様が実現したいこと<input name="purpose" value="${attr(g.purpose)}" maxlength="200" required placeholder="集めたい職種・エリア・人数など"></label><label class="stack mt">横展開の方針・紹介できる案件<textarea name="note" maxlength="1000" rows="3" placeholder="どんな応募者を、どの案件へ紹介できるか">${esc(g.note)}</textarea></label><p class="help mt">作成後、構成求人の配分先を変更してください。媒体上のキャンペーンは変更されません。</p><button class="primary mt" type="submit">保存する</button></form>`);}
function askMerge(a,b){const list=es(),aa=list.find(e=>e.key===a),bb=list.find(e=>e.key===b);if(!aa||!bb||!C.mergeAllowed(a,b,state.datasets,state.links))return toast('同時期に存在する求人、または同じ求人は統合できません。別案件としてキャンペーンにまとめてください。');openModal(`${modalHead('継続案件として照合する')}<div class="body"><p>次の２件を、同じ案件の継続実績として集計します。</p><div class="note neutral mt"><b>${esc(aa.latest.title)}</b><br>${esc(aa.latest.ref)}<br>↓<br><b>${esc(bb.latest.title)}</b><br>${esc(bb.latest.ref)}</div><p class="help mt">同一の案件であると確認できた場合に実行してください。照合履歴から解除できます。</p><button class="primary mt" data-confirm-a="${attr(a)}" data-confirm-b="${attr(b)}">確認して照合する</button></div>`);}
function download(name,content,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);}
async function saveBackup(){
 try{
  const {content,extension}=await createBackup(root);
  download('予算配分デスク_全会社バックアップ'+extension,content,content.type);
  toast('設定バックアップを保存しました。');
 }catch(error){toast('バックアップを作成できませんでした。'+error.message);}
}
function exportJobs(){const {current}=reportPeriods();download('求人実績比較.csv',C.csvExport([['会社',W.selectedCompany(root).name],['支店',W.selectedBranch(root).name],['集計期間',periodLabel(current)],...RP.coverageNotes(current,state.applicantFiles||[]).map(note=>['集計状況',note]),['共通キャンペーン対象',F.sharedCampaignLabel()],...F.exportJobRows(reportEntities(),jobOptions())]),'text/csv;charset=utf-8');}
function exportPlan(){if(!planResult)return;const rows=[['会社',W.selectedCompany(root).name],['支店',W.selectedBranch(root).name],['分析名',state.context.name],['目的',state.context.goal],['背景',state.context.background],['対象ファイル',datasets().map(d=>d.name).join('／')],['配分方針',state.context.allocationMode],['シナリオ',state.mode],['月額総予算',planResult.budget],['未配分額',planResult.reserve],['支店の月額予算',state.budget],['キャンペーン','目的','横展開の方針','対象求人数','実求人','追加仮定','優先度（１＝最高・５＝最低）','効率係数','配分額','１求人平均','参考CPA','参照応募数']];for(const g of planResult.groups)rows.push([g.name,g.purpose,g.note,g.count,g.known,g.added,g.priority,g.factor,g.amount,g.count?g.amount/g.count:null,g.metrics.cpa,g.metrics.applications]);download('キャンペーン配分案.csv',C.csvExport(rows),'text/csv;charset=utf-8');}
function startAdUpload({month='',mode='replace'}={}){if(importBusy||pending.length||adImportPlan)return toast('取り込みを完了するか、取り消してから別のCSVを追加してください。');uploadTarget=W.scopeKey(root);uploadMonth=month;importMode=mode;$('#file-input').value='';$('#file-input').click();}
async function readFiles(files){try{if(uploadTarget&&uploadTarget!==W.scopeKey(root))throw Error('追加先が変わりました。会社・支店・アカウントを確認して選び直してください。');importBusy=true;const add=[];for(const file of files){if(file.size>10*1024*1024)throw Error('１ファイル１０MB以下で追加してください。');const buffer=await file.arrayBuffer(),u=new Uint8Array(buffer);let encoding=u[0]===255&&u[1]===254?'utf-16le':u[0]===254&&u[1]===255?'utf-16be':'utf-8';let csv=new TextDecoder(encoding).decode(buffer);if(csv.includes('\ufffd')){encoding='shift_jis';csv=new TextDecoder(encoding,{fatal:true}).decode(buffer);}const parsed=C.csvParse(csv),guessed=C.guessDates(file.name),contentHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');add.push({id:uid(),name:file.name,csv,contentHash,encoding,parsed,mapping:C.detectMapping(parsed.headers),start:guessed.start||(uploadMonth?uploadMonth+'-01':''),end:guessed.end});}pending.push(...add);view='setup';render();requestAnimationFrame(()=>document.getElementById('pending-ad-import')?.scrollIntoView({block:'start'}));}catch(e){view='setup';render();toast(e.message);}finally{importBusy=false;}}

function commitImport(){try{const now=new Date().toISOString(),add=pending.map(p=>({...C.makeDataset({...p,excludeZeroCostAnomalies:false,excludeCountAnomalies}),contentHash:p.contentHash,importedAt:now}));reviewAds(M.prepareAds(state,add,{mode:importMode,targetMonth:uploadMonth,idFactory:uid,now}));}catch(e){$('#import-error').innerHTML=`<div class="error">${esc(e.message)}</div>`;}}
function reviewAds(plan){adImportPlan=plan;adImportScope=W.scopeKey(root);const earlier=plan.summaries.some(s=>s.earlier);openModal(`${modalHead('月別データの更新内容を確認')}<form id="monthly-ads-confirm" class="body"><p class="help">保存先：${esc(currentPlace())}</p>${plan.summaries.map(s=>`<div class="month-import-summary mt"><strong>${M.monthLabel(s.month)}／${s.oldIds.length?s.mode==='replace'?'入れ替え':'分割CSVの追加・結合':'新規登録'}</strong><p>${n(s.oldRows)}原稿→${n(s.newRows)}原稿／${s.newFiles.length}ファイル</p><p class="help">${s.start}〜${s.end}／費用${yen(s.metrics.spend)}／応募${n(s.metrics.applications)}件<br>${s.newFiles.map(f=>esc(f.name)).join('<br>')}</p>${s.excludedRows?.length?`<details class="note neutral mt"><summary>件数逆転の${s.excludedRows.length}行を除外（費用${yen(s.excludedRows.reduce((sum,r)=>sum+r.spend,0))}／応募${n(s.excludedRows.reduce((sum,r)=>sum+r.applications,0))}件）</summary>${s.excludedRows.map(r=>`<p class="help mt">${esc(r.source)}／${r.line}行目／${esc(r.ref||r.title)}：${esc(r.reason)}<br>表示${n(r.impressions)}／クリック${n(r.clicks)}／応募開始${n(r.starts)}／応募${n(r.applications)}／費用${yen(r.spend)}</p>`).join('')}</details>`:''}${s.earlier?`<div class="error mt">保存済みの終了日${s.oldEnd}より短い期間へ入れ替えます。</div>`:''}${s.oldFiles.length&&s.mode==='replace'?`<details class="mt"><summary>置き換える保存ファイル</summary>${s.oldFiles.map(f=>`<p class="help">${esc(f.name)}</p>`).join('')}</details>`:''}</div>`).join('')}<div class="note neutral mt">${plan.summaries.some(s=>s.mode==='replace')?'入れ替えは、この月の広告実績全体を更新します。複数ファイルが必要な月は、今回の全ファイルがそろっていることを確認してください。':'同じ集計期間の分割CSVを追加し、この月の実績としてまとめます。'}他の月は残します。</div><p class="help mt">応募後の確認実績は、新しい広告実績に対応する人数を再確認してください。以前の入力履歴は残ります。</p>${earlier?'<label class="mt"><input type="checkbox" name="earlier" required>短い集計期間へ入れ替えることを確認しました</label>':''}<div class="desk-import-confirm-actions mt"><button class="primary" type="submit" value="report">保存して実績を見る</button><button type="submit" value="setup">保存してデータ設定に戻る</button><button type="button" class="small ghost" data-action="close-modal">保存前の確認に戻る</button></div></form>`);}

function validateState(x){if(x?.version!==1||!Array.isArray(x.datasets)||!Array.isArray(x.groups)||!x.rules||!x.links||!x.overrides)throw Error('このサイトの設定バックアップではありません。');if(x.reportRange!==undefined&&!RP.monthsBetween(x.reportRange?.startMonth,x.reportRange?.endMonth).length)throw Error('実績の開始月・終了月を確認してください。');const seen=[];const ids=new Set();for(const d of x.datasets){if(typeof d.id!=='string'||ids.has(d.id)||!C.validDate(d.start)||!C.validDate(d.end)||d.start>d.end||!Array.isArray(d.rows))throw Error('期間データが正しくありません。');ids.add(d.id);const keys=new Set();for(const r of d.rows){if(typeof r.key!=='string'||!/^(ref:|url:|row:)/.test(r.key)||keys.has(r.key)||typeof r.title!=='string'||['impressions','clicks','applications','spend'].some(k=>typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0)||r.clicks>r.impressions||r.applications>r.clicks)throw Error('求人データが正しくありません。');keys.add(r.key);}C.assertNoOverlap(seen,d,k=>C.resolveKey(k,x.links));seen.push(d);}for(const k of ['clickThreshold','cvr','minApps','targetCPA','wasteSpend'])if(!Number.isFinite(x.rules[k])||x.rules[k]<0)throw Error('判断基準が正しくありません。');if(!(x.density>0)||!['all','pair','current'].includes(x.scope)||!['current','review','replenish'].includes(x.mode))throw Error('配分設定が正しくありません。');F.validateState(x);return x;}
document.addEventListener('click',e=>{const el=e.target.closest('button,a');if(!el)return;const d=el.dataset;if(d.reportMonth){selectReportMonth(d.reportMonth);return;}if(d.setupSection){view='setup';mobileNavOpen=false;render();revealSetupSection(d.setupSection);return;}if(d.helpView){$('#modal').close();view=d.helpView;page=0;query='';filter='all';onlyCurrent=true;mobileNavOpen=false;render();focusPage();return;}if(d.view){view=d.view;page=0;query='';filter='all';onlyCurrent=true;mobileNavOpen=false;render();focusPage();return;}if(d.detail)return detail(d.detail);if(d.sort){sortDir=sort===d.sort?-sortDir:-1;sort=d.sort;render();return;}if(d.mode){state.mode=d.mode;save();render();return;}if(d.editGroup)return editGroup(d.editGroup);if(d.mergeA)return askMerge(d.mergeA,d.mergeB);if(d.confirmA){state.links={...state.links,[d.confirmA]:d.confirmB};if(state.overrides[d.confirmA]&&!state.overrides[d.confirmB])state.overrides[d.confirmB]={...state.overrides[d.confirmA]};$('#modal').close();save();render();toast('継続案件として照合しました。');return;}if(d.rejectA){state.rejected.push(pairKey(d.rejectA,d.rejectB));save();matchPage=0;render();return;}if(d.unlink){state.links={...state.links};delete state.links[d.unlink];save();render();return;}if(d.deleteDataset){const x=state.datasets.find(x=>x.id===d.deleteDataset);openModal(`${modalHead('実績ファイルを削除する')}<div class="body"><p>${esc(x.name)}</p><p class="help mt">この実績ファイルを比較から外します。元のCSVは変更されません。</p><button class="primary mt" data-confirm-delete="${attr(x.id)}">このファイルを削除</button></div>`);return;}if(d.confirmDelete){state.datasets=state.datasets.filter(x=>x.id!==d.confirmDelete);if(state.selectedDatasetIds)state.selectedDatasetIds=state.selectedDatasetIds.filter(id=>id!==d.confirmDelete);$('#modal').close();save();render();return;}
 switch(d.action){case'toggle-desk-menu':mobileNavOpen=!mobileNavOpen;el.setAttribute('aria-expanded',String(mobileNavOpen));$('#desk-navigation')?.toggleAttribute('data-mobile-open',mobileNavOpen);break;case'job-case-settings':case'report-age-settings':{
  const isAge=d.action==='report-age-settings';
  const section=$(isAge?'.age-reference':'.case-settings');
  if(!section)break;
  const details=section.closest('details');
  if(details)details.open=true;
  section.scrollIntoView({block:'start'});
  section.querySelector(isAge?'.common-age-settings > summary':'#case-grouping-form select')?.focus({preventScroll:true});
  break;
 }case'find-branch':openBranchSearch();break;case'period-range':rangePickerOpen=true;render();document.querySelector('#report-range-form select')?.focus();break;case'period-single':case'period-compare':reportComparing=d.action==='period-compare';rangePickerOpen=false;delete state.reportRange;page=0;save();render();break;case'usage-guide':showUsageGuide();break;case'upload':startAdUpload();break;case'close-modal':$('#modal').close();break;case'prev':page=Math.max(0,page-1);render();break;case'next':page++;render();break;case'match-prev':matchPage=Math.max(0,matchPage-1);render();break;case'match-next':matchPage++;render();break;case'manual-merge':askMerge($('#manual-a').value,$('#manual-b').value);break;case'add-group':editGroup();break;case'cancel-import':pending=[];uploadMonth='';adImportPlan=null;render();break;case'commit-import':commitImport();break;case'backup':saveBackup();break;case'restore':$('#restore-input').value='';$('#restore-input').click();break;case'confirm-restore':if(restoreCandidate){root=restoreCandidate;state=W.activeData(root);restoreCandidate=null;resetTransient();save();$('#modal').close();view='overview';render();toast('バックアップを読み込みました。');}break;case'export-jobs':exportJobs();break;case'export-plan':exportPlan();break;}
});
document.addEventListener('change',async e=>{const el=e.target,d=el.dataset;try{if(el.id==='file-input'){await readFiles(el.files);return;}if(el.id==='monthly-import-mode'){importMode=el.value;return;}if(el.id==='exclude-count-anomalies'){excludeCountAnomalies=el.checked;return;}if(el.id==='restore-input'){const f=el.files[0];if(!f)return;restoreCandidate=W.validateRoot(await readBackup(f),validateState);openModal(`${modalHead('バックアップを読み込む')}<div class="body"><p>全会社・全支店のデータと設定を、選んだバックアップに置き換えます。</p><p class="help mt">${restoreCandidate.companies.length}社／${restoreCandidate.companies.reduce((s,c)=>s+c.branches.length,0)}支店</p><button class="primary mt" data-action="confirm-restore">置き換えて読み込む</button></div>`);return;}
 if(d.pending!==undefined){const p=pending[Number(d.pending)];if(d.pfield)p[d.pfield]=el.value;if(d.mapping)p.mapping[d.mapping]=Number(el.value);return;}
 if(d.group){const g=state.groups.find(g=>g.id===d.group);const v=el.value;if(v!==''&&(!Number.isFinite(Number(v))||Number(v)<0||!Number.isInteger(Number(v))))throw Error('０以上の整数を入力してください。');const next=v===''?'':Number(v);if(g[d.field]===next)return;g[d.field]=next;save();render();return;}
 if(d.assignment){state.overrides[d.assignment]={...state.overrides[d.assignment],group:el.value};save();render();return;}
 if(d.active){state.overrides[d.active]={...state.overrides[d.active],active:el.checked};save();render();return;}
 if(d.memo){state.overrides[d.memo]={...state.overrides[d.memo],memo:el.value};save();return;}
 if(d.rule){let v=Number(el.value);if(!Number.isFinite(v)||v<0||(['clickThreshold','minApps','targetCPA'].includes(d.rule)&&v<=0))throw Error('判断基準の値を確認してください。');if(['clickThreshold','minApps'].includes(d.rule)&&!Number.isInteger(v))throw Error('件数は整数で指定してください。');if(d.rule==='cvr'){if(v>100||v<=0)throw Error('応募率は０より大きく１００以下で入力してください。');v/=100;}if(state.rules[d.rule]===v)return;state.rules[d.rule]=v;save();render();return;}
 if(el.id==='report-month'){selectReportMonth(el.value);return;}if(el.id==='show-diff'){showDiff=el.checked;}else if(el.id==='only-current'){onlyCurrent=el.checked;page=0;}else if(el.id==='current'){state.current=el.value;state.followLatest=false;page=0;}else if(el.id==='previous'){state.previous=el.value;state.compareAuto=false;page=0;}else if(el.id==='scope')state.scope=el.value;else if(el.id==='filter'){filter=el.value;page=0;}else if(el.id==='status-filter'){statusFilter=el.value;page=0;}else if(el.id==='search'){if(query===el.value)return;query=el.value;page=0;}else if(el.id==='budget'){if(el.value!==''&&(!Number.isInteger(Number(el.value))||Number(el.value)<0))throw Error('予算は０以上の整数で入力してください。');if(state.budget===el.value)return;state.budget=el.value;}else if(el.id==='density'){if(!Number.isInteger(Number(el.value))||Number(el.value)<1)throw Error('目安は１以上の整数で入力してください。');if(state.density===Number(el.value))return;state.density=Number(el.value);}else if(el.id==='cap-density')state.capDensity=el.checked;else return;save();render();}catch(error){toast(error.message);}});
document.addEventListener('submit',event=>{
 if(event.target.id!=='monthly-ads-confirm')return;
 event.preventDefault();
 try{
  if(adImportScope!==W.scopeKey(root)||!adImportPlan)throw Error('保存先または取り込み内容が変わりました。再確認してください。');
  const month=adImportPlan.summaries.map(item=>item.month).sort().at(-1);
  M.applyAds(state,adImportPlan,{confirmEarlier:new FormData(event.target).has('earlier')});
  pending=[];uploadMonth='';adImportPlan=null;
  $('#modal').close();
  if(event.submitter?.value==='report'){
   view='campaigns';mobileNavOpen=false;selectReportMonth(month);focusPage();
  }else{
   view='setup';save();render();revealSetupSection('csv-setup');
  }
  toast(M.monthLabel(month)+'の広告実績を保存しました。');
 }catch(error){toast(error.message);}
});
document.addEventListener('close',event=>{if(event.target.id==='modal')adImportPlan=null;},true);
document.addEventListener('keydown',e=>{if(e.target.id==='search'&&e.key==='Enter'){query=e.target.value;page=0;render();}});
document.addEventListener('submit',e=>{if(e.target.id!=='group-form')return;e.preventDefault();const f=new FormData(e.target),id=e.target.dataset.id;const existing=state.groups.find(g=>g.id===id);const data={name:String(f.get('name')).trim(),purpose:String(f.get('purpose')).trim(),note:String(f.get('note')).trim()};if(!data.name||!data.purpose)return toast('キャンペーン名と目的を入力してください。');if(existing)Object.assign(existing,data);else state.groups.push({id,...data,priority:3,cap:'',manual:'',add:0});save();$('#modal').close();render();toast('キャンペーンを保存しました。');});
let restoreCandidate=null;
function captureLiveInput(el){const d=el.dataset,raw=el.value,num=Number(raw);if(el.type==='number'&&el.validity.badInput)return false;
 if(el.id==='search'){query=raw;page=0;return true;}
 if(el.id==='budget'){if(raw!==''&&(!Number.isInteger(num)||num<0))return false;state.budget=raw;return true;}
 if(el.id==='density'){if(raw===''||!Number.isInteger(num)||num<1)return false;state.density=num;return true;}
 if(d.group){if(raw!==''&&(!Number.isInteger(num)||num<0))return false;const g=state.groups.find(g=>g.id===d.group);if(!g)return false;g[d.field]=raw===''?'':num;return true;}
 if(d.rule){let value=num;if(raw===''||!Number.isFinite(value)||value<0)return false;if(['clickThreshold','minApps','targetCPA'].includes(d.rule)&&value<=0)return false;if(['clickThreshold','minApps'].includes(d.rule)&&!Number.isInteger(value))return false;if(d.rule==='cvr'){if(value<=0||value>100)return false;value/=100;}state.rules[d.rule]=value;return true;}
 return false;
}
let inputTimer;
document.addEventListener('input',e=>{const el=e.target,d=el.dataset;if(el.type==='file')return;
 if(d.pending!==undefined){const p=pending[Number(d.pending)];if(!p)return;if(d.pfield)p[d.pfield]=el.value;if(d.mapping)p.mapping[d.mapping]=Number(el.value);return;}
 if(d.memo){state.overrides[d.memo]={...state.overrides[d.memo],memo:el.value};save();return;}
 const handles=['search','budget','density'].includes(el.id)||d.group||d.rule;if(!handles||!captureLiveInput(el))return;
 if(el.id!=='search')save();clearTimeout(inputTimer);const id=el.id,key=d.group,field=d.field,rule=d.rule;
 inputTimer=setTimeout(()=>{if(!el.isConnected)return;const focused=document.activeElement===el;let pos=null;try{pos=el.selectionStart;}catch{}render();const next=id?document.getElementById(id):key?document.querySelector('[data-group="'+CSS.escape(key)+'"][data-field="'+field+'"]'):rule?document.querySelector('[data-rule="'+rule+'"]'):null;if(focused&&next){next.focus({preventScroll:true});if(pos!==null)try{next.setSelectionRange(pos,pos);}catch{}}},300);
});
let contextDraftSaveTimer;
function captureContextDraft(event){const form=event.target.closest('#context-form');if(!form||form.dataset.contextScope!==W.scopeKey(root))return;const f=new FormData(form);state.context={name:String(f.get('analysisName')),goalType:String(f.get('goalType')),goal:String(f.get('goal')),background:String(f.get('background')),referral:String(f.get('referral')),allocationMode:String(f.get('allocationMode'))};clearTimeout(contextDraftSaveTimer);contextDraftSaveTimer=setTimeout(save,350);}
document.addEventListener('input',captureContextDraft);
document.addEventListener('change',captureContextDraft);
document.addEventListener('click',e=>{const el=e.target.closest('button');if(!el)return;const d=el.dataset;if(d.reviewFilter){view='jobs';state.jobFilters={};filter=d.reviewFilter;statusFilter='active';onlyCurrent=true;query='';page=0;render();window.scrollTo(0,0);}else if(d.action==='clear-filters'){query='';filter='all';statusFilter='all';onlyCurrent=true;state.jobFilters={};page=0;render();}});
document.addEventListener('click',e=>{const el=e.target.closest('button');if(!el)return;const d=el.dataset;if(d.deleteBranch!==undefined){openBranchRemoval(d.branchCompany,d.deleteBranch);return;}if(d.switchCompany){switchWorkspace(d.switchCompany,d.switchBranch);return;}if(d.action==='add-company')editWorkspace('company');else if(d.action==='add-branch')editWorkspace('branch');else if(d.action==='rename-company')editWorkspace('rename-company');else if(d.action==='rename-branch')editWorkspace('rename-branch');else if(d.action==='select-all-data'){state.selectedDatasetIds=null;matchPage=0;save();render();}else if(d.action==='select-no-data'){state.selectedDatasetIds=[];matchPage=0;save();render();}});
document.addEventListener('change',e=>{const el=e.target;if(el.id==='company-picker'){switchWorkspace(el.value,'');return;}if(el.id==='branch-picker'){switchWorkspace(root.activeCompany,el.value);return;}if(el.dataset.analysisDataset){try{W.selectDataset(state,el.dataset.analysisDataset,el.checked);matchPage=0;save();render();}catch(error){toast(error.message);}}});
document.addEventListener('submit',e=>{if(e.target.id==='context-form'){e.preventDefault();const f=new FormData(e.target);state.context={name:String(f.get('analysisName')).trim()||'今回の分析',goalType:String(f.get('goalType')),goal:String(f.get('goal')).trim(),background:String(f.get('background')).trim(),referral:String(f.get('referral')).trim(),allocationMode:String(f.get('allocationMode'))};save();render();toast('この会社・支店の目的と背景を保存しました。');return;}if(e.target.id!=='workspace-form')return;e.preventDefault();try{if(pending.length||importBusy)throw Error('CSVの取り込みを完了するか、取り消してから追加してください。');const f=new FormData(e.target),kind=e.target.dataset.kind,name=String(f.get('workspaceName')).trim();if(!name)throw Error('名前を入力してください。');if(kind==='company')state=W.addCompany(root,{id:uid(),branchId:uid(),name,branchName:String(f.get('branchName')||'支店指定なし')});else if(kind==='branch')state=W.addBranch(root,{id:uid(),name});else if(kind==='rename-company'){if(root.companies.some(c=>c.id!==root.activeCompany&&c.name===name))throw Error('同じ会社名が登録されています。');W.selectedCompany(root).name=name;}else if(kind==='rename-branch'){const c=W.selectedCompany(root);if(c.branches.some(b=>b.id!==root.activeBranch&&b.name===name))throw Error('同じ支店名が登録されています。');W.selectedBranch(root).name=name;}resetTransient();save();$('#modal').close();view='setup';render();toast(kind.startsWith('rename')?'名前を保存しました。':'空の作業枠を追加しました。');}catch(error){toast(error.message);}});

async function init(){try{const stored=await readRoot();if(stored){root=W.validateRoot(stored,validateState);}else{let previous=null;try{previous=localStorage.getItem(STORE);}catch{}if(previous){root=W.migrateLegacy(validateState(JSON.parse(previous)));}else{root=W.emptyRoot();view='setup';}}
 state=W.activeData(root);if(!state.datasets.length)view='setup';pickDates();render();save();}catch(e){$('#app').innerHTML=`<div class="content"><div class="error">${esc(e.message)}<br>保存済みの内容を保護するため、自動で上書きしていません。</div><button class="mt" onclick="location.reload()">再読み込み</button></div>`;}}
const hooks={
 state:()=>state,root:()=>root,datasets,reportPeriods,evalIds,entities:es,place:currentPlace,uid,startAdUpload,reviewAds,startApplicantUpload:MU.startApplicants,previewApplicants:MU.beginApplicants,
 save,render,rulesPanel,badge,delta,download,revealSetupSection,modal:openModal,modalHead,
 closeModal:()=>{const el=$('#modal');if(el.open)el.close();},toast,
 scope:()=>W.scopeKey(root),hasPending:hasPendingImports,setBusy:value=>{importBusy=value;},
 page:()=>page,setPage:value=>{page=value;},view:()=>view,latestPaidOnly,
 sort:(key,dir)=>{sort=key;sortDir=dir;page=0;render();},
 navigate:key=>{view=key;query='';filter='all';statusFilter='all';page=0;mobileNavOpen=false;render();focusPage();}
};
SU.configure(hooks);SU.installEvents();
MU.configure(hooks);MU.installEvents();
F.configure({...hooks,monthPeriod:monthlyPeriod,monthDataset:id=>[...(monthCache?.periods.values()||[])].find(dataset=>dataset?.id===id),entities:()=>monthViews.has(view)?reportEntities():es()});
PU.configure({...hooks,monthPeriod:monthlyPeriod,unappliedReview:F.unappliedReview,summarizeRows:F.summarizeRows,metricValue:F.metricValue,metricNote:F.routeMetricNote,sharedCampaignNames:F.jobReportCampaignNames});PU.installEvents();
O.configure({...hooks,summarizeRows:F.summarizeRows,planBudget:F.planBudget});
O.installEvents();
F.installEvents();
F.installReportEvents();
function reportSnapshots(options,activeReport,tableReport,detached=false,groupBy='saved'){
 const snapshots={};
 if(options.campaigns||options.funnel||options.applicantMeeting||activeReport==='campaigns'||tableReport==='campaigns')snapshots.campaigns=F.campaignReportSnapshot();
 if(options.jobs||activeReport==='jobs'||tableReport==='jobs'){
  const settings=view==='jobs'?jobOptions():rememberedJobOptions.get(W.scopeKey(root))||{...jobOptions(),query:'',filter:'all',statusFilter:'all',page:0};
  const paid=latestPaidOnly()&&!exportPeriods;
  snapshots.jobs=F.jobReportSnapshot(reportEntities(),{...settings,latestPaidOnly:paid},{includeTable:tableReport==='jobs',allDetails:detached||paid,groupBy:groupBy==='pivot'?'saved':groupBy});
 }
 if(options.pivot||activeReport==='pivot'||tableReport==='pivot')snapshots.pivot=PU.reportSnapshot({includeTable:tableReport==='pivot',detached});
 return snapshots;
}
function withExportPeriods(periods,read){
 const previous=exportPeriods;
 exportPeriods=periods;
 try{return read();}
 finally{exportPeriods=previous;}
}
function snapshotsForPeriods(periods,options,activeReport,tableReport,groupBy){
 return withExportPeriods(periods,()=>reportSnapshots(options,activeReport,tableReport,true,groupBy));
}
const unappliedReportForPeriod=current=>withExportPeriods({current,previous:null},()=>PU.unappliedReport(current));
const inRangeJobLinesForPeriod=current=>withExportPeriods({current,previous:null},F.inRangeJobLines);
ReportExport.configure({...hooks,reportMonths,monthPeriod:monthlyPeriod,snapshotsForPeriods,reportSnapshots,unappliedReport:unappliedReportForPeriod,inRangeJobLines:inRangeJobLinesForPeriod,summarizeRows:F.summarizeRows,sharedCampaignNames:F.sharedCampaignNames,sharedCampaignLabel:F.sharedCampaignLabel});
ReportExport.installEvents();
init();
