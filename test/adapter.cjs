'use strict';
const assert = require('node:assert/strict');
const api = require('..');
const clone = obj => JSON.parse(JSON.stringify(obj));
const schema = {format:'cms-form-3',site:'https://cms.example.org',route:'/events/add',
  page:'add',module:'活动',actions:['保存草稿','预览'],fields:[
    {label:'项目名称',type:'text',required:true},{label:'日期',type:'date'},
    {label:'状态',type:'text',readOnly:true}]};
const batch=api.fromText('目标模块,录入场景,操作,项目名称,日期\n活动,表单,新增,纸艺课,2027-02-01');
const job=batch.jobs[0],binding=api.Mapping.bind(schema,batch);
function make({live=clone(schema),blank=true,mismatch=false,invalid=false}={}) {
  const map=new Map(),events=[];
  const ledger={read:key=>map.get(key),write:(key,entry)=>map.set(key,entry)};
  let copy;
  const driver={
    snapshot(){events.push('snapshot');return {schema:live,blank};},
    fill(packet){events.push('fill');copy=clone(packet.fields);packet.fields[0].value='changed by driver';},
    readBack(){events.push('read');return mismatch?[]:copy;},
    saveDraft(packet,key){
      events.push('save');
      assert.match(key,/^[a-f0-9]{64}$/);
      return {site:packet.site,title:packet.title,status:invalid?'已发布':'草稿',number:'DEMO-12'};
    }
  };
  return {events,driver,ledger,adapter:api.createCMSAdapter({schema,driver,ledger})};
}
async function test(){
  assert.throws(()=>api.draftPacket(job,binding),/确认复核/);
  api.check(job);
  const packet=api.draftPacket(job,binding);
  assert.equal(packet.format,'excel2cms-draft-1');
  assert.deepEqual(packet.fields.map(x=>x.label),['项目名称','日期']);
  assert.equal(packet.fields[0].value,'纸艺课');
  const {events,adapter}=make();
  assert.equal((await adapter.run(job,binding)).action,'prefilled');
  assert.deepEqual(events,['snapshot','fill','snapshot','read']);
  assert.equal((await adapter.run(job,binding,'draft')).action,'saved');
  assert.equal((await adapter.run(job,binding,'draft')).action,'skip');
  assert.equal(events.filter(x=>x==='save').length,1);
  assert.equal(job.title,'纸艺课');
  await assert.rejects(adapter.run(job,binding,'publish'),/仅支持/);
  const altered=clone(job);altered.fields.find(([k])=>k==='日期')[1]='2027-02-02';
  assert.equal((await adapter.run(altered,binding,'draft')).action,'hold');
  for(const cfg of [{blank:false},{live:{...schema,route:'/other'}},{live:{...schema,partial:true}},
                   {live:{...schema,fields:[...schema.fields].reverse()}}]){
    const port=make(cfg);
    assert.equal((await port.adapter.run(job,binding,'draft')).action,'halt');
    assert.deepEqual(port.events,['snapshot']);
  }
  for(const cfg of [{mismatch:true},{invalid:true}]){
    const port=make(cfg);
    assert.equal((await port.adapter.run(job,binding,'draft')).action,'uncertain');
    assert.equal((await port.adapter.run(job,binding,'draft')).action,'hold');
    assert.equal(port.events.filter(x=>x==='save').length,cfg.invalid?1:0);
  }
  const changed=clone(schema), drift=make({live:changed});
  drift.driver.readBack=()=>{changed.route='/other';return packet.fields;};
  assert.equal((await drift.adapter.run(job,binding,'draft')).action,'uncertain');
  assert.ok(!drift.events.includes('save'));
  const racing=make();
  const first=racing.adapter.run(job,binding,'draft');
  await assert.rejects(racing.adapter.run(job,binding,'draft'),/执行中/);
  await first;
  const noLedger=api.createCMSAdapter({schema,driver:make().driver});
  await assert.rejects(noLedger.run(job,binding,'draft'),/日志/);
  const wrong=api.Mapping.bind({...schema,site:'https://different.example.org'},batch);
  await assert.rejects(adapter.run(job,wrong),/配置/);
  assert.throws(()=>api.createCMSAdapter({schema:{...schema,route:'//other'},driver:make().driver}),/路径/);
  console.log('通过 · 通用适配器、预填、字段回读、页面变化、草稿回执、并发与幂等保护');
}
test().catch(err=>{console.error(err);process.exitCode=1;});
