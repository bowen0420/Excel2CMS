'use strict';
/* 使用包内同一映射和执行引擎，所有端口均接到内存，不访问网站或写文件。 */
const assert=require('node:assert/strict');
if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
const {Flow:F,Mapping:M,Batch:B,SheetReader:R,Boundary}=require('../src/index.cjs');
const sheet=s=>B.files(B.analyze(R.csv(s,',')[0]));
const base={format:'cms-form-3',site:'https://forms.example.invalid',route:'/events/add',heading:'新增活动',page:'add',actions:['保存草稿','发布'],fields:[
 {label:'项目名称',type:'text',required:true,maxLength:30},{label:'所在地区',type:'select',required:true,options:['请选择','东区','西区']},{label:'附件',type:'file',accept:'.pdf'},
 {label:'审核状态',type:'checkbox'}]};
const input=sheet('目标模块,录入场景,操作,申请项目名称,所属地区,附件\n活动,表单,新增,园区开放日,西区,日程.pdf\n活动,表单,新增,创业演讲,东区,\n活动,表单,新增,经验分享,西区,');
const mod=M.bind(base,input);
const records=input.jobs.map(j=>F.plan(j,mod)),copy=v=>JSON.parse(JSON.stringify(v));
const j=input.jobs[0];assert.equal(mod.config.schema.module,'活动');
assert.equal(records[0].values[1].value[0],'西区');
assert.equal(mod.rules[3].state,'保留原值');
for(const mutation of [f=>f.fields[1].options[2]='南区',f=>f.fields[1].unavailable=[false,true,false],f=>f.fields[2].accept='.docx',f=>f.fields[2].multiple=true,f=>f.route='/other',f=>f.fields[0].section='其他',f=>f.fields[0].anchor='txtNew',f=>f.fields[0].required=false,f=>f.page='edit',f=>f.partial=true]){
 const second=copy(base);mutation(second);assert.throws(()=>M.bind(second,input,mod.config))
}
assert.throws(()=>F.plan({...j,flags:['公式']},mod));
assert.throws(()=>F.plan({...j,verb:'关联政策'},mod));
assert.throws(()=>F.plan({...j,existing:'A100'},mod));
assert.throws(()=>F.plan({...j,files:['../附件.pdf']},mod));
assert.throws(()=>F.plan({...j,fields:[j.fields[0],['所属地区','北区']]},mod));
assert.throws(()=>F.plan({...j,fields:[...j.fields,['新字段','原值']]},mod));
assert.throws(()=>F.fileInfo({size:6*1024*1024,name:'试.pdf'},records[0].attachment));
assert.throws(()=>F.fileInfo({size:3,name:'试.xlsx'},records[0].attachment));
assert.throws(()=>F.checkBytes('试.pdf',[1,2,3]));
assert.equal(F.checkBytes('试.pdf',Buffer.from('%PDF-1.7')),'pdf');
for(const v of ['https://127.0.0.1/a','http://example.org/xx','https://example.org/login','https://example.org/x?session'+'id=abc','https://example.org:8443/a','data:text/html,a'])assert.equal(F.publicURL(v),'');
const multi=M.bind({...base,fields:[{type:'text',label:'负责人',section:'甲方'},{type:'text',label:'负责人',section:'乙方'}]},sheet('标题,甲方负责人,乙方负责人\n项目,甲,乙'));
assert.deepEqual(multi.rules.map(r=>r.source),['甲方负责人','乙方负责人']);
const art=sheet('目标模块,录入场景,操作类型,标题,原文链接,附件\n通知,文章,新增文章,园区通知,https://example.invalid/post/9,附件.pdf');
const schema={...base,heading:'添加通知',fields:[{label:'文章标题',type:'text',required:true},{label:'文章内容',type:'richtext',widget:'eWebEditor',required:true},{label:'正文图片',type:'file',accept:'image/*'},{label:'附件上传',type:'file',accept:'.pdf'},{label:'来源网址',type:'url'}]};
const am=M.bind(schema,art),a=art.jobs[0];
a.review=B.classify([{text:'园区通知',kind:'h1'},{text:'各单位：'},{text:'办理时限',kind:'table',rows:[[{text:'办理时限',head:true,rs:1,cs:2}]]},{text:'图一',kind:'media',local:'图一.png',mediaType:'img'},{text:'2026年12月20日'},{text:'实施方案'},{text:'第一条 办理。'},{text:'附件.pdf',kind:'file',local:'附件.pdf'},{text:'相关稿件：'},{text:'其他新闻'}],a.title,'本地测试');
assert.throws(()=>F.plan(a,am),/待核/);
for(const x of a.review.blocks)if(x.role==='review')x.role=x.text==='实施方案'?'body':'drop';
const article=F.plan(a,am);assert.equal(article.images[0].no,4);assert.equal(article.files[0],'附件.pdf');
assert.deepEqual(article.values[1].parts.map(p=>p.tag),['p','table','img','p','p','p']);
assert.ok(JSON.stringify(article.values).includes('第一条'));assert.ok(!JSON.stringify(article.values).includes('其他新闻'));
const q=copy(a);q.review.blocks[3].mediaType='video';assert.throws(()=>F.plan(q,am));
function mock(){
 const events=[],saved=new Map();
 const io={events,saved,read:async k=>saved.get(k),write:async(k,v)=>{saved.set(k,copy(v));events.push(v.state)},
  before:async()=>events.push('probe'),next:async()=>events.push('next'),
  image:async()=>base.site+'/media/pic.png',attach:async()=>events.push('files'),fill:async(p,h)=>{if(p.images.length)assert.equal(h[4],base.site+'/media/pic.png')},verify:async()=>events.push('verify'),
  save:async p=>{events.push('commit-'+p.title);return {title:p.title,status:'草稿',number:'D'+p.line,site:p.site}}
 };return io
}
async function go(){
 const io=mock(),all=[...records,article];
 const out=await F.run(all,io);assert.deepEqual(out.map(x=>x.action),Array(4).fill('saved'));
 assert.equal(io.events.filter(x=>x==='next').length,3);
 assert.equal(io.events.filter(x=>x==='attachment').length,2);
 assert.equal(io.events.filter(x=>x==='image').length,1);
 assert.deepEqual((await F.run(all,io)).map(x=>x.action),Array(4).fill('skip'));
 const changed=copy(records[0]);changed.values[0].value='变化';assert.equal((await F.run([changed],io))[0].action,'hold');
 const dry=mock();assert.equal((await F.run([records[1]],dry,'prefill'))[0].action,'prefilled');assert.deepEqual(dry.events,['probe','verify']);assert.equal(dry.saved.size,0);
 await assert.rejects(()=>F.run([records[0]],mock(),'prefill'));
 for(const label of ['保存','保存并发布','提交审核','上架','暂存','发布']){
  const record=F.plan(j,M.bind({...base,actions:[label]},input)),port=mock();
  await assert.rejects(()=>F.run([record],port));assert.equal(port.events.length,0)
 }
 for(const faulty of ['title','status','site','number']){
  const port=mock(),save=port.save;port.save=async p=>({...await save(p),[faulty]:faulty==='status'?'已发布':''});
  assert.equal((await F.run(records,port))[0].action,'uncertain');
  assert.equal((await F.run(records,port))[0].action,'hold');assert.equal(port.events.filter(s=>s.startsWith('commit-')).length,1)
 }
 const lost=mock(),save=lost.save;
 lost.save=async p=>{if(p.id===2)throw Error('断线');return save(p)};
 const stops=await F.run(records,lost);assert.deepEqual(stops.map(x=>x.action),['saved','uncertain']);
 assert.deepEqual((await F.run(records,lost)).map(x=>x.action),['skip','hold']);
 for(const rec of lost.saved.values())if(rec.state==='uncertain')rec.state='saved'; // 测试替身已取得新的草稿回执
 lost.save=save;assert.deepEqual((await F.run(records,lost)).map(x=>x.action),['skip','skip','saved']);
 for(const phase of ['before','image','attach','fill','verify','save']){
  const port=mock();port[phase]=async()=>{throw Error('中断')};
  assert.equal((await F.run([article],port))[0].action,phase==='before'?'halt':'uncertain');
  assert(!port.events.some(e=>e.startsWith('commit-')))
 }
 const stop=mock();stop.stop=()=>stop.events.includes('filling');
 assert.equal((await F.run([article],stop))[0].action,'uncertain');assert.ok(!stop.events.includes('saving'));
 const blocked=mock();blocked.write=async()=>{throw Error('断点不可用')};
 await assert.rejects(()=>F.run(records,blocked));assert.deepEqual(blocked.events,['probe']);
 console.log('通过 · 通用表单、同名分区、选项与路径变化、正文附文、图片和文件、4 条模拟草稿、6 种按钮拦截、4 类异常回执、6 个阶段故障、暂停与断点恢复。实际后台操作 0。')
}
go().catch(e=>{console.error(e);process.exitCode=1})
