import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ageReferenceStats,parseAgeReference,applicantStats,effectiveAgeReference,validateCampaignAgeReferences} from '../dist/applicants.js';
import {campaignKey} from '../dist/budgets.js';

const report={loaded:true,joined:[
 {entityKey:'a',campaign:'事務',age:59,duplicate:false},
 {entityKey:'b',campaign:'受付',age:59,duplicate:true},
 {entityKey:'a',campaign:'事務',age:60,duplicate:false},
 {entityKey:'a',campaign:'事務',age:null,duplicate:false},
 {entityKey:'b',campaign:'受付',age:30,duplicate:false}
]};
test('reference-age statistics are inclusive, deduplicated, scoped and explicit about unknown ages',()=>{
 const a=ageReferenceStats(report,{keys:['a'],range:{min:'',max:'59'}});
 assert.equal(a.people,3);assert.equal(a.known,2);assert.equal(a.unknown,1);assert.equal(a.count,1);assert.equal(a.share,.5);
 const all=ageReferenceStats(report,{range:{max:59}});
 assert.equal(all.count,2);assert.equal(all.known,3);assert.equal(all.share,2/3);
 const b=ageReferenceStats(report,{campaign:'受付',range:{min:30,max:30}});
 assert.equal(b.people,1);assert.equal(b.share,1);
 assert.equal('eligible' in report.joined[0],false);
 const valid=applicantStats(report);assert.equal(valid.qualified,null);assert.equal(valid.qualifiedRate,null);assert.equal(valid.qualifiedCPA,null);
});
test('no reference range, no matching people and unknown ages are not reported as zero percent',()=>{
 assert.equal(ageReferenceStats(report).share,null);
 assert.equal(ageReferenceStats(report,{keys:[],range:{max:59}}).share,null);
 const unknown=ageReferenceStats({loaded:true,joined:[{entityKey:'a',age:null,duplicate:false}]},{range:{max:59}});
 assert.equal(unknown.known,0);assert.equal(unknown.unknown,1);assert.equal(unknown.share,null);
 const notLoaded=ageReferenceStats({loaded:false,joined:[]},{range:{max:59}});assert.equal(notLoaded.count,null);assert.equal(notLoaded.known,null);
 assert.equal(ageReferenceStats(report,{keys:['a'],range:{max:20}}).share,0);
});
test('reference ranges accept zero and reject invalid or inverted bounds',()=>{
 assert.deepEqual(parseAgeReference({min:0,max:0}),{min:0,max:0,configured:true});
 for(const range of [{min:60,max:59},{min:-1},{max:121},{max:59.5},{max:'invalid'}])assert.throws(()=>parseAgeReference(range));
});
test('campaign-specific ranges pool underlying people, not average percentages, and unset campaigns remain unknown',()=>{
 const campaignRanges={
  [campaignKey('事務')]:{campaign:'事務',min:'',max:'60'},
  [campaignKey('受付')]:{campaign:'受付',min:'40',max:'49'}
 };
 const all=ageReferenceStats(report,{range:{max:59},campaignRanges,campaigns:['事務','受付']});
 assert.equal(all.mixed,true);assert.equal(all.count,2);assert.equal(all.known,3);assert.equal(all.unknown,1);assert.equal(all.share,2/3);
 const a=ageReferenceStats(report,{campaign:'事務',range:{max:59},campaignRanges});assert.equal(a.count,2);assert.equal(a.share,1);
 campaignRanges[campaignKey('受付')]={campaign:'受付',min:'',max:''};
 const missing=ageReferenceStats(report,{range:{max:59},campaignRanges,campaigns:['事務','受付']});assert.equal(missing.configured,false);assert.equal(missing.count,null);assert.equal(missing.share,null);
 assert.equal(ageReferenceStats(report,{keys:['a'],range:{max:59},campaignRanges,campaigns:['事務']}).share,1);
});
test('campaign age overrides follow a stable campaign ID, are validated, and can be removed to inherit the common range',()=>{
 const old='【求人ID-AB】旧名称',name='【求人ID-AB】新名称',ranges={[campaignKey(old)]:{campaign:old,min:30,max:49}};
 validateCampaignAgeReferences(ranges);assert.equal(effectiveAgeReference(name,{max:59},ranges).max,49);
 delete ranges[campaignKey(old)];assert.equal(effectiveAgeReference(name,{max:59},ranges).max,59);
 assert.throws(()=>validateCampaignAgeReferences({wrong:{campaign:name,max:49}}));
 assert.throws(()=>validateCampaignAgeReferences({[campaignKey(name)]:{campaign:name,min:50,max:49}}));
});
