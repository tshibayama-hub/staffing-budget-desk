import {validDate} from './core.js?v=8708d85663246715';

export const stages=[['qualified','有効応募'],['contact','コンタクト'],['newRegistered','新規登録'],['interview','面談'],['referred','紹介'],['decided','決定']];
export const goals=[['people','応募者'],...stages];
const keys=stages.map(([key])=>key),main=['people','contact','interview','referred','decided'];
const parent={qualified:'people',contact:'people',newRegistered:'newPeople',interview:'contact',referred:'interview',decided:'referred'};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const number=x=>x===undefined||x===null||typeof x==='string'&&!x.trim()?null:Number(x);
const present=x=>number(x)!==null;
const integer=(x,label)=>{if(x!==undefined&&x!==null&&!['string','number'].includes(typeof x))throw Error(label+'の入力形式を確認してください。');if(present(x)&&(!Number.isSafeInteger(number(x))||number(x)<0))throw Error(label+'は０以上の整数で入力してください。');};
const amount=(x,label)=>{if(x!==undefined&&x!==null&&!['string','number'].includes(typeof x))throw Error(label+'の入力形式を確認してください。');if(present(x)&&(!Number.isFinite(number(x))||number(x)<0||number(x)>1e12))throw Error(label+'は０以上、１兆以下の数値で入力してください。');};
const text=(x,label,max=2000)=>{if(typeof x!=='string'||x.length>max)throw Error(label+'の形式を確認してください。');};
const date=(x,label)=>{text(x,label,100);if(x&&!validDate(x))throw Error(label+'を正しく入力してください。');};
const ceil=x=>{const nearest=Math.round(x);return nearest>0&&Math.abs(x-nearest)<=Number.EPSILON*Math.max(1,Math.abs(x))*4?nearest:Math.ceil(x);};
export const periodKey=dataset=>dataset.start.slice(0,7)===dataset.end.slice(0,7)?'month:'+dataset.end.slice(0,7):'period:'+dataset.id;
export const blankBook=()=>({version:1,observations:{},plans:{},agreements:[]});
export const blankObservation=()=>({people:'',newPeople:'',tracked:['decided'],counts:Object.fromEntries(keys.map(key=>[key,''])),spend:'',costScope:'indeed',asOf:'',status:'ongoing',aligned:false,definition:'',note:''});
export const blankPlan=referenceId=>({referenceId,mode:'target',goal:'decided',target:'',targetType:'remaining',achieved:'',budget:'',deadline:'',basis:'actual',assumedCPA:'',assumedRate:'',assumption:'',constantCost:false,scenarioCPA:'',scenarioRate:'',lever:'overall',priorityName:'',reserve:'',priorityReason:'',scenarioRates:{},editor:'simple'});
export function validateObservation(o){
 if(!plain(o)||!plain(o.counts)||!Array.isArray(o.tracked)||new Set(o.tracked).size!==o.tracked.length||o.tracked.some(key=>!keys.includes(key))||!['indeed','total'].includes(o.costScope)||!['ongoing','complete'].includes(o.status)||typeof o.aligned!=='boolean')throw Error('支店の歩留まりの形式を確認してください。');
 integer(o.people,'応募者数');integer(o.newPeople,'新規応募者数');for(const key of keys)integer(o.counts[key],stages.find(s=>s[0]===key)[1]+'人数');amount(o.spend,'対象費用');date(o.asOf,'確認日');text(o.definition,'有効応募の定義');text(o.note,'実績の対象・数え方');
 const counts={people:number(o.people),newPeople:number(o.newPeople),...Object.fromEntries(keys.map(key=>[key,o.tracked.includes(key)?number(o.counts[key]):null]))};
 if(counts.people!==null)for(const key of ['newPeople',...keys])if(counts[key]!==null&&counts[key]>counts.people)throw Error('同じ応募者群の'+(key==='newPeople'?'新規応募者':stages.find(s=>s[0]===key)[1])+'が応募者数を超えています。');
 if(counts.newRegistered!==null&&counts.newPeople!==null&&counts.newRegistered>counts.newPeople)throw Error('新規登録人数が新規応募者数を超えています。');
 const known=main.filter(key=>counts[key]!==null);for(let i=1;i<known.length;i++)if(counts[known[i]]>counts[known[i-1]])throw Error('後の工程の人数が前の工程を超えています。同じ応募者を追った人数か確認してください。');
 if(o.aligned&&!o.note.trim())throw Error('応募期間・人数・費用の対応と数え方をメモに記録してください。');
 if((present(o.people)||o.tracked.some(key=>present(o.counts[key])))&&!o.asOf)throw Error('人数を入力した場合は、実績を確認した日を入力してください。');
 if(o.tracked.includes('qualified')&&present(o.counts.qualified)&&!o.definition.trim())throw Error('有効応募の判定基準を入力してください。');
 return o;
}
export function validatePlan(p){
 if(!plain(p)||!['target','budget'].includes(p.mode)||!goals.some(([key])=>key===p.goal)||!['remaining','period'].includes(p.targetType)||!['actual','assumption','input'].includes(p.basis)||!['overall','stages',...keys].includes(p.lever)||typeof p.constantCost!=='boolean'||p.editor!==undefined&&!['simple','advanced'].includes(p.editor))throw Error('支店シミュレーションの条件を確認してください。');
 const inputOnly=p.basis==='input';text(p.referenceId,'参照期間',300);
 for(const key of inputOnly?(p.mode==='target'?['target',...(p.targetType==='period'?['achieved']:[])]:[]):['target','achieved'])integer(p[key],'目標・実績人数');
 for(const key of inputOnly?['budget','scenarioCPA']:['budget','assumedCPA','scenarioCPA','reserve'])amount(p[key],'予算・単価');
 for(const key of inputOnly?(p.goal==='people'?[]:['scenarioRate']):['assumedRate','scenarioRate']){amount(p[key],'到達率');if(present(p[key])&&number(p[key])>100)throw Error('率は１００％以下で入力してください。');}
 if(p.scenarioRates!==undefined){if(!plain(p.scenarioRates))throw Error('工程ごとの試算率の形式を確認してください。');for(const [key,value]of Object.entries(p.scenarioRates)){if(!keys.includes(key))throw Error('工程ごとの試算項目を確認してください。');if(!inputOnly){amount(value,'工程率');if(number(value)>100)throw Error('工程率は１００％以下で入力してください。');}}}
 date(p.deadline,'目標期限');for(const key of ['assumption','priorityName','priorityReason'])text(p[key],'試算の前提・優先案件');
 if(!inputOnly&&present(p.reserve)&&number(p.reserve)>0&&!p.priorityName.trim())throw Error('予算を確保する優先案件を入力してください。');
 if(!inputOnly&&present(p.reserve)&&present(p.budget)&&number(p.reserve)>number(p.budget))throw Error('優先案件の確保予算が支店の入力予算を超えています。');return p;
}
export function observationMetrics(o,source){
 validateObservation(o);const people=number(o.people),cost=o.costScope==='total'?number(o.spend):present(o.spend)?number(o.spend):Number.isFinite(source?.spend)?source.spend:null;
 const counts={people,newPeople:number(o.newPeople),...Object.fromEntries(keys.map(key=>[key,o.tracked.includes(key)?number(o.counts[key]):null]))};
 const rows=goals.map(([key,label])=>{const count=counts[key],before=counts[parent[key]];return {key,label,count,rate:o.aligned&&people>0&&count!==null?count/people:null,stepRate:key!=='people'&&o.aligned&&before>0&&count!==null?count/before:null,cost:o.aligned&&cost!==null&&count>0?cost/count:null};});
 return {people,cost,counts,rows,cpa:o.aligned&&people>0&&cost!==null?cost/people:null,referenceCost:o.costScope==='indeed'};
}
export function leverChoices(o,goal){
 const tracked=o.tracked||[];if(goal==='people')return [];
 if(['qualified','newRegistered'].includes(goal))return tracked.includes(goal)?[goal]:[];
 const end=main.indexOf(goal);return end<1?[]:main.slice(1,end+1).filter(key=>tracked.includes(key));
}
export function ratePath(goal){return ['qualified','newRegistered'].includes(goal)?[goal]:main.slice(1,main.indexOf(goal)+1);}
export function stepValue(value,direction,step,{base=null,max=1e12}={}){
 const start=number(value)??number(base);if(start===null||!Number.isFinite(start))throw Error('基準の数値を先に入力してください。');
 if(![-1,1].includes(direction)||!(step>0)||!Number.isFinite(step))throw Error('増減幅を確認してください。');
 return Math.min(max,Math.max(0,Math.round((start+direction*step)*1e6)/1e6));
}
export function adjustedReach(metrics,goal,changes={}){
 const path=ratePath(goal),base=metrics.rows.find(row=>row.key===goal)?.rate??null,active=Object.entries(changes).filter(([,value])=>present(value));
 if(!active.length)return {rate:base,reason:''};
 for(const [key]of active)if(!path.includes(key)||metrics.rows.find(row=>row.key===key)?.stepRate==null)return {rate:null,reason:'変更する工程の前段階の人数が未確認です。実績を入力するか、応募者からの全体率で試してください。'};
 const selected=Object.fromEntries(active.map(([key,value])=>[key,number(value)/100]));
 if(['qualified','newRegistered'].includes(goal)){
  const share=goal==='newRegistered'?metrics.counts.newPeople/metrics.people:1;return {rate:share*selected[goal],reason:''};
 }
 if(base>0)return {rate:active.reduce((value,[key])=>value*selected[key]/metrics.rows.find(row=>row.key===key).stepRate,base),reason:''};
 const steps=path.map(key=>({key,rate:metrics.rows.find(row=>row.key===key)?.stepRate}));
 if(steps.every(row=>row.rate!==null&&row.rate!==undefined))return {rate:steps.reduce((value,row)=>value*(selected[row.key]??row.rate),1),reason:''};
 return {rate:null,reason:'０％の工程を変更する場合は、目標までの各工程の率が必要です。応募者からの全体率でも試せます。'};
}
function calculateInput(plan,source){
 const metrics=observationMetrics(blankObservation(),source),cpa=number(plan.scenarioCPA),rate=plan.goal==='people'?1:present(plan.scenarioRate)?number(plan.scenarioRate)/100:null;
 const budget=number(plan.budget),target=number(plan.target),achieved=plan.targetType==='period'?number(plan.achieved):0,needed=plan.mode==='budget'||target===null||achieved===null?null:Math.max(0,target-achieved),missingFields=[];
 if(!(cpa>0))missingFields.push({field:'p_scenarioCPA',label:'応募１人を集める費用',message:'０円より大きい金額を入力してください。'});
 if(rate===null)missingFields.push({field:'p_scenarioRate',label:'応募から成果に進む割合',message:'割合を入力してください。'});
 if(plan.mode==='target'&&target===null)missingFields.push({field:'p_target',label:'目標人数',message:'目標の人数を入力してください。'});
 if(plan.mode==='target'&&achieved===null)missingFields.push({field:'p_achieved',label:'期間内の実績人数',message:'期間全体の目標では、現在の人数も入力してください。'});
 if(plan.mode==='budget'&&budget===null)missingFields.push({field:'p_budget',label:'使う予算',message:'試したい予算を入力してください。'});
 if(plan.lever!=='overall')missingFields.push({field:'p_lever',label:'率の計算方法',message:'工程ごとの率は詳しい計算で試してください。'});
 const ready=!missingFields.length,possible=ready&&(plan.mode==='budget'||needed===0||rate>0);
 let people=!possible?null:plan.mode==='target'?needed===0?0:ceil(needed/rate):budget/cpa,spend=!possible?null:plan.mode==='target'?ceil(people*cpa):budget,outcomes=!possible?null:people*rate;
 const oversized=possible&&(!Number.isFinite(people)||people>Number.MAX_SAFE_INTEGER||!Number.isFinite(spend)||!Number.isFinite(outcomes));if(oversized){people=null;spend=null;outcomes=null;}
 const trial={id:'both',label:'入力した数値で計算',possible:possible&&!oversized,cpa,rate,people,spend,outcomes,gap:spend!==null&&budget!==null?Math.max(0,spend-budget):null,cpaChange:null,rateChange:null,reason:oversized?'試算結果が大きすぎます。入力した数値を確認してください。':ready&&!possible?'割合が０％のため目標から逆算できません。割合を変更してください。':''};
 const scenarios=['current','ads','funnel'].map(id=>({id,label:{current:'現状の効率のまま',ads:'応募獲得を改善',funnel:'応募後を改善'}[id],possible:false,cpa:null,rate:null,people:null,spend:null,outcomes:null,gap:null,cpaChange:null,rateChange:null,reason:'入力値だけの試算です。実績との比較は詳しい計算で確認できます。'}));scenarios.push(trial);
 const affordable=ready&&budget!==null?Math.floor(budget/cpa):0;
 return {ready,inputOnly:true,missingFields,reasons:missingFields.map(item=>item.label+'：'+item.message),metrics,cpa:null,rate:null,changedCPA:cpa,changedRate:rate,leverRow:null,budget,target,achieved,needed,scenarios,requiredRate:null,allowedCPA:null,requiredChangedRate:ready&&needed!==null&&affordable>0?needed/affordable:null,allowedChangedCPA:ready&&needed>0&&rate>0&&budget!==null?budget/ceil(needed/rate):null,forwardAtCurrent:null};
}
export function calculate(plan,observation,source){
 validatePlan(plan);if(plan.basis==='input')return calculateInput(plan,source);
 const metrics=observationMetrics(observation,source),reasons=[],row=metrics.rows.find(row=>row.key===plan.goal);
 let cpa=metrics.cpa,rate=plan.goal==='people'?1:row.rate;
 if(plan.basis==='actual'){
  if(!source?.available)reasons.push('選択した広告実績がありません。参照期間を選び直してください。');
  if(!observation.aligned)reasons.push('同じ応募者群・費用との対応を確認してください。');
  if(plan.goal!=='people'&&observation.status!=='complete')reasons.push('歩留まりは追跡途中です。確認済み実績か、仮定を入力する方法を選んでください。');
  if(source?.end&&(!observation.asOf||observation.asOf<source.end))reasons.push('応募期間の終了日以降に確認した実績を使ってください。');
  if(plan.goal!=='people'&&!observation.tracked.includes(plan.goal))reasons.push('目標の成果を、追う項目に選んでください。');
 }else{
  cpa=number(plan.assumedCPA);rate=plan.goal==='people'?1:present(plan.assumedRate)?number(plan.assumedRate)/100:null;
  if(!plan.assumption.trim())reasons.push('仮定の率・単価と、その根拠を記録してください。');
 }
 if(!(cpa>0))reasons.push('０円より大きい応募者単価が必要です。無料掲載の０円を増額時の単価へ置き換えません。');
 if(rate===null)reasons.push('応募者から目標成果までの到達率が未確認です。');
 if(!plan.constantCost)reasons.push('応募者単価が変わらない前提で試すことを確認してください。');
 const budget=number(plan.budget),target=number(plan.target),achieved=plan.targetType==='period'?number(plan.achieved):0,needed=plan.mode==='budget'||target===null||achieved===null?null:Math.max(0,target-achieved);
 if(plan.mode==='target'){if(target===null)reasons.push('目標人数を入力してください。');if(achieved===null)reasons.push('目標期間全体の目標では、現在の実績人数も入力してください。');}
 if(plan.mode==='budget'&&budget===null)reasons.push('今後使う予算を入力してください。');
 let changedRate=plan.goal==='people'?1:present(plan.scenarioRate)?number(plan.scenarioRate)/100:rate,leverRow=null;
 if(plan.lever==='stages'){
  if(plan.basis!=='actual')reasons.push('工程ごとの試算は、確認済みの支店実績を使ってください。');
  const adjusted=adjustedReach(metrics,plan.goal,plan.scenarioRates);changedRate=adjusted.rate;if(adjusted.reason)reasons.push(adjusted.reason);
 }else if(plan.lever!=='overall'){
  leverRow=metrics.rows.find(row=>row.key===plan.lever);
  if(plan.basis!=='actual'||!leverChoices(observation,plan.goal).includes(plan.lever)||!(leverRow?.stepRate>0)||!(rate>0))reasons.push('この工程だけを変更するには、確認済みの工程率・目標到達率が必要です。全体の到達率で試す方法も使えます。');
  else changedRate=present(plan.scenarioRate)?rate*(number(plan.scenarioRate)/100)/leverRow.stepRate:rate;
 }
 if(changedRate!==null&&changedRate>1+1e-10)reasons.push('変更後の応募者からの到達率が１００％を超えます。工程率の前提を見直してください。');
 const changedCPA=present(plan.scenarioCPA)?number(plan.scenarioCPA):cpa;
 if(!(changedCPA>0))reasons.push('変更後の応募者単価は０円より大きい金額で入力してください。');
 const ready=!reasons.length;
 const variants=[['current','現状の効率のまま',cpa,rate],['ads','応募獲得を改善',changedCPA,rate],['funnel','応募後を改善',cpa,changedRate],['both','両方を改善',changedCPA,changedRate]];
 const scenarios=variants.map(([id,label,unitCost,reach])=>{
  let possible=ready&&(plan.mode==='budget'||needed===0||reach>0),people=!possible?null:plan.mode==='target'?needed===0?0:ceil(needed/reach):budget/unitCost;
  let spend=!possible?null:plan.mode==='target'?ceil(people*unitCost):budget,outcomes=!possible?null:people*reach;const oversized=possible&&(!Number.isFinite(spend)||!Number.isFinite(outcomes)||!Number.isFinite(people)||people>Number.MAX_SAFE_INTEGER);if(oversized){possible=false;people=null;spend=null;outcomes=null;}
  return {id,label,possible,cpa:unitCost,rate:reach,people,spend,outcomes,gap:spend!==null&&budget!==null?Math.max(0,spend-budget):null,cpaChange:cpa>0?unitCost/cpa-1:null,rateChange:rate!==null&&reach!==null?reach-rate:null,reason:oversized?'試算結果が大きすぎます。率・単価・目標人数を確認してください。':ready&&!possible?'現状の到達率が０％のため逆算できません。仮の改善率を入力してください。':''};
 });
 const affordable=ready&&budget!==null?Math.floor(budget/cpa):0,changedAffordable=ready&&budget!==null?Math.floor(budget/changedCPA):0;
 return {ready,reasons,metrics,cpa,rate,changedRate,changedCPA,leverRow,budget,target,achieved,needed,scenarios,requiredRate:ready&&needed!==null&&affordable>0?needed/affordable:null,allowedCPA:ready&&needed>0&&rate>0&&budget!==null?budget/ceil(needed/rate):null,requiredChangedRate:ready&&needed!==null&&changedAffordable>0?needed/changedAffordable:null,allowedChangedCPA:ready&&needed>0&&changedRate>0&&budget!==null?budget/ceil(needed/changedRate):null,forwardAtCurrent:ready&&budget!==null?budget/cpa*rate:null};
}
export function validateBook(value){
 if(value===undefined)return;
 if(!plain(value)||value.version!==1||!plain(value.observations)||!plain(value.plans)||!Array.isArray(value.agreements)||value.agreements.length>1000)throw Error('支店シミュレーションの保存形式を確認してください。');
 for(const [id,o]of Object.entries(value.observations)){text(id,'実績の期間',300);validateObservation(o);}
 for(const [key,p]of Object.entries(value.plans)){if(!/^month:20\d{2}-(0[1-9]|1[0-2])$/.test(key)&&!key.startsWith('period:'))throw Error('シミュレーションの保存期間を確認してください。');validatePlan(p);}
 const ids=new Set();for(const a of value.agreements){
  if(!plain(a)||typeof a.id!=='string'||ids.has(a.id)||!['current','ads','funnel','both'].includes(a.variant)||!plain(a.snapshot))throw Error('確認目標の保存形式を確認してください。');ids.add(a.id);
  for(const key of ['title','owner','action','evaluation','priorityName','place','planPeriod'])text(a[key],'確認目標');date(a.due,'次回確認日');if(!a.title.trim()||!a.owner.trim()||!a.action.trim()||!a.due)throw Error('確認目標の内容・担当・確認日を確認してください。');
  if(!Number.isFinite(Date.parse(a.at)))throw Error('確認目標の保存日時を確認してください。');
  const snap=a.snapshot;if(!plain(snap.source))throw Error('確認目標の参照元を確認してください。');for(const key of ['id','name','start','end'])text(snap.source[key],'参照元');amount(snap.source.spend,'参照費用');if(snap.source.files!==undefined){if(!Array.isArray(snap.source.files)||snap.source.files.length>10000)throw Error('参照ファイルの形式を確認してください。');for(const name of snap.source.files)text(name,'参照ファイル名');}
  validateObservation(snap.observation);const result=calculate(snap.plan,snap.observation,snap.source);if(!result.scenarios.find(row=>row.id===a.variant)?.possible)throw Error('確認目標の試算条件を確認してください。');
 }
 return value;
}
