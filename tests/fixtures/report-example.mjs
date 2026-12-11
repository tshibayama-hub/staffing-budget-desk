import * as C from '../../dist/core.js';
import * as W from '../../dist/workspaces.js';
import * as F from '../../dist/features.js';
import * as P from '../../dist/pivot.js';
import * as Sim from '../../dist/simulation.js';
import * as UI from '../../dist/pivot-ui.js';
import * as SA from '../../dist/sa-core.js';

export function example({singleId=false}={}){
 let csv='求人,企業名,キャンペーン,参照番号,求人URL,カテゴリー,表示回数,クリック数,応募数,費用\n事務 c001,デモ会社Ａ,事務,a,https://example.test/a,"001,J1",1000,100,2,14000\n入力 c001,デモ会社Ａ,事務,b,https://example.test/b,"001,J2",200,20,0,6000\n受付 c002,デモ会社Ｂ,受付,c,https://example.test/c,"002,J3",200,10,1,1000';
 if(singleId)csv=csv.replace(',J2',',J1');
 const current=C.makeDataset({id:'now',name:'デモ広告202611.csv',start:'2026-11-01',end:'2026-11-12',csv}),previous=C.makeDataset({id:'old',name:'デモ広告202610.csv',start:'2026-10-01',end:'2026-10-31',csv:csv.replace('14000','10000')});
 const root=W.emptyRoot();root.companies[0].name='デモ会社';root.companies[0].branches[0].name='デモ支店';const state=W.activeData(root);state.datasets=[previous,current];state.current=current.id;state.previous=previous.id;state.caseGrouping={mode:'code',prefix:'c'};state.ageReference={min:'',max:59};state.pivotSettings={...P.defaults(state),axes:['workId','title']};
 state.sa.briefs.branch={...SA.blankBrief(),definition:'必要資格と勤務条件を確認'};
 const record=(id,key,route,qualification)=>({id:id.repeat(64),url:'https://example.test/'+key,date:'2026-11-02',received:'2026-11-02',route,qualification,age:40,tokens:[id.repeat(64)],status:'',campaignCode:'',title:'',workId:'',management:''});
 state.applicantFiles=[{id:'app-file',name:'デモ応募者202611.csv',month:'2026-11',rows:[record('1','a','Indeed','valid'),record('2','a','Indeed','invalid'),record('3','b','Google','valid'),record('4','c','Indeed','valid')]}];
 const observation={...Sim.blankObservation(),people:'100',newPeople:'40',tracked:['contact','newRegistered','interview','referred','decided'],counts:{...Sim.blankObservation().counts,contact:'60',newRegistered:'30',interview:'30',referred:'15',decided:'5'},asOf:'2026-11-17',status:'complete',aligned:true,note:'デモ用の支店全体の応募者を追跡'};
 state.branchSimulation={...Sim.blankBook(),observations:{now:observation},plans:{'month:2026-11':{...Sim.blankPlan('now'),editor:'simple',basis:'input',scenarioCPA:'7000',scenarioRate:'10',target:'10',budget:'500000'}}};
 const action={id:'demo-action',date:'2026-11-17',scope:'branch',targetLabel:'デモ支店',kind:'proposal',status:'draft',title:'勤務条件を確認',evidence:'デモ実績',change:'お客様と条件を確認する',owner:'担当者',due:'2026-11-30',evaluation:'応募数と歩留まり',result:'',audience:'customer'};
 state.sa.actions=[action,{...action,id:'demo-internal',title:'内部限定メモ',audience:'internal'}];
 const entities=C.entities(state.datasets),options={query:'',filter:'all',statusFilter:'all',onlyCurrent:true,sort:'spend',sortDir:-1,page:0,showDiff:true};
 const hooks={state:()=>state,datasets:()=>state.datasets,entities:()=>entities,evalIds:()=>[state.current],scope:()=> 'demo/branch',place:()=> 'デモ会社／デモ支店',summarizeRows:F.summarizeRows,sharedCampaignNames:F.sharedCampaignNames,page:()=>0,setPage:()=>{},rulesPanel:()=>'',delta:()=>'',badge:()=>''};
 F.configure(hooks);UI.configure(hooks);
 const summarize=(rows,id,options)=>F.summarizeRows(rows,{datasetId:id,...options}).values;
 return {root,state,current,previous,entities,hooks,options,summarize};
}
