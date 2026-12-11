// Run a copy from an OS temporary directory linked to the primary runtime's dependencies.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const project=process.argv[2],outputDir=process.argv[3];
if(!project||!outputDir)throw Error('Provide absolute project and output paths.');
const {unzipXlsx}=await import(pathToFileURL(path.join(project,'dist/budgets.js')));
const wb=Workbook.create(),sheet=wb.worksheets.add('運用レポート');
sheet.showGridLines=false;
const styles={
 text:{font:{name:'Arial',size:11,color:'#243d49'},wrapText:true,verticalAlignment:'center'},
 label:{font:{name:'Arial',size:11,bold:true,color:'#243d49'},wrapText:true,verticalAlignment:'center'},
 title:{font:{name:'Arial',size:16,bold:true,color:'#163b48'},verticalAlignment:'center'},
 note:{font:{name:'Arial',size:11,color:'#536977'},wrapText:true,verticalAlignment:'center'},
 section:{fill:'#dceae9',font:{name:'Arial',size:13,bold:true,color:'#244b50'},verticalAlignment:'center'},
 header:{fill:'#244b50',font:{name:'Arial',size:11,bold:true,color:'#ffffff'},wrapText:true,horizontalAlignment:'center',verticalAlignment:'center'},
};
for(const [kind,format]of Object.entries({number:'#,##0',decimal:'#,##0.0',currency:'"¥"#,##0',percent:'0.00%'})){
 styles[kind]={font:{name:'Arial',size:11,color:'#243d49'},horizontalAlignment:'right',verticalAlignment:'center',numberFormat:format};
 styles['total'+kind[0].toUpperCase()+kind.slice(1)]={...styles[kind],font:{name:'Arial',size:11,bold:true,color:'#243d49'},fill:'#edf3f3'};
 if(kind!=='decimal')styles['input'+kind[0].toUpperCase()+kind.slice(1)]={...styles[kind],fill:'#fff1ce',font:{name:'Arial',size:11,color:'#245e9b'}};
}
styles.inputText={...styles.text,fill:'#fff1ce'};
styles.totalLabel={...styles.label,fill:styles.totalNumber.fill};
const detailRule={style:'thin',color:'#becbd6'},subtotalRule={style:'thin',color:'#7393ab'};
const grid={top:detailRule,bottom:detailRule,left:detailRule,right:detailRule};
const subtotalGrid={...grid,top:subtotalRule,bottom:subtotalRule};
const tableStyles=['text','label','number','decimal','currency','percent','totalNumber','totalDecimal','totalCurrency','totalPercent'];
for(const key of [...tableStyles,'header','note','totalLabel','inputText','inputNumber','inputCurrency'])styles[`grid_${key}`]={...styles[key],borders:key.startsWith('total')?subtotalGrid:grid};
const consecutiveApplicationFill='#ffe58f';
for(const [tone,fill]of Object.entries({case:'#e6eff8',repeat:consecutiveApplicationFill,within:'#e9f6ef',mixed:'#cbe5ff',outside:'#f1edf9',unconfirmed:'#fff5e3'})){
 styles[`${tone}_note`]={...styles.note,fill};
 for(const key of tableStyles){
  const style=`${tone}_${key}`;
  styles[style]={...styles[key],fill};
  styles[`grid_${style}`]={...styles[style],fill:tone==='case'?'#d4e4f1':fill,borders:tone==='case'||tone==='repeat'?subtotalGrid:grid};
 }
}
styles.grid_case_section={...styles.section,borders:subtotalGrid};
for(const key of ['section','label','totalNumber','totalDecimal','totalCurrency','totalPercent'])
 styles[`grid_campaign_${key}`]={...styles[key],fill:styles.section.fill,borders:subtotalGrid};
styles.caseCode={...styles.label,fill:'#e6eff8',font:{name:'Arial',size:12,bold:true,color:'#294d71'},verticalAlignment:'top',numberFormat:'@'};
styles.groupReference={...styles.caseCode,fill:'#edf3f7',font:{...styles.caseCode.font,size:11,color:'#995c00'},verticalAlignment:'center'};
styles.groupBlank={...styles.text,fill:'#ffffff'};
for(const [key,fill]of Object.entries({applicationsBothMonths:'#f6e8b8',noApplicationsTwoMonths:'#f9e2c8',noApplicationsThreeMonths:'#f3d6dd'})){
 styles[key]={...styles.label,fill};
 if(key==='applicationsBothMonths')styles[key].font={...styles.label.font,color:'#5e491c'};
 styles[`grid_${key}`]={...styles[key],borders:grid};
 styles[`grid_case_${key}`]={...styles[key],borders:subtotalGrid};
 if(key!=='applicationsBothMonths')for(const kind of tableStyles.filter(kind=>!['text','label'].includes(kind))){
  styles[`${key}_${kind}`]={...styles[kind],fill};
  styles[`grid_${key}_${kind}`]={...styles[`${key}_${kind}`],borders:grid};
 }
}
const lowShare={fill:'#e2dcf5',font:{...styles.percent.font,color:'#514276',bold:true}};
styles.grid_lowAgeShare={...styles.percent,...lowShare,borders:grid};
styles.grid_lowAgeShareTotal={...styles.totalPercent,...lowShare,borders:subtotalGrid};
const keys=Object.keys(styles);
sheet.getRange('A1:C'+keys.length).format.columnWidth=28;
for(let i=0;i<keys.length;i++){const cell=sheet.getRange('A'+(i+1));cell.values=[[keys[i]]];cell.format=styles[keys[i]];cell.format.rowHeight=32;}
wb.recalculate();await fs.mkdir(outputDir,{recursive:true});
const xlsx=await SpreadsheetFile.exportXlsx(wb),filename=path.join(outputDir,'report-style-template.xlsx');await xlsx.save(filename);
const entries=await unzipXlsx(await fs.readFile(filename)),xml=entries.get('xl/worksheets/sheet1.xml'),styleIds={};
for(let i=0;i<keys.length;i++){const match=xml.match(new RegExp('<(?:\\w+:)?c\\b([^>]*\\br="A'+(i+1)+'"[^>]*)>'));if(!match)throw Error('Style sample missing: '+keys[i]);styleIds[keys[i]]=Number(match[1].match(/\bs="(\d+)"/)?.[1]||0);}
const module='// Authored with Artifact Tool. Contains formatting only; no account data.\nexport default '+JSON.stringify({styles:entries.get('xl/styles.xml'),styleIds})+';\n';
await fs.writeFile(path.join(project,'dist/report-template.js'),module);
const preview=await wb.render({sheetName:'運用レポート',range:'A1:C'+keys.length,scale:1,format:'png'});await fs.writeFile(path.join(outputDir,'report-styles.png'),new Uint8Array(await preview.arrayBuffer()));
console.log(JSON.stringify({styles:keys.length,output:filename}));
