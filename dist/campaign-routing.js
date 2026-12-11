import {categoryJobId,clean,norm} from './core.js?v=8708d85663246715';

export const reviewCampaign='キャンペーン要確認';
const hasComma=name=>/[,，]/.test(name);
export function hasCampaignName(name){
 const value=clean(name);
 return value!==''&&value!=='キャンペーン未設定';
}
export const selectableCampaign=name=>hasCampaignName(name)&&name!==reviewCampaign&&!hasComma(name);

// Indeed exports the same campaign with stray tabs and spaces, e.g. "【求人ID-A】\t名前" and
// "【求人ID-A】名前". Spaces next to Japanese text or brackets carry no meaning, so they are dropped;
// a single space between ASCII words is kept. The result depends only on the name itself.
export function campaignDisplayName(name){
 const value=String(name??'').normalize('NFKC').replace(/\s+/g,' ').trim();
 return value.replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g,'');
}
export function unifyCampaignNames(datasets){
 return datasets.map(dataset=>{
  let changed=false;
  const rows=dataset.rows.map(row=>{
   if(typeof row.campaign!=='string')return row;
   const campaign=campaignDisplayName(row.campaign);
   if(campaign===row.campaign)return row;
   changed=true;
   return {...row,campaign};
  });
  return changed?{...dataset,rows}:dataset;
 });
}
// A list that already repeats a name is left for validation to reject; variants that become one name are merged.
const unifyList=list=>Array.isArray(list)&&new Set(list).size===list.length?[...new Set(list.map(value=>typeof value==='string'?campaignDisplayName(value):value))]:list;
// Saved selections were written with the names as exported; bring them to the unified names.
export function unifySavedCampaignNames(data){
 if(!data||typeof data!=='object')return data;
 if(Array.isArray(data.sharedCampaigns))data.sharedCampaigns=unifyList(data.sharedCampaigns);
 for(const key of ['campaigns','selectedCampaigns'])if(Array.isArray(data.analysisSettings?.[key]))data.analysisSettings[key]=unifyList(data.analysisSettings[key]);
 if(Array.isArray(data.pivotSettings?.campaigns))data.pivotSettings.campaigns=unifyList(data.pivotSettings.campaigns);
 if(Array.isArray(data.jobFilters?.campaign?.values))data.jobFilters.campaign.values=unifyList(data.jobFilters.campaign.values);
 const comparison=data.campaignComparison;
 if(comparison&&typeof comparison==='object'){
  if(typeof comparison.baseline==='string')comparison.baseline=campaignDisplayName(comparison.baseline);
  if(Array.isArray(comparison.targets))comparison.targets=comparison.targets.map(name=>typeof name==='string'&&name?campaignDisplayName(name):name);
 }
 return data;
}
export function campaignJobIds(name){
 const tags=clean(name).matchAll(/求人ID[-ー]([a-z0-9_-]+)/gi);
 return [...new Set(Array.from(tags,tag=>norm(tag[1])))];
}

// A compound campaign is an aggregate row. Attribute it once, using the
// declared IDs first and the single-campaign rows from the same period next.
export function routeCampaigns(datasets){
 const affected=new Set(datasets.filter(dataset=>dataset.rows.some(row=>hasComma(row.campaign))));
 if(!affected.size)return datasets;
 const period=dataset=>JSON.stringify([dataset.start,dataset.end]);
 const catalogs=new Map([...affected].map(dataset=>[period(dataset),new Map()]));
 for(const dataset of datasets){
  const names=catalogs.get(period(dataset));
  if(!names)continue;
  for(const row of dataset.rows){
   if(!selectableCampaign(row.campaign))continue;
   const jobId=norm(categoryJobId(row));
   if(!jobId)continue;
   const name=clean(row.campaign);
   if(!names.has(name))names.set(name,new Map());
   names.get(name).set(jobId,row.campaign);
  }
 }
 return datasets.map(dataset=>{
  if(!affected.has(dataset))return dataset;
  const names=catalogs.get(period(dataset)),tags=new Map();
  const rows=dataset.rows.map(row=>{
   if(!hasComma(row.campaign))return row;
   const jobId=norm(categoryJobId(row));
   const candidates=[...new Set(clean(row.campaign).split(',').map(name=>name.trim()).filter(selectableCampaign))];
   const declared=candidates.filter(name=>{
    if(!tags.has(name))tags.set(name,campaignJobIds(name));
    return tags.get(name).includes(jobId);
   });
   const observed=declared.length?declared:candidates.filter(name=>names.get(name)?.has(jobId));
   const target=candidates.length===1?candidates[0]:observed.length===1?observed[0]:null;
   const campaign=target?(names.get(target)?.get(jobId)||target):reviewCampaign;
   return {...row,campaign,sourceCampaign:row.campaign};
  });
  return {...dataset,rows};
 });
}
