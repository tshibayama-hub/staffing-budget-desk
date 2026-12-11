import {clean} from './core.js?v=8708d85663246715';

const listingLabels={
 paid:'有料掲載中',
 ended:'有料掲載終了',
 paused:'掲載停止中',
 closed:'非掲載',
 offCampaign:'有料キャンペーン対象外'
};

const csvCodes=new Map([
 ['募集中','paid'],['有料掲載中','paid'],['有料配信中','paid'],
 ['募集終了','ended'],['掲載終了','ended'],['closed','ended'],
 ['掲載停止中','paused'],['掲載停止','paused'],['停止中','paused'],['一時停止','paused'],
 ['非掲載','closed'],
 ['有料キャンペーン対象外','offCampaign'],['有料キャンペーン外','offCampaign'],['無料掲載中','offCampaign']
]);
const newestRows=new WeakMap();
export const listingNote='掲載状況は求人ごとの最新の登録CSVが基準です。募集終了は「有料掲載終了」と表示します。';

function observations(datasets){
 if(!newestRows.has(datasets)){
  const latest=new Map();
  const ordered=[...datasets].sort((a,b)=>a.end.localeCompare(b.end)||a.start.localeCompare(b.start)||String(a.updatedAt||'').localeCompare(String(b.updatedAt||'')));
  for(const dataset of ordered)for(const row of dataset.rows){
   const code=csvCodes.get(clean(row.status).toLowerCase());
   latest.set(row.key,code?{label:listingLabels[code],date:dataset.end}:null);
  }
  newestRows.set(datasets,latest);
 }
 return newestRows.get(datasets);
}

export function listingStatus(row,state){
 return observations(state.datasets).get(row.key)||null;
}

export function listingSummary(rows,state){
 const distinct=new Map(rows.map(row=>[row.key,row]));
 if(!distinct.size)return '';
 const labels=new Set([...distinct.values()].map(row=>listingStatus(row,state)?.label||''));
 if(labels.size===1)return [...labels][0];
 return labels.has(listingLabels.paid)?'一部有料掲載中':'';
}
