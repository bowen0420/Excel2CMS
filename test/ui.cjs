'use strict';
// Unit-level test of our bundled source using small DOM test doubles. No browser or network.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {TextDecoder,TextEncoder}=require('node:util');
const {Blob}=require('node:buffer');
const {URL}=require('node:url');
const api=require('..');
const html=fs.readFileSync(__dirname+'/../dist/index.html','utf8');
assert.doesNotMatch(html,/<script\b[^>]*\bsrc\s*=/i);
assert.match(html,/connect-src 'none'/);
assert.match(html,/id="initial-state">null</);
const js=new vm.Script(html.split('<script>')[1].split('</script>')[0]);
const downloads=[];
class FakeURL extends URL{
  static createObjectURL(blob){downloads.push(blob);return 'blob:demo';}
}
function start(state){
  const dom=new Map(),handlers={};
  function id(name){
    if(!dom.has(name))dom.set(name,{
      textContent:'',innerHTML:'',value:'',dataset:{},classList:{toggle(){},remove(){}},
      close(){this.open=false;},showModal(){this.open=true;},focus(){},scrollIntoView(){},
      append(){},click(){},remove(){}
    });
    return dom.get(name);
  }
  id('initial-state').textContent=JSON.stringify(state);
  const document={getElementById:id,addEventListener(k,fn){handlers[k]=fn;},
    body:id('body'),createElement:id,querySelector:id};
  js.runInNewContext({document,window:{addEventListener(){}},TextDecoder,TextEncoder,URL:FakeURL,Blob,crypto:require('node:crypto').webcrypto,
    setTimeout(){},clearTimeout(){},matchMedia:()=>({matches:false})},{timeout:5000});
  const fire=(act,num=0)=>{
    const target={dataset:{act,id:String(num)}};
    handlers.click({target:{closest:()=>target}});
    assert.doesNotMatch(id('modal').innerHTML,/暂时无法完成/);
    assert.equal(id('error').textContent,'');
  };
  return {id,fire,handlers};
}
async function demo(){
  const {id,fire,handlers}=start(null);
  assert.match(id('heading').innerHTML,/演示数据/);
  assert.match(id('summary').innerHTML,/<strong>12<\/strong>/);
  assert.match(id('summary').innerHTML,/<strong>6<\/strong>/);
  assert.match(id('detail').innerHTML,/第 7 段待判定/);
  fire('include');
  fire('pane-preview');
  assert.match(id('detail').innerHTML,/附录：周末共读书目/);
  assert.doesNotMatch(id('detail').innerHTML,/相关阅读/);
  fire('approve');
  if(id('modal').open)fire('forceReview');
  assert.match(id('detail').innerHTML,/撤销复核/);
  fire('packet');
  assert.match(id('modal').innerHTML,/单条草稿核对单/);
  assert.match(id('modal').innerHTML,/F001/);
  fire('packet-out');
  const packet=JSON.parse(await downloads.pop().text());
  assert.equal(packet.format,'excel2cms-draft-1');
  assert.equal(packet.line,2);
  assert.equal(packet.title,'春日阅读节活动安排');
  assert.ok(packet.fields.every(f=>!f.label.includes('审核')));
  fire('close');
  for(const expected of ['模拟填表和回读通过','已跳过重复保存']){
    fire('simulate');
    for(let i=0;i<100&&!id('modal').open;i++)await new Promise(resolve=>setTimeout(resolve,3));
    assert.match(id('modal').innerHTML,/DEMO-001/);
    assert.ok(id('modal').innerHTML.includes(expected));
    fire('close');
  }
  fire('export');fire('reviewed');
  const approved=JSON.parse(await downloads.pop().text());
  assert.equal(approved.records.length,3);
  assert.ok(approved.records[0].body.at(-1).includes('附录'));
  fire('save');
  const batch=api.restore(JSON.parse(await downloads.pop().text()));
  assert.equal(batch.jobs[7].line,9);
  assert.equal(batch.jobs[0].checked,true);
  fire('close');fire('nav-sources');
  assert.match(id('sourceRows').innerHTML,/引用 3 次/);
  await handlers.change({target:{id:'dup',dataset:{},checked:true}});
  assert.doesNotMatch(id('sourceRows').innerHTML,/S0001/);
  assert.match(id('sourceRows').innerHTML,/行 9/);
  fire('jump',7);fire('addstory');
  const sampleDoc=JSON.stringify(require('../examples/source.json'));
  const imported={id:'article',dataset:{},files:[{name:'sample.json',size:sampleDoc.length,
    async arrayBuffer(){return new TextEncoder().encode(sampleDoc).buffer;}}]};
  await handlers.change({target:imported});
  assert.match(id('modal').innerHTML,/网页提取预览/);
  fire('close');
  assert.match(id('detail').innerHTML,/待补充原文/);
  fire('addstory');await handlers.change({target:imported});fire('useSource');
  assert.match(id('detail').innerHTML,/古籍补纸/);
  fire('addstory');fire('sampleArticle');fire('applyStory');
  assert.match(id('detail').innerHTML,/古籍补纸/);
  fire('nav-mapping');
  assert.match(id('workspace').innerHTML,/已匹配 5 \/ 6/);
  const prior=id('workspace').innerHTML;
  const otherForm={...require('../examples/form.json'),route:'/articles/add'};
  await handlers.change({target:{id:'compareSchema',dataset:{},files:[{size:600,async text(){return JSON.stringify(otherForm);}}]}});
  assert.match(id('modal').innerHTML,/页面路径变化/);
  assert.equal(id('workspace').innerHTML,prior);
  fire('close');
  fire('nav-tasks');fire('filter-hold');
  assert.match(id('rows').innerHTML,/共 2 条/);
  fire('clear');fire('pgNext');assert.match(id('rows').innerHTML,/9–12/);
  fire('job',12);fire('remark');
  id('comment').value='检查字段';fire('saveRemark');
  fire('import');
  const text='标题,目标模块,操作类型\n<em>安全显示</em>,活动,新增';
  const file={size:text.length*3,name:'demo.csv',async arrayBuffer(){return new TextEncoder().encode(text).buffer;}};
  await handlers.change({target:{id:'input',dataset:{},files:[file]}});
  assert.match(id('modal').innerHTML,/确认导入/);
  id('sheetChoice').value='0';id('mode').value='auto';fire('parse');
  assert.match(id('rows').innerHTML,/&lt;em&gt;/);
  assert.doesNotMatch(id('rows').innerHTML,/<em>安全显示/);
  const binding=api.Mapping.bind(require('../examples/form.json'),batch);
  const next=start({batch,form:binding.config.schema,mapping:binding.config});
  assert.match(next.id('detail').innerHTML,/撤销复核/);
  assert.doesNotMatch(next.id('heading').innerHTML,/演示数据/);
  console.log('通过 · 单文件脚本、复核、导出、重复来源、补文、映射、翻页、CSV 导入及恢复进度（模拟 DOM）');
}
demo().catch(e=>{console.error(e);process.exitCode=1;});
