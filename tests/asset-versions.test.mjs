import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('a changed module invalidates both entrypoint and dependency URLs, and unchanged builds are stable',()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'budget-assets-'));try{const dist=path.join(root,'dist');fs.mkdirSync(dist);fs.writeFileSync(path.join(dist,'app.js'),"import * as C from './core.js'; import * as W from './workspaces.js'; import {readRoot} from './storage.js';");for(const name of ['core.js','workspaces.js','storage.js','style.css'])fs.writeFileSync(path.join(dist,name),'initial');fs.writeFileSync(path.join(dist,'index.html'),'<link href="./style.css"><script src="./app.js"></script>');const script=fileURLToPath(new URL('../scripts/stamp-assets.mjs',import.meta.url));const run=()=>execFileSync(process.execPath,[script,root],{encoding:'utf8'}).trim();const first=run();assert.equal(run(),first);fs.writeFileSync(path.join(dist,'core.js'),'changed export');const next=run();assert.notEqual(next,first);assert.ok(fs.readFileSync(path.join(dist,'app.js'),'utf8').includes('./core.js?v='+next));assert.ok(fs.readFileSync(path.join(dist,'index.html'),'utf8').includes('./app.js?v='+next));assert.ok(fs.readFileSync(path.join(dist,'index.html'),'utf8').includes('./style.css?v='+next));}finally{fs.rmSync(root,{recursive:true,force:true});}});
