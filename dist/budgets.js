import {norm,csvParse,validDate} from './core.js?v=a101a13b47c5a2b6';

export const budgetKinds={unknown:'種類未確認',monthly:'月額',daily:'日額',total:'期間総額'};
const missing=v=>v===null||v===undefined||String(v).trim()===''||/^[-—−]$/.test(String(v).trim());
export function money(value,{negative=false}={}){
 if(missing(value))return null;
 const s=String(value).normalize('NFKC').replace(/[¥￥円,\s]/g,'');
 if(!/^-?\d+(?:\.\d+)?$/.test(s))throw Error('金額を確認してください：'+String(value).slice(0,40));
 const n=Number(s);if(!Number.isFinite(n)||Math.abs(n)>1e12||!negative&&n<0)throw Error('金額は０以上の数値で指定してください。');return n;
}
function codes(name){return [...String(name).normalize('NFKC').matchAll(/求人ID[-ー－]([^】\]\s]+)/gi)].map(m=>norm(m[1]));}
export function campaignKey(name){const c=codes(name);return c.length===1?'code:'+c[0]:'name:'+norm(name);}
export function matchBudgetCampaign(name,campaigns){
 const exact=[...new Set(campaigns)].filter(c=>norm(c)===norm(name));if(exact.length===1)return {target:exact[0],method:'キャンペーン名一致'};
 const cs=codes(name),hits=cs.length===1?[...new Set(campaigns)].filter(c=>{const a=codes(c);return a.length===1&&a[0]===cs[0];}):[];
 return hits.length===1?{target:hits[0],method:'求人ID一致'}:{target:'',method:hits.length>1?'同じ求人IDが複数・要確認':'一致先なし・対象を確認'};
}
export function reportPeriod(name){const m=String(name).match(/(\d{4})[-_]?([01]\d)[-_]?([0-3]\d)[_～〜-]+(\d{4})[-_]?([01]\d)[-_]?([0-3]\d)/);if(!m)return {start:'',end:''};const start=m.slice(1,4).join('-'),end=m.slice(4,7).join('-');return validDate(start)&&validDate(end)&&start<=end?{start,end}:{start:'',end:''};}
const aliases={campaign:['キャンペーン','キャンペーン名'],status:['ステータス','状態'],budget:['予算総額','設定予算','予算','月額予算','日額予算'],used:['利用済み予算','消化予算','消化額'],remaining:['予算残','残予算'],reportSpend:['合計費用','費用'],clicks:['クリック数 (スポンサー)','クリック数'],applications:['応募数 (スポンサー)','応募数']};
export function parseBudgetGrid(rows,{name='',sheet=''}={}){
 const header=rows.findIndex(r=>r.some(c=>aliases.campaign.some(a=>norm(a)===norm(c)))&&r.some(c=>aliases.budget.some(a=>norm(a)===norm(c))));
 if(header<0)throw Error('「キャンペーン」と「予算総額（または設定予算）」の列が見つかりません。');
 const headers=rows[header],map={};for(const [key,names]of Object.entries(aliases)){const matches=headers.flatMap((h,i)=>names.some(a=>norm(a)===norm(h))?[i]:[]);if(matches.length>1)throw Error('同じ用途の列が複数あります：'+key);if(matches.length)map[key]=matches[0];}
 const entries=[],seen=new Set();let skipped=0;
 for(let i=header+1;i<rows.length;i++){
  const r=rows[i],campaign=String(r[map.campaign]??'').trim();if(!campaign)continue;if(/^(合計|総計|全体|total|grandtotal)$/i.test(norm(campaign))){skipped++;continue;}
  const key=campaignKey(campaign);if(seen.has(key))throw Error('同じキャンペーンが重複しています：'+campaign);seen.add(key);
  const get=k=>map[k]===undefined?null:r[map[k]];let entry;
  try{entry={campaign,sourceCampaign:campaign,status:String(get('status')||''),budget:money(get('budget')),used:money(get('used')),remaining:money(get('remaining'),{negative:true}),reportSpend:money(get('reportSpend')),clicks:money(get('clicks')),applications:money(get('applications'))};}catch(e){throw Error('データ行'+(i+1)+'：'+e.message);}
  if(entry.budget===null&&entry.used===null&&entry.remaining===null){skipped++;continue;}
  entry.kind=norm(headers[map.budget])===norm('月額予算')?'monthly':norm(headers[map.budget])===norm('日額予算')?'daily':'unknown';
  entries.push({...entry,row:i+1,key,source:name,sheet});
 }
 if(!entries.length)throw Error('取り込めるキャンペーン予算がありません。');if(entries.length>1000)throw Error('予算レポートは１０００キャンペーン以内で指定してください。');
 return {entries,skipped,period:reportPeriod(name),name,sheet};
}
export function budgetRemaining(entry){if(entry.remaining!==null&&entry.remaining!==undefined)return entry.remaining;if(['monthly','total'].includes(entry.kind)&&entry.budget!==null&&entry.used!==null)return entry.budget-entry.used;return null;}
export function budgetWarnings(entry){
 const out=[];if(entry.budget!==null&&entry.used!==null&&entry.remaining!==null&&Math.abs(entry.budget-entry.used-entry.remaining)>1)out.push('予算総額−利用済み予算と予算残が一致しません');
 if(entry.used!==null&&entry.reportSpend!==null&&Math.abs(entry.used-entry.reportSpend)>1)out.push('利用済み予算とレポート合計費用に差があります');
 if(entry.kind==='unknown')out.push('予算の種類・対象期間は未確認');return out;
}
export function validateBudgetEntry(entry){
 if(typeof entry.campaign!=='string'||!entry.campaign.trim()||entry.campaign.length>500||!Object.hasOwn(budgetKinds,entry.kind))throw Error('キャンペーン予算の形式を確認してください。');
 for(const key of ['budget','used','remaining','reportSpend'])if(entry[key]!==null&&(!Number.isFinite(entry[key])||Math.abs(entry[key])>1e12||key!=='remaining'&&entry[key]<0))throw Error('予算の金額を確認してください。');
 for(const key of ['asOf','start','end','reportStart','reportEnd'])if(entry[key]&&!validDate(entry[key]))throw Error('予算の日付を確認してください。');
 if(entry.start&&entry.end&&entry.start>entry.end)throw Error('予算期間の終了日を確認してください。');return entry;
}
export function validateBudgetBook(book){if(!book||Array.isArray(book)||typeof book!=='object'||Object.keys(book).length>1000)throw Error('予算の保存形式を確認してください。');for(const [key,e]of Object.entries(book)){validateBudgetEntry(e);if(key!==campaignKey(e.campaign))throw Error('予算のキャンペーン対応を確認してください。');}}
export function prepareBudgetImport(report,choices,{asOf,kind='keep',start='',end='',existing={}}={}){
 if(!validDate(asOf))throw Error('予算の確認日を入力してください。');
 const updates={},targets=new Set();for(const choice of choices){if(!choice.selected)continue;const row=report.entries[choice.index];if(!row)throw Error('取り込み対象を確認してください。');const target=choice.target==='__new__'?row.campaign:choice.target;if(!target)throw Error('選択した行の対応先を選んでください。');const key=campaignKey(target);if(targets.has(key))throw Error('同じキャンペーンへ複数行を設定できません。');targets.add(key);const old=existing[key]||{};
  const e={...old,...row,campaign:target,key,kind:kind==='keep'?row.kind==='unknown'?old.kind||'unknown':row.kind:kind,asOf,start:start||old.start||'',end:end||old.end||'',reportStart:report.period.start,reportEnd:report.period.end,importedAt:new Date().toISOString(),editedAt:'',reported:{budget:row.budget,used:row.used,remaining:row.remaining,reportSpend:row.reportSpend}};validateBudgetEntry(e);updates[key]=e;
 }
 if(!targets.size)throw Error('取り込むキャンペーンを１つ以上選択してください。');return updates;
}
export function budgetSummary(entries){
 const known=entries.filter(e=>e.budget!==null),kinds=new Set(known.map(e=>e.kind));const mixed=kinds.size>1||kinds.has('daily');const sum=key=>entries.length&&entries.every(e=>e[key]!==null&&e[key]!==undefined)?entries.reduce((a,e)=>a+e[key],0):null;
 const remaining=entries.map(e=>({...e,remaining:budgetRemaining(e)}));return {count:entries.length,mixed,budget:mixed?null:sum('budget'),used:sum('used'),remaining:remaining.length&&remaining.every(e=>e.remaining!==null)?remaining.reduce((a,e)=>a+e.remaining,0):null};
}

