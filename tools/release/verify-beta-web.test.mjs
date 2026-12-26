import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { referencedAssets, verifyBetaWeb } from './verify-beta-web.mjs';

const index='<script src="main-ABC123.js"></script><link href="styles-XYZ456.css" rel="stylesheet"><script src="main-ABC123.js"></script>';
async function fixture(t) {
  const dir=await mkdtemp(path.join(tmpdir(),'atleta-release-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(path.join(dir,'assets'));
  await Promise.all([writeFile(path.join(dir,'index.html'), index),writeFile(path.join(dir,'main-ABC123.js'),'app'),writeFile(path.join(dir,'styles-XYZ456.css'),'css'),writeFile(path.join(dir,'assets','app-config.json'),'{}')]);
  return dir;
}

test('finds unique hashed root assets and config',()=>assert.deepEqual(referencedAssets(index),['index.html','assets/app-config.json','main-ABC123.js','styles-XYZ456.css']));
test('all equal gives match without contacting a live website',async t=>{
  const dir=await fixture(t);
  const report=await verifyBetaWeb(dir,[],async url=>new Response(await readFile(path.join(dir,url.pathname === '/' ? 'index.html' : url.pathname.slice(1)))));
  assert.equal(report.match,true); assert.equal(report.results.length,4);
});
test('mismatched content and non-200 each fail closed',async t=>{
  const dir=await fixture(t);
  const report=await verifyBetaWeb(dir,[],async url=>url.pathname.endsWith('.js')?new Response('other'):url.pathname.endsWith('.css')?new Response('not found',{status:404}):new Response(await readFile(path.join(dir,url.pathname === '/' ? 'index.html' : url.pathname.slice(1)))));
  assert.equal(report.match,false); assert.equal(report.results.filter(x=>!x.match).length,2);
});
test('invalid extra path is rejected before requests',async t=>{
  const dir=await fixture(t);
  await assert.rejects(verifyBetaWeb(dir,['../secrets'],async()=>{throw Error('unexpected request');}),/Invalid verification asset path/);
});
