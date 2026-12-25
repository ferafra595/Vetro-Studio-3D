import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {planPolicy} from '../entitlements.js';
const source=p=>readFileSync(new URL('../public/'+p,import.meta.url),'utf8');
test('sidebar and deep navigation share the same tier restrictions and employee roles',()=>{
 const ctx=createContext({window:{addEventListener(){}},console});
 runInContext(source('app.js')+'\n'+source('control.js'),ctx);
 for(const [id,expected] of [
  ['essential',[false,false,false,false,false,false]],
  ['professional-v2',[true,true,true,true,false,false]],
  ['enterprise-v2',[true,true,true,true,true,true]]
 ]){
  ctx.me={role:'tenant',staffRole:'titolare',capabilities:planPolicy(id)};runInContext('S.me=me',ctx);
  const got=runInContext("['designer','cad','production','stockAnalytics','technical','never'].map(v=>v==='never'?planFeature('technicalExport'):a4Can(v))",ctx);
  assert.deepEqual(Array.from(got),expected,id);
  assert.equal(runInContext("['home','clients','quotesArchive','jobs','agenda','documents','receipts','stock','statistics'].every(a4Can)",ctx),true);
  const tabs=runInContext("navTabs('catalog')",ctx);
  assert.equal(tabs.includes('Libreria tecnica'),id==='enterprise-v2');
 }
 ctx.me={role:'tenant',staffRole:'commerciale',capabilities:planPolicy('enterprise-v2')};runInContext('S.me=me',ctx);
 assert.equal(runInContext("a4Can('technical')",ctx),false);
});

test('original Enterprise capability response remains compatible',()=>{
 const ctx=createContext({window:{addEventListener(){}},console});
 runInContext(source('app.js')+'\n'+source('control.js'),ctx);
 runInContext("S.me={role:'tenant',staffRole:'titolare',capabilities:{enterprise:true}}",ctx);
 assert.equal(runInContext("['production','technicalExport','finance'].every(planFeature)",ctx),true);
});
