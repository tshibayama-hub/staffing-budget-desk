import * as R from './reports.js?v=a101a13b47c5a2b6';

export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const columns=[['label','名前','text'],...R.metricColumns];
export function applicationLegend(cases=false,history=false,repeat=false){
 const colors=Object.values(R.applicationAppearances).filter(item=>item.label);
 const ages=colors.map(({key,label})=>`<span class="color-key color-key-${key}">${label}</span>`).join('');
 const trends=history?Object.entries(R.noApplicationLabels).map(([key,label])=>`<span class="color-key ${key}" title="${R.noApplicationNote}">${label}</span>`).join(''):'';
 return `<div class="report-color-legend" tabindex="0" aria-label="表の色分け">${cases?'<span class="color-key color-key-case">小計</span>':''}${ages}${trends}${repeat?'<span class="color-key color-key-repeat">前月・前々月ともに応募あり</span>':''}</div>`;
}
export function noApplicationStatus(status){
 const label=R.noApplicationLabels[status];
 return label?`<span class="paid-application-status ${status}" title="${R.noApplicationNote}">${label}</span>`:'';
}
export function postingLink(url){return url?`<a class="posting-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(url)}">求人を開く</a>`:'';}
export function applicationStatus(values){const appearance=R.applicationAppearance(values);return appearance.label?`<span class="application-status ${appearance.className}">${appearance.label}</span>`:'';}
export function describeFilters(filters,columns=R.allColumns){
 return Object.entries(filters||{}).flatMap(([key,rule])=>{const column=columns.find(item=>item[0]===key);if(!column)return [];const format=value=>column[2]==='percent'?(Number(value)*100)+'％':String(value),parts=[];
  if(Array.isArray(rule.values))parts.push('選択値：'+rule.values.map(value=>String(value).slice(String(value).indexOf(':')+1)).join('・'));
  if(rule.query)parts.push('含む：'+rule.query);if(rule.exclude)parts.push('除く：'+rule.exclude);
  if(rule.min!==''&&rule.min!==undefined)parts.push(format(rule.min)+'以上');if(rule.max!==''&&rule.max!==undefined)parts.push(format(rule.max)+'以下');
  if(rule.presence&&rule.presence!=='all')parts.push(rule.presence==='missing'?'未算出のみ':'記録あり');return parts.length?[column[1]+'：'+parts.join('／')]:[];});
}
export function metricLabel(label){const match=label.match(/^(.*?)（(.*)）$/);return '<span class="metric-name">'+esc(match?match[1]:label)+'</span>'+(match?'<span class="metric-basis">'+esc(match[2])+'</span>':'');}
export function delta(a,b,kind='num',low=false){
 if(!Number.isFinite(a)||!Number.isFinite(b))return '';
 const difference=a-b;if(!difference)return '<div class="delta" title="比較期間と同じ">差なし</div>';
 const magnitude=Math.abs(difference),value=kind==='pct'?(magnitude*100).toFixed(2)+'pt':kind==='yen'?(magnitude<0.05?'１円未満':'¥'+magnitude.toLocaleString('ja-JP',{maximumFractionDigits:1})):magnitude.toLocaleString('ja-JP',{maximumFractionDigits:0});
 return `<div class="delta ${(difference>0)!==low?'up':'down'}" title="比較期間との差">${difference>0?'＋':'−'}${value}</div>`;
}
export function renderKeepingScroll(hooks,selector,{resetTop=false}={}){
 const before=typeof document==='undefined'?null:document.querySelector(selector),left=before?.scrollLeft||0,top=resetTop?0:before?.scrollTop||0;
 hooks.render();const after=typeof document==='undefined'?null:document.querySelector(selector);
 if(after){after.scrollLeft=left;after.scrollTop=top;}
}
export function validateFilters(filters,allowed=R.metricColumns){
 if(!filters||typeof filters!=='object'||Array.isArray(filters))throw Error('列の絞り込み条件を確認してください。');
 for(const [key,rule]of Object.entries(filters)){
  const column=allowed.find(c=>c[0]===key);if(!column||!rule||typeof rule!=='object'||Array.isArray(rule))throw Error('絞り込む項目を確認してください。');
  if(rule.presence!==undefined&&!['all','present','missing'].includes(rule.presence))throw Error('記録の有無を確認してください。');
  for(const field of ['query','exclude'])if(rule[field]!==undefined&&(typeof rule[field]!=='string'||rule[field].length>500))throw Error('絞り込む文字を確認してください。');
  for(const field of ['min','max'])if(rule[field]!==undefined&&rule[field]!==''&&(typeof rule[field]!=='number'||!Number.isFinite(rule[field])||rule[field]<0))throw Error('範囲は０以上の数値で入力してください。');
  if(rule.min!==''&&rule.min!==undefined&&rule.max!==''&&rule.max!==undefined&&rule.min>rule.max)throw Error('下限が上限を超えています。');
 }
 return filters;
}
export function header(kind,[key,label,type],settings,{filter=true}={}){
 const active=settings.sort===key,filtered=!!settings.filters?.[key];
 return `<th data-metric="${key}" class="${type==='text'?'':'num'}" ${active?'aria-sort="'+(settings.direction<0?'descending':'ascending')+'"':''}><div class="column-heading"><button class="ghost small" data-report-kind="${kind}" data-report-sort="${key}" aria-label="${esc(label)}で並べ替え">${metricLabel(label)}${active?(settings.direction<0?' ↓':' ↑'):''}</button>${filter?`<button class="column-filter ${filtered?'on':''}" data-report-kind="${kind}" data-report-column="${key}" aria-label="${esc(label)}の絞り込み">⌄</button>`:''}</div></th>`;
}
export function sortControls(kind,settings,label='並べ替え'){
 return `<label class="stack">${label}<select data-report-kind="${kind}" data-report-setting="sort" aria-label="${kind==='pivot'?'項目別集計':'キャンペーン別'}の並べ替え項目">${columns.map(([key,text])=>`<option value="${key}" ${settings.sort===key?'selected':''}>${text}</option>`).join('')}</select></label><label class="stack">順序<select data-report-kind="${kind}" data-report-setting="direction" aria-label="${kind==='pivot'?'項目別集計':'キャンペーン別'}の並べ替え順序"><option value="-1" ${settings.direction===-1?'selected':''}>降順（大きい順）</option><option value="1" ${settings.direction===1?'selected':''}>昇順（小さい順）</option></select></label>`;
}
export function filterDialog(kind,column,rule,scope,modalHead,help=''){
 const [key,label,type]=column,numeric=type!=='text',value=v=>v===undefined||v===''?'':type==='percent'?Number((v*100).toFixed(8)):v;
 return `${modalHead(label+'の並べ替え・絞り込み')}<div class="body flex wrap"><button class="small" data-report-kind="${kind}" data-report-sort="${key}" data-direction="1">昇順にする</button><button class="small" data-report-kind="${kind}" data-report-sort="${key}" data-direction="-1">降順にする</button></div><form id="report-filter-form" class="body" data-kind="${kind}" data-key="${key}" data-scope="${esc(scope)}">${help?'<p class="help mb">'+esc(help)+'</p>':''}${numeric?`<div class="grid2"><label class="stack">以上${type==='percent'?'（％）':''}<input name="min" type="number" min="0" step="any" value="${esc(value(rule.min))}"></label><label class="stack">以下${type==='percent'?'（％）':''}<input name="max" type="number" min="0" step="any" value="${esc(value(rule.max))}"></label></div><p class="help mt">同じ値だけに絞る場合は、以上・以下に同じ数値を入力します。</p>`:`<label class="stack">含むキーワード<input name="query" maxlength="500" value="${esc(rule.query||'')}"></label><label class="stack mt">除くキーワード<input name="exclude" maxlength="500" value="${esc(rule.exclude||'')}"></label>`}<label class="stack mt">記録の有無<select name="presence">${[['all','すべて'],['present','記録・算出値あり'],['missing','記録なし・未算出のみ']].map(([key,text])=>`<option value="${key}" ${(rule.presence||'all')===key?'selected':''}>${text}</option>`).join('')}</select></label><div class="flex wrap mt"><button class="primary">この列の条件を適用</button><button type="button" data-report-kind="${kind}" data-report-remove="${key}">この列の条件を解除</button></div></form>`;
}
export function readFilter(form,column){
 const f=new FormData(form),rule={presence:String(f.get('presence')||'all')};
 if(column[2]==='text'){rule.query=String(f.get('query')||'').trim();rule.exclude=String(f.get('exclude')||'').trim();}
 else for(const field of ['min','max']){const raw=String(f.get(field)||'');rule[field]=raw===''?'':Number(raw)/(column[2]==='percent'?100:1);}
 validateFilters({[column[0]]:rule},[column]);
 return rule.presence==='all'&&!rule.query&&!rule.exclude&&['min','max'].every(field=>rule[field]===undefined||rule[field]==='')?null:rule;
}
export function chips(kind,filters,cols=columns){
 const entries=Object.entries(filters);return entries.length?`<div class="filter-chips">${entries.map(([key,rule])=>{const column=cols.find(c=>c[0]===key);if(!column)return '';const format=v=>column[2]==='percent'?(v*100).toLocaleString('ja-JP')+'％':v.toLocaleString('ja-JP'),parts=[rule.query&&'含む '+rule.query,rule.exclude&&'除く '+rule.exclude,rule.min!==undefined&&rule.min!==''&&format(rule.min)+'以上',rule.max!==undefined&&rule.max!==''&&format(rule.max)+'以下',rule.presence==='missing'&&'未算出のみ',rule.presence==='present'&&'記録あり'].filter(Boolean);return `<span class="chip">${esc(column[1])}：${esc(parts.join('／'))}<button class="ghost small" data-report-kind="${kind}" data-report-remove="${key}" aria-label="${esc(column[1])}の条件を解除">×</button></span>`;}).join('')}</div>`:'';
}
