import {validDate} from './core.js?v=a101a13b47c5a2b6';
import {validateBudgetBook} from './budgets.js?v=a101a13b47c5a2b6';

export const validBudgetMonth=value=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(String(value||''));
const empty=()=>({campaignBudgets:{},budget:'',spentOverride:'',planDate:'',targets:{applications:'',cpa:''},groupAmounts:{}});
const present=v=>v!==''&&v!==null&&v!==undefined;
const amountFields=['budget','spentOverride'];
const entryMonth=e=>[e.reportEnd,e.asOf].find(d=>validDate(d))?.slice(0,7)||'';
const groupAmounts=data=>Object.fromEntries((data.groups||[]).map(g=>[g.id,{cap:g.cap??'',manual:g.manual??'',add:g.add||0}]));
export function normalizeBudgetMonths(data){
 data.budgetMonths??={};if(data.budgetMonthVersion===1)return data;
 const undated={...empty(),campaignBudgets:{}};
 for(const [key,e]of Object.entries(data.campaignBudgets||{})){const month=entryMonth(e);if(month){data.budgetMonths[month]??=empty();data.budgetMonths[month].campaignBudgets[key]=e;}else undated.campaignBudgets[key]=e;}
 const financial={budget:data.budget??'',spentOverride:data.spentOverride??'',planDate:data.planDate||'',targets:{applications:'',cpa:'',...(data.targets||{})},groupAmounts:groupAmounts(data)};
 if(validDate(financial.planDate)){const month=financial.planDate.slice(0,7);data.budgetMonths[month]={...empty(),...(data.budgetMonths[month]||{}),...financial};}
 else if(hasData(financial))Object.assign(undated,financial);
 if(hasData(undated))data.unassignedBudget=undated;
 data.budgetMonthVersion=1;data.activeBudgetMonth='';return data;
}
function hasData(slot){return !!Object.keys(slot.campaignBudgets||{}).length||amountFields.some(k=>present(slot[k]))||present(slot.planDate)||Object.values(slot.targets||{}).some(present)||Object.values(slot.groupAmounts||{}).some(g=>present(g.cap)||present(g.manual)||Number(g.add)>0);}
export function monthBudget(data,month){return data.budgetMonths?.[month]||empty();}
function load(data,month){
 const slot=monthBudget(data,month);data.activeBudgetMonth=month;data.campaignBudgets=slot.campaignBudgets;for(const key of [...amountFields,'planDate'])data[key]=slot[key]??'';data.targets={applications:'',cpa:'',...slot.targets};
 for(const g of data.groups||[])Object.assign(g,{cap:'',manual:'',add:0,...slot.groupAmounts?.[g.id]});
}
export function captureBudgetMonth(data){
 if(data.budgetMonthVersion!==1||!validBudgetMonth(data.activeBudgetMonth))return;
 const month=data.activeBudgetMonth,slot={...empty(),...data.budgetMonths[month],campaignBudgets:data.campaignBudgets||{},budget:data.budget??'',spentOverride:data.spentOverride??'',planDate:data.planDate||'',targets:{applications:'',cpa:'',...data.targets},groupAmounts:groupAmounts(data)};
 const previous=data.budgetMonths[month]||empty();if(amountFields.some(key=>String(previous[key]??'')!==String(slot[key]??'')))slot.branchSource={kind:'manual',sources:[],savedAt:new Date().toISOString()};
 if(hasData(slot)||data.budgetMonths[month])data.budgetMonths[month]=slot;
}
export function activateBudgetMonth(data,month){
 normalizeBudgetMonths(data);if(!validBudgetMonth(month))return;if(data.activeBudgetMonth===month)return;
 captureBudgetMonth(data);load(data,month);
}
export function saveBudgetMonth(data,month,patch){
 if(!validBudgetMonth(month))throw Error('予算を保存する年月を選んでください。');normalizeBudgetMonths(data);captureBudgetMonth(data);
 const slot={...empty(),...data.budgetMonths[month],...patch,updatedAt:new Date().toISOString()};validateSlot(slot,month);data.budgetMonths[month]=slot;
 if(data.activeBudgetMonth===month)load(data,month);return slot;
}
export function budgetBookForPeriod(data,dataset){
 const month=dataset?.end?.slice(0,7);if(data.budgetMonthVersion===1)return monthBudget(data,month).campaignBudgets;
 return Object.fromEntries(Object.entries(data.campaignBudgets||{}).filter(([,e])=>!month||entryMonth(e)===month));
}
export function budgetContext(data,dataset){
 if(data.budgetMonthVersion!==1)return data;
 const month=dataset?.end?.slice(0,7)||data.activeBudgetMonth;
 const slot=data.activeBudgetMonth===month?data:monthBudget(data,month);
 return {...data,budget:slot.budget??'',spentOverride:slot.spentOverride??'',planDate:slot.planDate||'',targets:slot.targets||{applications:'',cpa:''},budgetReferenceMonth:month};
}
export function assignUnspecifiedBudget(data,month){
 normalizeBudgetMonths(data);if(!data.unassignedBudget)throw Error('年月未指定の予算はありません。');const legacy=data.unassignedBudget,current=monthBudget(data,month);
 const patch={campaignBudgets:{...current.campaignBudgets,...legacy.campaignBudgets}};
 for(const key of [...amountFields,'planDate'])if(present(legacy[key]))patch[key]=legacy[key];
 if(Object.values(legacy.targets||{}).some(present))patch.targets=legacy.targets;
 if(Object.keys(legacy.groupAmounts||{}).length)patch.groupAmounts={...current.groupAmounts,...legacy.groupAmounts};
 const result=saveBudgetMonth(data,month,patch);delete data.unassignedBudget;return result;
}
export function removeBudgetMonth(data,month){
 if(!validBudgetMonth(month))throw Error('削除する予算の年月を確認してください。');if(data.budgetMonths)delete data.budgetMonths[month];
 if(data.activeBudgetMonth===month){data.activeBudgetMonth='';load(data,month);}
}
function validateSlot(slot,month){
 if(!slot||typeof slot!=='object'||Array.isArray(slot))throw Error('月別予算の形式を確認してください。');validateBudgetBook(slot.campaignBudgets||{});
 for(const key of amountFields){const v=slot[key];if(present(v)&&(!Number.isInteger(Number(v))||Number(v)<0))throw Error('月別予算・消化額は０以上の整数で入力してください。');}
 if(slot.planDate&&(!validDate(slot.planDate)||slot.planDate.slice(0,7)!==month))throw Error('試算の基準日は保存する予算の年月に合わせてください。');
 if(slot.branchSource){const source=slot.branchSource;if(!['manual','campaign-totals'].includes(source.kind)||!Array.isArray(source.sources)||source.sources.length>1000||source.sources.some(name=>typeof name!=='string'||name.length>1000))throw Error('月額予算の入力元を確認してください。');}
 for(const value of Object.values(slot.targets||{}))if(present(value)&&(!Number.isFinite(Number(value))||Number(value)<0))throw Error('月別目標は０以上の数値で入力してください。');
 for(const g of Object.values(slot.groupAmounts||{}))for(const key of ['cap','manual','add'])if(present(g[key])&&(!Number.isInteger(Number(g[key]))||Number(g[key])<0))throw Error('月別配分額を確認してください。');
}
export function validateBudgetMonths(data){
 if(data.budgetMonths===undefined)return;if(!data.budgetMonths||Array.isArray(data.budgetMonths)||typeof data.budgetMonths!=='object'||Object.keys(data.budgetMonths).length>1200)throw Error('月別予算の保存形式を確認してください。');
 for(const [month,slot]of Object.entries(data.budgetMonths)){if(!validBudgetMonth(month))throw Error('予算の年月を確認してください。');validateSlot(slot,month);}
}
