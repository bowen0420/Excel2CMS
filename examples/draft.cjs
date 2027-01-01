'use strict';
// Demonstrate a draft connector without a server. Only in-memory fictional data is used.
const {fromText,check,status,prepareDraft,Mapping,Flow}=require('..');
const assert=require('node:assert/strict');
const batch=fromText('目标模块,录入场景,操作,项目名称\n活动,表单,新增,纸艺体验日');
const binding=Mapping.bind({
  format:'cms-form-3', site:'https://cms.example.org',route:'/events/new',
  module:'活动',heading:'新增活动',page:'add',actions:['保存草稿'],
  fields:[{label:'项目名称',type:'text',required:true}]
},batch);
const job=batch.jobs[0];
check(job); // Simulates a reviewer approving this one demo record.
assert.equal(status(job),'done');
const plan=prepareDraft(job,binding);
const ledger=new Map();
let copy, writes=0;
const io={
  async read(key){return ledger.get(key);},
  async write(key,value){ledger.set(key,value);},
  async before(p){assert.equal(p.site,'https://cms.example.org');},
  async fill(p){copy=JSON.parse(JSON.stringify(p.values));},
  async verify(p){assert.deepEqual(copy,p.values);},
  async save(p){
    writes++;
    return {site:p.site,title:p.title,status:'草稿',number:'DEMO-1'};
  }
};
async function demo(){
  const first=await Flow.run([plan],io,'draft');
  const again=await Flow.run([plan],io,'draft');
  assert.equal(first[0].action,'saved');
  assert.equal(again[0].action,'skip');
  assert.equal(writes,1);
  console.log(JSON.stringify({first,again,writes}));
}
demo().catch(err=>{console.error(err);process.exitCode=1;});
