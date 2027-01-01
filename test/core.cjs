'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const api=require('..');
const {Mapping,Batch,SheetReader}=api;
const fixture=name=>fs.readFileSync(__dirname+'/../examples/'+name,'utf8');
const fresh=()=>api.fromText(fixture('library.csv'));
const clone=v=>JSON.parse(JSON.stringify(v));
const tests=[];
function test(name,fn){tests.push({name,fn});}

test('CSV 引号、多行、制表符与坏表头',()=>{
  const rows=SheetReader.csv('\ufeff标题,备注\r\n"甲,乙","a\nb""c"\r\n丙,丁',',')[0].rows;
  assert.equal(rows[1].cells[1],'a\nb"c');
  assert.equal(rows[2].line,4);
  assert.equal(api.fromText('编号\t标题\n001\t纸艺').jobs[0].item,'001');
  assert.throws(()=>api.fromText('标题,标题\n1,2'),/同名/);
  assert.throws(()=>api.fromText('标题,备注\n"a,1'),/不成对/);
  assert.equal(api.fromText('说明\n主题,场地\n读书会,南楼',{header:2,identity:'主题'}).jobs[0].title,'读书会');
});
test('按网址归组同时保留每条关联用途',()=>{
  const batch=fresh();
  assert.deepEqual(api.stats(batch),{all:12,hold:4,ready:8,done:0});
  const refs=api.references(batch);
  assert.equal(refs.length,7);
  assert.deepEqual(refs[1].refs.map(j=>j.id),[2,3,8]);
  assert.equal(refs[1].refs[1].action,'查找关联');
  assert.equal(refs[1].refs[0].action,'新增候选');
  const list=api.fromText('新增文章：阅读节 https://library.example.org/read',{delimiter:'txt'});
  assert.equal(list.jobs[0].source,'S0001');
  const multi=api.fromText('标题,原文链接\n阅读节,https://library.example.org/a https://library.example.org/b');
  assert.equal(multi.jobs.length,2);
  assert.equal(multi.jobs[1].pos,'2');
});
test('附录人工判定、撤销与原始字段隔离',()=>{
  const b=fresh(), j=b.jobs[0];
  assert.throws(()=>api.check(j),/待判定/);
  api.setRole(j,7,'body');
  api.check(j);
  const first=api.reviewed(b).records[0];
  assert.equal(first.body.at(-1),'附录：周末共读书目');
  assert.ok(!JSON.stringify(first).includes('相关阅读'));
  assert.ok(!Mapping.getValue(j,'正文').includes('相关阅读'));
  api.setRole(j,7,'drop');
  assert.equal(api.status(j),'ready');
  assert.equal(api.reviewed(b).records.length,0);
  api.check(j);
  assert.ok(!Mapping.getValue(j,'正文').includes('附录'));
  assert.throws(()=>api.setRole(j,2,'__proto__'));
  for(const col of ['正文内容文本','文章内容','正文','BODY']){
    const c=api.fromText('标题,操作类型,'+col+'\n图书日,新增文章,"图书日\n各位读者：\n开放参观\n相关阅读"');
    api.check(c.jobs[0]);
    assert.ok(!JSON.stringify(api.reviewed(c)).includes('相关阅读'));
  }
});
test('附件同名、缺件、空文件、路径与重复匹配',()=>{
  const b=fresh(),j=b.jobs[4];
  const file={path:'a/报名表.csv',size:2};
  for(const [list,state] of [[[],'缺件'],[[file,{...file,path:'b/报名表.csv'}],'同名多份'],[[{...file,size:0}],'空文件'],[[file],'名称匹配']]){
    api.matchFiles(b,list);
    assert.equal(j.attachments[0].state,state);
    if(state!=='名称匹配')assert.throws(()=>api.check(j));
  }
  api.check(j);
  assert.deepEqual(api.reviewed(b).records[0].attachments,['报名表.csv']);
  api.matchFiles(b,[file]);
  assert.equal(j.checked,false);
  assert.equal(api.fromText('标题,附件\n甲,../a.pdf').jobs[0].attachments[0].state,'路径异常');
});
test('采集文件必须对应当前任务，原文变动重置人工确认',()=>{
  const j=fresh().jobs[6],source=require('../examples/source.json');
  assert.throws(()=>api.setArticle(j,{...source,url:'https://example.org/other'}),/不匹配/);
  api.setArticle(j,source);
  assert.equal(api.status(j),'ready');
  api.check(j);
  assert.throws(()=>api.setArticle(j,''));
  assert.equal(j.checked,true);
  api.setArticle(j,fixture('article.txt'));
  assert.equal(j.checked,false);
  assert.equal(api.manuscript(j).body.length,2);
  const other={...source,blocks:[{kind:'h1',text:'不同标题'},{text:'内文'}]};
  api.setArticle(j,other);
  assert.throws(()=>api.check(j),/原文标题/);
});
test('进度恢复、错误状态修正与损坏数据拒绝',()=>{
  const b=fresh();
  api.check(b.jobs[1]);
  assert.deepEqual(api.restore(clone(b)),b);
  b.jobs[0].checked=true;
  assert.equal(api.restore(clone(b)).jobs[0].checked,false);
  for(const edit of [x=>x.jobs[0].id=2,x=>x.jobs[4].files.pop(),x=>x.jobs[0].review.blocks[0].role='html',
    x=>x.jobs[0].url='javascript:void(0)',x=>x.jobs[0].source='wrong',x=>x.jobs[0].checks=[42]]){
    const corrupt=clone(b);edit(corrupt);assert.throws(()=>api.restore(corrupt));
  }
});
test('保护列、网址清理、临时停发与 CSV 特殊开头',()=>{
  const b=api.fromText('标题,密码,原文链接,备注\n甲,private-fixture,https://example.org/a?token=redacted-fixture&id=7,暂缓');
  assert.doesNotMatch(JSON.stringify(b),/private-fixture|redacted-fixture/);
  assert.equal(b.jobs[0].url,'https://example.org/a?id=7');
  assert.throws(()=>api.check(b.jobs[0]),/暂缓/);
  const raw=Batch.table([['=SUM(1)',' +2','-4','＠x','正常']]);
  assert.deepEqual(SheetReader.csv(raw,',')[0].rows[0].cells,["'=SUM(1)","' +2","'-4","'＠x",'正常']);
  const report=api.statusCSV(b);
  assert.match(report,/来源编号/);
  assert.match(report,/需处理/);
});
test('映射冲突、手动指定与变更后的复用拦截',()=>{
  const b=api.fromText(fixture('events.csv'));
  const template=require('../examples/event-form.json');
  const original=Mapping.bind(template,b);
  assert.equal(original.rules[1].state,'多列冲突');
  const m=Mapping.bind(template,b,null,{F002:'联系电话'});
  assert.equal(Mapping.bind(template,b,m.config).rules[1].source,'联系电话');
  assert.throws(()=>Mapping.bind({...template,route:'/old'},b,m.config));
  const form=require('../examples/form.json'), news=Mapping.bind(form,fresh());
  assert.equal(news.rules[5].state,'保留原值');
  assert.throws(()=>api.prepareDraft(b.jobs[0],original),/确认复核/);
  api.check(b.jobs[0]);
  assert.throws(()=>api.prepareDraft(b.jobs[0],original),/冲突/);
});
test('规则隔离、撤销复核、导出器与错误中止',()=>{
  const b=fresh(),job=b.jobs[1];
  api.check(job);
  const custom=api.createPipeline({rules:[copy=>{copy.title='changed';return copy.id===2?'检查详细地址':null;}],
    exporters:{titles:out=>out.records.map(x=>x.title)}});
  assert.deepEqual(custom.export(b,'titles'),[]);
  assert.equal(job.checked,true);
  custom.apply(b);
  assert.equal(job.checked,false);
  assert.equal(job.title,'城市书房开放时间调整');
  assert.equal(api.status(job),'hold');
  assert.throws(()=>custom.export(b,'toString'));
  const before=clone(b);
  assert.throws(()=>api.createPipeline({rules:[()=>({})]}).apply(b));
  assert.deepEqual(b,before);
});
test('不完整 XLSX 拒绝读取',async()=>{
  await assert.rejects(SheetReader.xlsx(new ArrayBuffer(12)));
  await assert.rejects(SheetReader.load({name:'bad.xls',size:1}));
});
(async()=>{
  for(const {name,fn} of tests) {
    try { await fn(); } catch(err) { console.error('失败 · '+name); throw err; }
  }
  console.log('通过 · '+tests.length+' 组核心 API 检查');
})().catch(e=>{console.error(e);process.exitCode=1;});
