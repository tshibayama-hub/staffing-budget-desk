import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=path.resolve(process.argv[2]||process.cwd());
const dir=path.join(root,'dist');
const files=fs.readdirSync(dir).filter(name=>name.endsWith('.js')||name==='style.css').sort();
const data=new Map(files.map(name=>[name,fs.readFileSync(path.join(dir,name),'utf8')]));
for(const [name,content] of data)if(name.endsWith('.js'))data.set(name,content.replace(/(\.\/[a-z-]+\.js)(?:\?v=[a-f0-9]+)?/g,'$1'));
const hash=crypto.createHash('sha256');
for(const [name,content] of data){hash.update(name);hash.update(content);}
const version=hash.digest('hex').slice(0,16);
for(const [name,content] of data)if(name.endsWith('.js'))fs.writeFileSync(path.join(dir,name),content.replace(/(\.\/[a-z-]+\.js)/g,'$1?v='+version));
const index=fs.readFileSync(path.join(dir,'index.html'),'utf8').replace(/(\.\/(?:app\.js|style\.css))(?:\?v=[a-f0-9]+)?/g,'$1?v='+version);
fs.writeFileSync(path.join(dir,'index.html'),index);
process.stdout.write(version+'\n');
