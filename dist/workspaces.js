import * as BM from './budget-months.js?v=8708d85663246715';
import * as M from './months.js?v=8708d85663246715';
import * as SA from './sa-core.js?v=8708d85663246715';
export const ROOT_VERSION=2;
export function emptyRoot(){return {version:2,companies:[{id:'initial-company',name:'最初の会社',branches:[{id:'initial-branch',name:'支店指定なし',data:blankAnalysis()}]}],activeCompany:'initial-company',activeBranch:'initial-branch'};}
export function blankAnalysis(){return {version:1,priorityScale:2,monthDataVersion:1,followLatest:true,compareAuto:true,monthSlots:[],monthHistory:[],sa:SA.blankSA(),datasets:[],selectedDatasetIds:null,context:{name:'今回の分析',goalType:'efficiency',goal:'',background:'',referral:'',allocationMode:'balanced'},links:{},rejected:[],overrides:{},groups:[],current:'',previous:'',scope:'current',rules:{clickThreshold:100,cvr:.01,minApps:3,targetCPA:0,wasteSpend:3000},budget:'',density:3000,capDensity:true,mode:'current'};}
export function migratePriorityScale(data){
 if(data.priorityScale===2)return data;
 if(data.priorityScale!==undefined&&data.priorityScale!==1)throw Error('優先度の保存形式を確認してください。');
 for(const g of data.groups||[]){const p=Number(g.priority??3);if(Number.isInteger(p)&&p>=1&&p<=5)g.priority=6-p;}
 for(const f of data.feedback||[])if(f.action==='priority')f.priorityScale??=1;
 data.priorityScale=2;return data;
}
export function normalizeAnalysis(data){M.normalizeMonthly(data);migratePriorityScale(data);SA.normalizeSA(data);data.selectedDatasetIds??=null;data.context={...blankAnalysis().context,...data.context};data.applicantFiles??=[];data.campaignBudgets??={};data.applicantLinks??={};data.ageReference??={min:'',max:''};data.campaignAgeReferences??={};data.feedback??=[];data.jobFilters??={};if(data.reportVersion!==4){for(const key of ['people','uniqueCPA','qualified','qualifiedCPA','qualifiedRate'])delete data.jobFilters[key];data.reportVersion=4;}data.analysisSettings??={mode:'jobs',campaigns:null,selectedJobs:null,selectedCampaigns:null,query:'',onlySelected:false,showAllMetrics:false};data.targets??={applications:'',cpa:''};data.budgetScope??='remaining';data.spentOverride??='';BM.normalizeBudgetMonths(data);if(data.budgetMethod!==2){data.capDensity=false;data.budgetMethod=2;}return data;}
export function migrateLegacy(data){
 const names=[...new Set(data.datasets.flatMap(d=>d.rows.map(r=>r.company?.trim()).filter(Boolean)))];
 const root={version:2,companies:[{id:'legacy-company',name:names.length===1?names[0]:'既存のお客様',branches:[{id:'legacy-branch',name:'支店未設定',data:normalizeAnalysis(data)}]}],activeCompany:'legacy-company',activeBranch:'legacy-branch'};
 return root;
}
export function selectedCompany(root){return root.companies.find(c=>c.id===root.activeCompany)||root.companies[0];}
export function selectedBranch(root){const c=selectedCompany(root);return c?.branches.find(b=>b.id===root.activeBranch)||c?.branches[0];}
export function activeData(root){const c=selectedCompany(root),b=selectedBranch(root);if(!c||!b)throw Error('会社・支店を選んでください。');root.activeCompany=c.id;root.activeBranch=b.id;return normalizeAnalysis(b.data);}
export function scopeKey(root){return root.activeCompany+'/'+root.activeBranch;}
export function switchScope(root,companyId,branchId,{pending=0,busy=false}={}){
 if(pending||busy)throw Error('CSVの取り込みを完了するか、取り消してから切り替えてください。');
 const c=root.companies.find(c=>c.id===companyId);if(!c)throw Error('会社が見つかりません。');const b=c.branches.find(b=>b.id===branchId)||c.branches[0];if(!b)throw Error('支店が見つかりません。');
 root.activeCompany=c.id;root.activeBranch=b.id;return activeData(root);
}
export function addCompany(root,{id,branchId,name,branchName='支店指定なし'}){
 name=name.trim();branchName=branchName.trim()||'支店指定なし';
 if(!name)throw Error('会社名を入力してください。');if(root.companies.some(c=>c.name===name))throw Error('同じ会社名が登録されています。その会社に支店を追加してください。');
 const c={id,name,branches:[{id:branchId,name:branchName,data:blankAnalysis()}]};root.companies.push(c);return switchScope(root,id,branchId);
}
export function addBranch(root,{id,name}){
 const c=selectedCompany(root);name=name.trim();if(!name)throw Error('支店名を入力してください。');if(c.branches.some(b=>b.name===name))throw Error('同じ支店名が登録されています。');
 c.branches.push({id,name,data:blankAnalysis()});return switchScope(root,c.id,id);
}
export function removeBranch(root,{companyId,branchId,replacementId}){
 const company=root.companies.find(entry=>entry.id===companyId);
 const index=company?.branches.findIndex(branch=>branch.id===branchId)??-1;
 if(index<0)throw Error('削除する支店・アカウントが見つかりません。');
 const branches=company.branches.filter(branch=>branch.id!==branchId);
 if(!branches.length){
  if(typeof replacementId!=='string'||!replacementId.trim()||replacementId===branchId)throw Error('新しい支店の登録に失敗しました。');
  branches.push({id:replacementId,name:'支店指定なし',data:blankAnalysis()});
 }
 const removingActive=root.activeCompany===companyId&&root.activeBranch===branchId;
 return {...root,
  companies:root.companies.map(entry=>entry===company?{...entry,branches}:entry),
  activeBranch:removingActive?branches[Math.min(index,branches.length-1)].id:root.activeBranch
 };
}
export function analysisDatasets(data){
 if(data.selectedDatasetIds==null)return data.datasets;
 const ids=new Set(data.selectedDatasetIds);
 return data.datasets.filter(d=>ids.has(d.id));
}
export function selectDataset(data,id,on){if(!data.datasets.some(d=>d.id===id))throw Error('データが見つかりません。');const ids=new Set(analysisDatasets(data).map(d=>d.id));if(on)ids.add(id);else ids.delete(id);data.selectedDatasetIds=[...ids];return analysisDatasets(data);}
export function includeImports(data,add){if(Array.isArray(data.selectedDatasetIds))data.selectedDatasetIds=[...new Set([...data.selectedDatasetIds,...add.map(d=>d.id)])];}
export function validateRoot(root,validateAnalysis){
 if(root?.version===1)return migrateLegacy(validateAnalysis(root));
 if(root?.version!==2||!Array.isArray(root.companies)||!root.companies.length||root.companies.length>200)throw Error('会社・支店のバックアップ形式が正しくありません。');
 const ids=new Set();for(const c of root.companies){if(typeof c.id!=='string'||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||!Array.isArray(c.branches)||!c.branches.length||c.branches.length>200)throw Error('会社データが正しくありません。');ids.add(c.id);const branchIds=new Set();for(const b of c.branches){if(typeof b.id!=='string'||branchIds.has(b.id)||typeof b.name!=='string'||!b.name.trim())throw Error('支店データが正しくありません。');branchIds.add(b.id);validateAnalysis(b.data);normalizeAnalysis(b.data);if(b.data.selectedDatasetIds!==null&&(!Array.isArray(b.data.selectedDatasetIds)||b.data.selectedDatasetIds.some(id=>!b.data.datasets.some(d=>d.id===id))))throw Error('分析対象のデータ指定が正しくありません。');const ctx=b.data.context;if(!['efficiency','volume','occupation','area','other'].includes(ctx.goalType)||!['balanced','priority'].includes(ctx.allocationMode)||['name','goal','background','referral'].some(k=>typeof ctx[k]!=='string'))throw Error('目的・背景の設定が正しくありません。');}}
 activeData(root);return root;
}
