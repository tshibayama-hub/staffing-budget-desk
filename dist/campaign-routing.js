import {categoryJobId,clean,norm} from './core.js?v=a101a13b47c5a2b6';

export const reviewCampaign='キャンペーン要確認';
const hasComma=name=>/[,，]/.test(name);
export function hasCampaignName(name){
 const value=clean(name);
 return value!==''&&value!=='キャンペーン未設定';
}
export const selectableCampaign=name=>hasCampaignName(name)&&name!==reviewCampaign&&!hasComma(name);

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
