import template from './report-template.js?v=a101a13b47c5a2b6';
import {columnName} from './single-report.js?v=a101a13b47c5a2b6';

const encoder=new TextEncoder();
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationshipNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationshipNs='http://schemas.openxmlformats.org/package/2006/relationships';
const maxSheetHyperlinks=65530;
const xml=value=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const crcTable=Array.from({length:256},(_,i)=>{let n=i;for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
function zip(parts){
 const chunks=[],directory=[];let offset=0,centralSize=0;
 for(const [name,value]of Object.entries(parts)){
  const filename=encoder.encode(name),data=encoder.encode(value),crc=crc32(data),header=new Uint8Array(30+filename.length),view=new DataView(header.buffer);
  view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0x800,true);view.setUint16(12,33,true);view.setUint32(14,crc,true);view.setUint32(18,data.length,true);view.setUint32(22,data.length,true);view.setUint16(26,filename.length,true);header.set(filename,30);
  const central=new Uint8Array(46+filename.length),cv=new DataView(central.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,filename.length,true);cv.setUint32(42,offset,true);central.set(filename,46);
  chunks.push(header,data);directory.push(central);offset+=header.length+data.length;centralSize+=central.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,directory.length,true);v.setUint16(10,directory.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
 const out=new Uint8Array(offset+centralSize+22);let at=0;for(const part of [...chunks,...directory,end]){out.set(part,at);at+=part.length;}return out;
}
function worksheetXml(report){
 const {styleIds}=template,links=[];
 const rows=report.rows.map((row,index)=>`<row r="${index+1}" ht="${row.height||26}" customHeight="1"${row.level?` outlineLevel="${row.level}"`:''}>${row.cells.map((cell,col)=>{
  const reference=columnName(col)+(index+1),tinted=row.tone&&(row.accent===undefined||col===row.accent),toneStyle=tinted?`${row.tone}_${cell.style}`:cell.style;
  const gridStyle=row.grid?styleIds['grid_'+toneStyle]??styleIds['grid_'+cell.style]:undefined;
  const style=gridStyle??styleIds[toneStyle]??styleIds[cell.style]??styleIds.text,attrs=`r="${reference}" s="${style}"`;
  if(cell.url&&links.length<maxSheetHyperlinks)links.push({reference,target:cell.url,id:'rId'+(links.length+1)});
  if(cell.formula){const numeric=Number.isFinite(cell.value),value=numeric?`<v>${cell.value}</v>`:'<v></v>';return `<c ${attrs}${numeric?'':' t="str"'}>`+`<f>${xml(cell.formula)}</f>${value}</c>`;}
  if(cell.value===null||cell.value===undefined)return `<c ${attrs}/>`;
  if(typeof cell.value==='number'&&Number.isFinite(cell.value))return `<c ${attrs}><v>${cell.value}</v></c>`;
  return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${xml(cell.value)}</t></is></c>`;
 }).join('')}</row>`).join('');
 const count=report.rows.reduce((max,row)=>Math.max(max,row.cells.length),Math.max(8,report.widths.length));
 const freeze=report.freezeRows||0,firstCell='A'+(freeze+1);
 const pane=freeze?`<pane ySplit="${freeze}" topLeftCell="${firstCell}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${firstCell}" sqref="${firstCell}"/>`:'';
 const hyperlinks=links.length?'<hyperlinks>'+links.map(({reference,id})=>`<hyperlink ref="${reference}" r:id="${id}"/>`).join('')+'</hyperlinks>':'';
 const data=head+`<worksheet xmlns="${ns}" xmlns:r="${relationshipNs}"><sheetPr><outlinePr summaryBelow="0"/></sheetPr><dimension ref="A1:${columnName(count-1)}${report.rows.length}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="26"/><cols>${report.widths.map((width,index)=>`<col min="${index+1}" max="${index+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${report.autoFilter?`<autoFilter ref="${report.autoFilter}"/>`:''}${report.merges.length?`<mergeCells count="${report.merges.length}">${report.merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`:''}${hyperlinks}<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" scale="100"/></worksheet>`;
 const relationships=links.length?head+`<Relationships xmlns="${packageRelationshipNs}">${links.map(({id,target})=>`<Relationship Id="${id}" Type="${relationshipNs}/hyperlink" Target="${xml(target)}" TargetMode="External"/>`).join('')}</Relationships>`:null;
 return {data,relationships};
}
export function reportParts(report){
 const sheets=report.sheets||[report];
 if(!sheets.length)throw Error('出力するタブを選んでください。');
 const parts={
  '[Content_Types].xml':head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,index)=>`<Override PartName="/xl/worksheets/sheet${index+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  '_rels/.rels':head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':head+`<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((sheet,index)=>`<sheet name="${xml(sheet.name)}" sheetId="${index+1}" r:id="rId${index+1}"/>`).join('')}</sheets><calcPr calcId="191029" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>`,
  'xl/_rels/workbook.xml.rels':head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,index)=>`<Relationship Id="rId${index+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index+1}.xml"/>`).join('')+`<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  'xl/styles.xml':template.styles
 };
 for(const [index,sheet] of sheets.entries()){
  const {data,relationships}=worksheetXml(sheet),name='sheet'+(index+1)+'.xml';
  parts['xl/worksheets/'+name]=data;
  if(relationships)parts['xl/worksheets/_rels/'+name+'.rels']=relationships;
 }
 return parts;
}
export function reportXlsx(report){return zip(reportParts(report));}
