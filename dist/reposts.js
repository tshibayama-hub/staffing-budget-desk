import * as C from './core.js?v=8708d85663246715';
import {selectableCampaign} from './campaign-routing.js?v=8708d85663246715';

export function repostKeys(datasets,links={},overrides={}){
 const signatures=new Map();
 for(const dataset of datasets)for(const row of dataset.rows){
  const key=C.resolveKey(row.key,links),title=C.clean(row.title),company=C.clean(row.company),pref=C.clean(row.pref),city=C.clean(row.city),category=C.categoryIds(row.category);
  // Work IDs and ad URLs can change on repost. Keep independently managed jobs separate.
  const signature=title&&(company||pref||city)&&selectableCampaign(row.campaign)&&category.jobStatus!=='ambiguous'
   ?JSON.stringify([title,company,pref,city,C.clean(row.employment),C.clean(row.occupation),row.campaign,C.norm(category.jobId),category.other.map(C.clean).sort(),C.clean(overrides[key]?.caseLabel)])
   :null;
  if(!signatures.has(key))signatures.set(key,signature);
  else if(signatures.get(key)!==signature)signatures.set(key,null);
 }
 const groups=new Map(),keys=new Map();
 for(const [key,signature] of signatures){
  if(!signature)continue;
  if(!groups.has(signature))groups.set(signature,[]);
  groups.get(signature).push(key);
 }
 for(const group of groups.values())if(group.length>1){
  const first=[...group].sort()[0];
  for(const key of group)keys.set(key,first);
 }
 return keys;
}

// Group report rows without replacing the original identifiers used by applicant matching.
export function combineReposts(entities,keys,{current,previous,links,overrides}){
 if(!keys.size)return entities;
 const groups=new Map();
 for(const entity of entities){
  const key=keys.get(entity.key)??entity.key;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(entity);
 }
 return [...groups.values()].map(members=>{
  if(members.length===1)return members[0];
  const history=members.flatMap(member=>member.history).sort((a,b)=>a.end.localeCompare(b.end)||a.start.localeCompare(b.start));
  const currentRows=history.filter(row=>row.datasetId===current),previousRows=history.filter(row=>row.datasetId===previous);
  const preferred=currentRows.length?currentRows:previousRows.length?previousRows:history;
  const active=preferred.findLast(row=>C.isActive({key:C.resolveKey(row.key,links),latest:row},overrides));
  const latest=active??preferred.at(-1);
  return {key:C.resolveKey(latest.key,links),latest,history,periods:new Set(history.map(row=>row.datasetId)),repostCount:members.length};
 });
}
