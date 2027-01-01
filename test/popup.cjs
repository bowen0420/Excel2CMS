'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('extension/popup.html','utf8');
const elements=new Map();
function element() {
  return {dataset:{},children:[],value:'',hidden:false,
    setAttribute(k,v){this[k]=v;},replaceChildren(){this.children=[];},
    append(...nodes){this.children.push(...nodes);},get childElementCount(){return this.children.length;}};
}
for(const [,id] of html.matchAll(/ id="([^"]+)"/g)) elements.set(id,element());
const get=id=>elements.get(id);
const article={...require('../examples/source.json'),extraction:{method:'正文标记',pagination:true}};
const form={...require('../examples/event-form.json'),issues:[]};
let tab={id:1,url:article.url},executeCalls=0,lastArgs,copy='';
const sandbox={document:{getElementById:get,createElement:element},navigator:{clipboard:{writeText(s){copy=s;}}},
  chrome:{tabs:{query:async()=>[tab]},scripting:{executeScript:async({target,func,args})=>{
    executeCalls++;lastArgs=args;assert.equal(target.tabId,tab.id);
    return [{result:func.name==='inspectForm'?form:article}];
  }}}};
for (const name of ['inspect','form','popup']) vm.runInNewContext(fs.readFileSync('extension/'+name+'.js','utf8'),sandbox);
async function test(){
  assert.equal(executeCalls,0);
  await get('read').onclick();
  assert.match(get('issues').textContent,/分页/);
  assert.equal(get('preview').children.length,article.blocks.length);
  get('filter').value='material';get('filter').onchange();
  assert.equal(get('preview').children.length,0);
  await get('copy').onclick();
  assert.equal(JSON.parse(copy).blocks.length,article.blocks.length);
  get('formTab').onclick();
  assert.ok(get('results').hidden);
  get('module').value=form.module;tab={id:1,url:form.site+form.route};
  await get('describe').onclick();
  assert.equal(get('preview').children.length,4);
  assert.deepEqual(Array.from(lastArgs),[tab.url,form.module]);
  const packet={format:'excel2cms-draft-1',site:form.site,route:form.route,module:form.module,files:[],
    fields:[{id:'F001',label:'项目名称',type:'text',section:'',value:'私有工作值'},
      {id:'F002',label:'联系方式',type:'tel',section:'',value:'另一个值'}]};
  const picked={target:{files:[{size:100,text:async()=>JSON.stringify(packet)}]}};
  await get('packet').onchange(picked);
  assert.match(get('comparison').textContent,/2 个字段标识一致/);
  assert.doesNotMatch(get('comparison').textContent,/私有工作值/);
  assert.equal(executeCalls,2);
  tab={id:1,url:form.site+'/other'};
  await get('copy').onclick();
  assert.equal(JSON.parse(copy).url,article.url);
  assert.ok(get('results').hidden);
  assert.match(get('status').textContent,/变化/);
  console.log('通过 · 模拟 Chrome API 的弹窗测试、分段筛选、核对单本地比对与切换页面后阻止导出');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
