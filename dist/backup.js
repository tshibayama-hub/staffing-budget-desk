export async function createBackup(root){
 const json=new Blob([JSON.stringify(root,(key,value)=>key==='applicantName'?undefined:value)],{type:'application/json'});
 if(typeof CompressionStream!=='function')return {content:json,extension:'.json'};
 const compressed=json.stream().pipeThrough(new CompressionStream('gzip'));
 return {content:await new Response(compressed,{headers:{'Content-Type':'application/gzip'}}).blob(),extension:'.json.gz'};
}

export async function readBackup(file){
 const magic=new Uint8Array(await file.slice(0,2).arrayBuffer());
 if(magic[0]!==0x1F||magic[1]!==0x8B)return JSON.parse(await file.text());
 if(typeof DecompressionStream!=='function')throw Error('圧縮バックアップに対応したブラウザーで読み込んでください。');
 try{
  const json=await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(json);
 }catch{
  throw Error('圧縮バックアップを読み込めません。ファイルを確認してください。');
 }
}
