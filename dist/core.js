export const VERSION=1;
export const norm=s=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
export const clean=s=>String(s??'').normalize('NFKC').replace(/\s+/g,' ').trim();
export const fields={title:['求人','求人名','職種名','jobtitle','title'],campaign:['キャンペーン','キャンペーン名','campaign'],company:['企業名','会社名','company'],ref:['参照番号','求人id','求人番号','reference','jobid'],url:['求人url','url','joburl'],pref:['都道府県','prefecture'],city:['市区町村','勤務地','city'],occupation:['職種','occupation'],employment:['雇用形態','employmenttype','employment type'],category:['カテゴリー','カテゴリ','category'],status:['求人のステータス','掲載状況','ステータス','status'],impressions:['表示回数','インプレッション数','impressions'],clicks:['クリック数','clicks'],starts:['応募開始数','applicationstarts','starts'],applications:['応募数','応募完了数','applications'],spend:['費用','消化金額','広告費','cost','spend']};
export const required=['title','impressions','clicks','applications','spend'];
export function csvParse(text){
 text=String(text).replace(/^\uFEFF/,'');
 const first=text.split(/\r?\n/)[0]||'';
 const separator=['\t',',',';'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
 const rows=[];let row=[],v='',quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++;}else if(quoted||!v)quoted=!quoted;else v+=ch;}
  else if(ch===separator&&!quoted){row.push(v);v='';}
  else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(v);if(row.some(x=>x!==''))rows.push(row);row=[];v='';}
  else v+=ch;
 }
 if(quoted)throw Error('CSVの引用符が閉じていません。');
 row.push(v);if(row.some(x=>x!==''))rows.push(row);
 if(rows.length<2)throw Error('見出しと求人データが必要です。');
 return {headers:rows[0].map(x=>x.trim()),rows:rows.slice(1)};
}
export function detectMapping(headers){const out={};for(const [k,aliases] of Object.entries(fields)){const i=headers.findIndex(h=>aliases.some(a=>norm(a)===norm(h)));if(i>=0)out[k]=i;}return out;}
export function categoryIds(value){
 const tokens=[...new Set(String(value??'').normalize('NFKC').split(/[,;\n]/).map(v=>v.trim()).filter(Boolean))],numeric=tokens.filter(v=>/^\d+$/.test(v)),alphanumeric=tokens.filter(v=>/^[a-z0-9_-]+$/i.test(v)&&/[a-z]/i.test(v)),other=tokens.filter(v=>!numeric.includes(v)&&!alphanumeric.includes(v));
 return {workId:numeric.length===1?numeric[0]:'',jobId:alphanumeric.length===1?alphanumeric[0]:'',workStatus:numeric.length===1?'known':numeric.length>1?'ambiguous':tokens.length?'unparsed':'missing',jobStatus:alphanumeric.length===1?'known':alphanumeric.length>1?'ambiguous':tokens.length?'unparsed':'missing',numeric,alphanumeric,other,raw:String(value??'')};
}
export const categoryJobId=row=>categoryIds(row.category).jobId;
export function canonicalUrl(s){try{const u=new URL(s);return /^https?:$/.test(u.protocol)?u.origin.toLowerCase()+u.pathname.replace(/\/$/,''):'';}catch{return '';}}
export function number(s,label,line){const str=String(s??'').trim().replace(/[,，¥￥\s]/g,'');if(!str||str==='-'||str==='—')throw Error(`${line}行目の${label}が空欄です。ゼロの場合は０を入れてください。`);const n=Number(str);if(!Number.isFinite(n)||n<0)throw Error(`${line}行目の${label}が数値ではありません。`);if(label!=='spend'&&!Number.isInteger(n))throw Error(`${line}行目の${label}は整数で指定してください。`);return n;}
export function guessDates(name){const m=String(name).match(/(20\d{2})[-_]?([01]\d)[-_]?([0-3]\d)[^\d]*(20\d{2})[-_]?([01]\d)[-_]?([0-3]\d)/);return m?{start:`${m[1]}-${m[2]}-${m[3]}`,end:`${m[4]}-${m[5]}-${m[6]}`}:{start:'',end:''};}
export function validDate(d){return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;}
export function shiftDate(date,days){
 const day=new Date(date+'T00:00:00Z');
 day.setUTCDate(day.getUTCDate()+days);
 return day.toISOString().slice(0,10);
}
export function makeDataset({csv,name,start,end,id,mapping,excludeZeroCostAnomalies=true,excludeCountAnomalies=false}){
 if(!validDate(start)||!validDate(end)||start>end)throw Error('対象期間を正しい開始日・終了日で指定してください。');
 const p=csvParse(csv),map=mapping||detectMapping(p.headers);
 const missing=required.filter(k=>map[k]===undefined||map[k]<0);
 if(missing.length)throw Error('必須列を指定してください：'+missing.join('・'));
 if(new Set(required.map(k=>map[k])).size!==required.length)throw Error('必須列に同じ列を重複指定できません。');
 const seen=new Set(),warnings=[],excludedRows=[];
 const rows=p.rows.map((r,i)=>{
  const x={};for(const k of Object.keys(fields))x[k]=map[k]===undefined||map[k]<0?'':String(r[map[k]]??'').trim();
  if(!x.title)throw Error(`${i+2}行目の求人名がありません。`);
  for(const k of ['impressions','clicks','applications','spend'])x[k]=number(x[k],k,i+2);
  x.starts=map.starts===undefined||map.starts<0||x.starts===''?null:number(x.starts,'starts',i+2);
  const problems=[];
  if(x.clicks>x.impressions)problems.push('クリック数が表示回数を上回る');
  if(x.applications>x.clicks)problems.push('応募数がクリック数を上回る');
  if(x.starts!==null&&x.starts>x.clicks)problems.push('応募開始数がクリック数を上回る');
  if(x.starts!==null&&x.applications>x.starts)problems.push('応募数が応募開始数を上回る');
  if(problems.length){if(excludeCountAnomalies||excludeZeroCostAnomalies&&x.spend===0){excludedRows.push({source:name,line:i+2,title:x.title,ref:x.ref,campaign:clean(x.campaign)||'キャンペーン未設定',reason:problems.join('／'),impressions:x.impressions,clicks:x.clicks,starts:x.starts,applications:x.applications,spend:x.spend});return null;}throw Error(`${i+2}行目：${problems.join('／')}。列の対応と件数を確認するか、件数が逆転する行の除外を選んでください。`);}
  const c=norm(x.company)||'unknown';x.key=x.ref?'ref:'+c+':'+norm(x.ref):canonicalUrl(x.url)?'url:'+canonicalUrl(x.url):'row:'+id+':'+i;
  x.campaign=clean(x.campaign)||'キャンペーン未設定';
  if(seen.has(x.key))throw Error(`${i+2}行目に参照番号・URLが重複しています。重複行を確認してください。`);seen.add(x.key);
  if(!x.ref&&!canonicalUrl(x.url))warnings.push(`${i+2}行目：識別番号・URLなし。手動照合が必要です。`);
  return x;
 });
 return {id,name,start,end,rows:rows.filter(Boolean),warnings,excludedRows,sourceRowCount:p.rows.length};
}
export function overlaps(a,b){return a.start<=b.end&&b.start<=a.end;}
export function assertNoOverlap(datasets,newData,resolve=k=>k){
 const keys=new Set(newData.rows.map(r=>resolve(r.key)));
 for(const d of datasets)if(overlaps(d,newData)&&d.rows.some(r=>keys.has(resolve(r.key))))throw Error(`「${d.name}」と同じ求人の集計期間が重なっています。二重集計を防ぐため、既存ファイルを削除してから取り込んでください。`);
}
export function resolveKey(k,links={}){const seen=new Set();while(links[k]&&!seen.has(k)){seen.add(k);k=links[k];}return k;}
export function mergeAllowed(a,b,datasets,links={}){
 a=resolveKey(a,links);b=resolveKey(b,links);if(a===b)return false;
 const ra=[],rb=[];for(const d of datasets)for(const r of d.rows){const k=resolveKey(r.key,links);if(k===a)ra.push(d);if(k===b)rb.push(d);}
 return !ra.some(x=>rb.some(y=>overlaps(x,y)));
}
export function totals(rows){
 let impressions=0,clicks=0,applications=0,spend=0,starts=rows.length?0:null;
 for(const row of rows){
  impressions+=row.impressions;clicks+=row.clicks;applications+=row.applications;spend+=row.spend;
  if(starts!==null)starts=Number.isFinite(row.starts)?starts+row.starts:null;
 }
 return metrics({impressions,clicks,applications,spend,starts});
}
export function metrics(x){const starts=Number.isFinite(x.starts)?x.starts:null;return {...x,starts,ctr:x.impressions?x.clicks/x.impressions:null,cpi:x.impressions?x.spend/x.impressions:null,cpc:x.clicks?x.spend/x.clicks:null,asr:starts!==null&&x.clicks?starts/x.clicks:null,completion:starts?x.applications/starts:null,cpas:starts?x.spend/starts:null,cvr:x.clicks?x.applications/x.clicks:null,cpa:x.applications?x.spend/x.applications:null};}
export function entities(datasets,links={}){
 const out=new Map();for(const d of [...datasets].sort((a,b)=>a.end.localeCompare(b.end)||a.start.localeCompare(b.start)))for(const r of d.rows){const k=resolveKey(r.key,links);if(!out.has(k))out.set(k,{key:k,history:[],latest:r,periods:new Set()});const x=out.get(k);x.history.push({...r,datasetId:d.id,start:d.start,end:d.end});x.latest=r;x.periods.add(d.id);}return [...out.values()];
}
export function periodMetrics(entity,ids){return totals(entity.history.filter(r=>ids.includes(r.datasetId)));}
export function displayPeriodMetrics(entity,id){const rows=entity.history.filter(r=>r.datasetId===id);if(rows.length)return {...totals(rows),available:true};return {impressions:null,clicks:null,starts:null,applications:null,spend:null,ctr:null,cpi:null,cpc:null,asr:null,completion:null,cpas:null,cvr:null,cpa:null,available:false};}
export function normalizedTitle(s){return norm(s).replace(/\d{1,2}月\d{1,2}日/g,'').replace(/\d{1,2}月/g,'').replace(/\d{1,2}日/g,'').replace(/[【】「」()（）・!！、。,，/]/g,'');}
export function titleSimilarity(a,b){a=normalizedTitle(a);b=normalizedTitle(b);if(a===b)return 1;const grams=s=>new Set(Array.from({length:Math.max(0,s.length-1)},(_,i)=>s.slice(i,i+2)));const aa=grams(a),bb=grams(b);if(!aa.size||!bb.size)return 0;let n=0;for(const g of aa)if(bb.has(g))n++;return 2*n/(aa.size+bb.size);}
export function suggestions(list,datasets,links={}){
 const out=[];for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
  const a=list[i],b=list[j],x=a.latest,y=b.latest;
  if(norm(x.company)!==norm(y.company)||!x.pref||norm(x.pref)!==norm(y.pref)||norm(x.city)!==norm(y.city))continue;
  const score=titleSimilarity(x.title,y.title);const urlSame=canonicalUrl(x.url)&&canonicalUrl(x.url)===canonicalUrl(y.url);
  if((score>=.68||urlSame)&&mergeAllowed(a.key,b.key,datasets,links))out.push({a:a.key,b:b.key,score:urlSame?1:score,reason:urlSame?'求人URLが同じ':'企業・勤務地が同じ／名称が類似'});
 }return out.sort((a,b)=>b.score-a.score);
}
export function classify(m,rules){
 if(m.applications===0&&m.clicks>=rules.clickThreshold&&m.spend>=rules.wasteSpend)return {id:'review',label:'構成見直し候補',reason:`${m.clicks}クリック・応募０件。費用が確認基準以上。`};
 if(m.applications>0&&m.clicks>=rules.clickThreshold&&m.cvr!==null&&m.cvr<rules.cvr)return {id:'review',label:'構成見直し候補',reason:`${m.clicks}クリックに対する応募率が基準を下回る。`};
 if(m.applications>=rules.minApps&&m.cpa!==null&&m.cpa<=rules.targetCPA)return {id:'good',label:'増額検討',reason:`応募${m.applications}件。応募単価が比較基準以下。`};
 if(m.applications>=rules.minApps&&m.cpa>rules.targetCPA)return {id:'review',label:'構成見直し候補',reason:`応募${m.applications}件。応募単価が比較基準を上回る。`};
 return {id:'watch',label:'追加検証・様子見',reason:m.applications?`応募${m.applications}件。継続性を判断する件数が不足。`:`${m.clicks}クリック・応募０件。確認基準未満。`};
}
export function isActive(entity,overrides={}){const v=overrides[entity.key]?.active;if(typeof v==='boolean')return v;return /^(募集中|公開中|active|open)$/i.test(entity.latest.status);}
export function groupId(row){return 'source:'+norm(row.campaign);}
export function priorityWeight(value=3){const priority=Number(value);if(!Number.isInteger(priority)||priority<1||priority>5)throw Error('優先度は１〜５の整数で入力してください。');return 6-priority;}
export function priorityLabel(value){return value+'：'+({1:'最も高い',2:'高め',3:'標準',4:'低め',5:'最も低い'}[value]||'未設定');}
export function allocation({budget,groups,target=3000,useDensityCap=false,useEfficiency=true,useJobCount=false}){
 if(!Number.isFinite(budget)||budget<0||!Number.isInteger(budget))throw Error('月額予算は０以上の整数で入力してください。');
 if(!Number.isFinite(target)||target<=0)throw Error('１求人あたりの目安は１以上で入力してください。');
 const work=groups.map(g=>{
  const count=g.count||0,cap=Math.floor(Math.min(useDensityCap?count*target:Infinity,g.cap===null||g.cap===undefined||g.cap===''?Infinity:Number(g.cap)));
  if(!(cap>=0))throw Error('配分上限は０以上の数値で入力してください。');
  const priority=Number(g.priority??3),priorityScore=priorityWeight(priority);
  const factor=useEfficiency&&g.metrics?.applications>=g.minApps&&g.metrics?.cpa>0&&g.targetCPA>0?Math.max(.5,Math.min(1.5,g.targetCPA/g.metrics.cpa)):1;
  const locked=g.manual!==null&&g.manual!==undefined&&g.manual!=='';
  const amount=locked?Number(g.manual):0;
  if(!Number.isInteger(amount)||amount<0)throw Error('固定予算は０以上の整数で入力してください。');
  if(amount>cap||(!count&&amount))throw Error(`「${g.name}」の固定予算が上限・対象求人数と合いません。`);
  return {...g,cap,count,factor,priorityScore,weight:(useJobCount?count:1)*priorityScore*factor,locked,amount};
 });
 let remaining=budget-work.reduce((s,g)=>s+g.amount,0);if(remaining<0)throw Error('固定予算の合計が総予算を超えています。');
 let pool=work.filter(g=>!g.locked&&g.count&&g.cap>0);
 while(remaining>0&&pool.length){
  const weight=pool.reduce((s,g)=>s+g.weight,0);const full=pool.filter(g=>remaining*g.weight/weight>=g.cap-g.amount);
  if(full.length){for(const g of full){const add=g.cap-g.amount;g.amount+=add;remaining-=add;}pool=pool.filter(g=>!full.includes(g));}
  else{const shares=pool.map(g=>({g,value:remaining*g.weight/weight}));let used=0;for(const x of shares){const n=Math.floor(x.value);x.g.amount+=n;used+=n;}
   let rest=remaining-used;for(const x of shares.sort((a,b)=>(b.value%1)-(a.value%1))){if(rest&&x.g.amount<x.g.cap){x.g.amount++;rest--;}}
   remaining=rest;break;
  }
 }
 return {groups:work,reserve:remaining,allocated:budget-remaining,budget};
}
export function csvExport(rows){const cell=x=>{let s=String(x??'');if(!(typeof x==='number'&&Number.isFinite(x))&&/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return '\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n');}
export function dayCount(d){return Math.round((Date.parse(d.end+'T00:00:00Z')-Date.parse(d.start+'T00:00:00Z'))/86400000)+1;}
