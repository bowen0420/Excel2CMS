'use strict';
// Run only the extractor function on a synthetic public article tree.
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const api=require('..');
const manifest=require('../extension/manifest.json');
assert.deepEqual(manifest.permissions,['activeTab','scripting']);
assert.equal(manifest.host_permissions,undefined);
assert.equal(manifest.content_scripts,undefined);
new vm.Script(fs.readFileSync(__dirname+'/../extension/popup.js','utf8'));
const script=fs.readFileSync(__dirname+'/../extension/inspect.js','utf8');
function element(tag,text='',attrs={},children=[]){
  const nodes=text?[{nodeType:3,nodeValue:text}]:children;
  return {nodeType:1,localName:tag,childNodes:nodes,innerText:text,
    getAttribute:k=>attrs[k]||null,getClientRects:()=>[{}],
    contains:x=>nodes.includes(x),querySelector:()=>null};
}
const heading=element('h1','古籍修复体验课报名通知');
const body=element('article','',{},[heading,element('p','各位读者：'),element('script','excluded'),
  element('p','开放报名'),element('img','',{alt:'示意图',src:'hidden-image'}),
  element('p','',{},[element('a','资料.pdf',{href:'/private/hidden-file.pdf'})]),
  element('footer','页脚')]);
const url=require('../examples/source.json').url;
const context={URL,location:{href:url},getComputedStyle:()=>({}),
  document:{body,querySelectorAll:s=>s==='article'?[body]:s==='h1,#activity-name'?[heading]:[]}};
const inspect=vm.runInNewContext(script+'\ninspectCurrent',context);
const doc=inspect(url);
assert.equal(doc.format,'excel2cms-source-1');
assert.doesNotMatch(JSON.stringify(doc),/excluded|hidden-image|hidden-file/);
const batch=api.fromText(fs.readFileSync(__dirname+'/../examples/library.csv','utf8'));
const job=batch.jobs[6];
api.setArticle(job,doc);
assert.ok(job.review.blocks.some(b=>b.role==='media'));
assert.equal(job.review.blocks.at(-1).role,'drop');
assert.deepEqual(api.manuscript(job).attachments,['资料.pdf']);
assert.ok(inspect(url+'/different').error);
for(const value of ['http://library.example.org/a',url+'?token=x',url+'#personal','https://library.example.org/login']){
  context.location.href=value;
  assert.ok(inspect(value).error);
}
const formCode=fs.readFileSync(__dirname+'/../extension/form.js','utf8');
const view=element('form');
const control={...element('input','',{'aria-label':'文章标题'}),type:'text',required:true};
Object.defineProperty(control,'value',{get(){throw Error('读取了输入内容');}});
const choice={...element('select','',{'aria-label':'栏目名称'}),options:[{text:'未公开选择项'}]};
view.querySelectorAll=sel=>sel.startsWith('button')?[]:[control,choice];
context.document.forms=[view];
context.document.querySelector=()=>null;
context.location.href='https://cms.example.org/news/new';
const capture=vm.runInNewContext(formCode+'\ninspectForm',context);
const result=capture(context.location.href,'图书馆资讯');
assert.equal(result.fields.length,2);
assert.ok(result.partial);
assert.doesNotMatch(JSON.stringify(result),/未公开选择项/);
assert.equal(api.Mapping.bind(result,batch).rules[0].source,'标题');
context.document.forms.push(view);
assert.ok(capture(context.location.href,'图书馆资讯').error);
console.log('通过 · 扩展清单、模拟文章提取、媒体占位、附件识别、表单标签与地址限制');

// Distinguish repeated labels in different visible fieldsets and resolve local ARIA references.
context.document.forms=[view];
const aria=element('span','项目名称');
const legend=element('legend','报名信息');
const wrap=element('label','',{},[{nodeType:3,nodeValue:'联系人'},element('input')]);
const titleControl={...element('input','',{'aria-labelledby':'name'}),type:'text',
  closest:()=>({querySelector:()=>legend})};
const phone={...element('input'),labels:[wrap],type:'tel',readOnly:true};
const action=element('button','保存草稿');
for(const el of [titleControl,phone])Object.defineProperty(el,'value',{get(){throw Error('读取了字段值');}});
context.document.getElementById=id=>id==='name'?aria:null;
view.contains=x=>x===aria;
view.querySelectorAll=sel=>sel.startsWith('button')?[action]:[titleControl,phone];
const structured=capture(context.location.href,'活动');
assert.equal(structured.fields[0].section,'报名信息');
assert.equal(structured.fields[0].label,'项目名称');
assert.equal(structured.fields[1].label,'联系人');
assert.ok(structured.fields[1].readOnly);
assert.equal(structured.partial,false);
const compare=vm.runInNewContext(formCode+'\ncomparePacket',context);
const packets={format:'excel2cms-draft-1',site:structured.site,route:structured.route,module:'活动',
   fields:[{id:'F001',label:'项目名称',section:'报名信息',type:'text',value:'借阅日'}],files:[]};
assert.equal(compare(structured,packets).errors.length,0);
assert.ok(compare(structured,{...packets,fields:[{...packets.fields[0],section:'另一组'}]}).errors.length);
assert.throws(()=>compare(structured,{...packets,route:'/wrong'}),/不匹配/);
assert.throws(()=>compare(structured,{...packets,fields:[...packets.fields,...packets.fields]}),/重复/);
assert.ok(compare({...structured,partial:true},packets).errors.length);
view.querySelectorAll=sel=>sel.startsWith('button')?[action,action]:[titleControl,titleControl];
assert.ok(capture(context.location.href,'活动').partial);
console.log('通过 · ARIA 标签、分区、只读字段、核对单与站点路径限制');