// XLSX is read in the browser. Formula code, external links and macros are never executed.
export async function unzipXlsx(buffer){
 const bytes=new Uint8Array(buffer),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(bytes.length>20*1024*1024)throw Error('Excelは２０MB以内で指定してください。');
 let tail=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){tail=i;break;}if(tail<0)throw Error('Excelファイルを読み取れません。xlsx形式を指定してください。');
 const count=v.getUint16(tail+10,true);let offset=v.getUint32(tail+16,true),total=0;const files=new Map();if(count>500||count===65535)throw Error('このExcelのサイズ・形式には対応していません。');
 for(let i=0;i<count;i++){
  if(offset+46>bytes.length||v.getUint32(offset,true)!==0x02014b50)throw Error('Excelの構造を確認してください。');
  const flags=v.getUint16(offset+8,true),method=v.getUint16(offset+10,true),compressed=v.getUint32(offset+20,true),size=v.getUint32(offset+24,true),nl=v.getUint16(offset+28,true),extra=v.getUint16(offset+30,true),comment=v.getUint16(offset+32,true),local=v.getUint32(offset+42,true),name=new TextDecoder().decode(bytes.subarray(offset+46,offset+46+nl));offset+=46+nl+extra+comment;
  total+=size;if(flags&1||size>20*1024*1024||total>50*1024*1024)throw Error('暗号化されたExcel、または展開後の容量が大きいExcelには対応していません。');
  if(!name.endsWith('.xml')&&!name.endsWith('.rels'))continue;
  if(local+30>bytes.length||v.getUint32(local,true)!==0x04034b50)throw Error('Excelのデータを確認してください。');const pos=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);if(pos+compressed>bytes.length)throw Error('Excelのデータが途中で終わっています。');
  let data=bytes.subarray(pos,pos+compressed);
  if(method===8){let stream;try{stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{throw Error('このブラウザーでは圧縮Excelを展開できません。新しいChromeで開くか、同じ表をCSV形式で追加してください。');}const reader=stream.getReader(),chunks=[];let length=0;for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>size||length>20*1024*1024){await reader.cancel();throw Error('Excelの展開サイズが一致しません。');}chunks.push(value);}data=new Uint8Array(length);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}}
  else if(method!==0)throw Error('この圧縮形式のExcelには対応していません。');
  if(data.length!==size)throw Error('Excelのデータサイズが一致しません。');files.set(name,new TextDecoder().decode(data));
 }
 return files;
}
function xml(text){if(!text||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('ExcelのXML形式を確認してください。');const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('ExcelのXMLを読み取れません。');return doc;}
const tags=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
export async function xlsxTables(buffer){
 const files=await unzipXlsx(buffer),book=xml(files.get('xl/workbook.xml')),rels=xml(files.get('xl/_rels/workbook.xml.rels')),links=new Map(tags(rels,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const strings=files.has('xl/sharedStrings.xml')?tags(xml(files.get('xl/sharedStrings.xml')),'si').map(si=>tags(si,'t').map(t=>t.textContent).join('')):[];const result=[];
 for(const sheet of tags(book,'sheet')){const rel=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id'),target=links.get(rel);if(!target)continue;const parts=(target.startsWith('/')?target.slice(1):'xl/'+target).split('/'),path=[];for(const p of parts){if(p==='..')path.pop();else if(p&&p!=='.')path.push(p);}const name=path.join('/');if(!files.has(name))continue;
  const doc=xml(files.get(name)),rows=[];for(const row of tags(doc,'row')){if(rows.length>10000)throw Error('Excelは１万行以内で指定してください。');const values=[];for(const cell of tags(row,'c')){const ref=cell.getAttribute('r')||'',letters=ref.match(/^[A-Z]+/i)?.[0];if(!letters)continue;let index=0;for(const c of letters.toUpperCase())index=index*26+c.charCodeAt(0)-64;index--;if(index>255)continue;const type=cell.getAttribute('t'),v=tags(cell,'v')[0]?.textContent??'';let value=type==='inlineStr'?tags(cell,'t').map(t=>t.textContent).join(''):v;if(type==='s'){const i=Number(v);if(!Number.isInteger(i)||i<0||i>=strings.length)throw Error('Excelの文字列を確認してください。');value=strings[i];}values[index]=value;}rows.push(values);}result.push({name:sheet.getAttribute('name'),rows});
 }
 return result;
}
export async function readBudgetReport(file,decode){
 const buffer=await file.arrayBuffer();if(buffer.byteLength>20*1024*1024)throw Error('予算レポートは２０MB以内で指定してください。');
 if(/\.xlsx$/i.test(file.name)){const tables=await xlsxTables(buffer),good=[];for(const t of tables){const header=t.rows.some(r=>r.some(c=>aliases.campaign.some(a=>norm(a)===norm(c)))&&r.some(c=>aliases.budget.some(a=>norm(a)===norm(c))));if(header)good.push(parseBudgetGrid(t.rows,{name:file.name,sheet:t.name}));}if(good.length!==1)throw Error(good.length?'予算表が複数シートにあります。対象の表を１シートのExcelかCSVで追加してください。':'キャンペーン予算の表が見つかりません。');return good[0];}
 const p=csvParse(decode(buffer).csv);return parseBudgetGrid([p.headers,...p.rows],{name:file.name});
}
