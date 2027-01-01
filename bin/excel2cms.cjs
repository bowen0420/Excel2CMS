#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const sdk=require('../src/index.cjs');
const {Batch,SheetReader,Boundary,Mapping,Flow}=sdk;
const args=process.argv.slice(2),opts={};
function fail(msg){throw Error(msg)}
function file(p,limit=24*1024*1024){
 if(!p||!fs.lstatSync(p).isFile()||fs.statSync(p).size>limit)fail('文件不存在、是链接或超出限制');
 return p
}
function read(p,limit){return new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(file(p,limit)))}
function sheets(input){
 if(/\.xlsx$/i.test(input)){
  file(input);
  for(const exe of (process.platform==='win32'?['py','python','python3']:['python3','python'])){
   const r=spawnSync(exe,[...(exe==='py'?['-3']:[]),'-I','-B',path.join(__dirname,'xlsx_reader.py'),path.resolve(input)],{maxBuffer:96*1024*1024,encoding:'utf8',windowsHide:true});
   if(r.error?.code==='ENOENT')continue;
   if(r.status!==0)fail(r.stderr?.trim()||'读取工作簿失败，可改用 CSV');
   return JSON.parse(r.stdout)
  }
  fail('读取 XLSX 需要 Python 3，或改用 UTF-8 CSV')
 }
 if(/\.txt$/i.test(input))return [Batch.instructions(read(input))];
 if(!/\.(csv|tsv)$/i.test(input))fail('只读取 XLSX、UTF-8 CSV / TSV 和分行网址指令 TXT');
 const raw=read(input);
 return SheetReader.csv(raw,/\.tsv$/i.test(input)||raw.split('\n')[0].includes('\t')?'\t':',')
}
function listFiles(root){
 const all=[];let visited=0;
 if(!fs.lstatSync(root).isDirectory())fail('请指定普通附件目录');
 function scan(folder,depth){
  if(depth>20)fail('附件目录过深');
  for(const e of fs.readdirSync(folder,{withFileTypes:true})){
   if(e.isSymbolicLink()||e.name.startsWith('.'))continue;
   if(++visited>20000)fail('文件夹超过 2 万项，请分批');
   const p=path.join(folder,e.name);
   if(e.isDirectory())scan(p,depth+1);
   if(e.isFile())all.push({path:path.relative(root,p).split(path.sep).join('/'),size:fs.statSync(p).size});
  }
 }
 scan(root,0);return Batch.index(all)
}
function htmlTree(input) {
 for(const exe of (process.platform==='win32'?['py','python','python3']:['python3','python'])){
  const result=spawnSync(exe,[...(exe==='py'?['-3']:[]),'-I','-B',path.join(__dirname,'html_tree.py')],
    {input,encoding:'utf8',maxBuffer:24*1024*1024,timeout:12000,windowsHide:true});
  if(result.error?.code==='ENOENT')continue;
  if(result.status!==0)fail('HTML 无法解析或超过限制');
  return JSON.parse(result.stdout);
 }
 fail('解析 HTML 需要 Python 3');
}
function loadPages(b,dir){
 if(!fs.lstatSync(dir).isDirectory())fail('正文目录无效');
 let total=0;
 for(const j of b.jobs){
  if(!j.source||j.kind!=='article'||j.list||/关联|图解/.test(j.action)||j.review)continue;
  const names=['.txt','.json','.html','.htm'].map(ext=>j.source+ext).filter(name=>fs.existsSync(path.join(dir,name)));
  if(!names.length)continue;
  if(names.length>1){j.flags.push('同一来源有多份素材，请保留一份');continue;}
  const name=names[0],raw=read(path.join(dir,name),2000000);
  if((total+=raw.length)>5000000)fail('待复核正文超过 500 万字，请拆分');
  if(!name.endsWith('.txt')){
   try {
    const input=name.endsWith('.json')?JSON.parse(raw):sdk.extractArticle(htmlTree(raw),j.url);
    sdk.setArticle(j,input);
    j.review.method=name+' · '+j.review.method;
   } catch(e) {j.flags.push('本地来源未导入，'+(e instanceof SyntaxError?'JSON 格式无效':e.message));}
   continue;
  }
  const [url,...lines]=raw.replace(/\r\n?/g,'\n').split('\n');
  if(url.trim()!==j.url){j.flags.push('素材首行网址与来源不符，跳过');continue}
  const body=lines.join('\n');
  try{
   const parts=Boundary.plain(Batch.clean(body));
   for(const block of parts)if(/^〔(图|媒体|视频)/.test(block.text))block.kind='media';else if(/^〔附件/.test(block.text))block.kind='file';else if(/^〔表格/.test(block.text))block.kind='table';
   j.review=Batch.classify(parts,j.title,j.source+'.txt');
   j.review.warnings.push('本地文本仅供复核，请逐一对照原页链接、图片及表格。')
  }catch(e){j.flags.push('本地正文无法解析，'+e.message)}
 }
}
function main(){
 const usage='node bin/excel2cms.cjs FILE --list | --out NEW_FOLDER [--sheet NAME] [--header N] [--identity NAME] [--mode auto|form|article] [--module NAME] [--files FOLDER] [--pages FOLDER] [--limit N] [--form form.json] [--mapping mapping.json]';
 if(!args.length||args[0]==='--help'){console.log(usage);return}
 const input=args.shift();
 while(args.length){
  const k=args.shift();if(k==='--list'){opts.list=true;continue}
  if(!/^--(out|sheet|mode|header|identity|module|files|pages|limit|form|mapping)$/.test(k)||!args.length)fail(usage);
  opts[k.slice(2)]=args.shift()
 }
 for(const k of ['header','limit'])if(k in opts&&!/^[1-9]\d{0,5}$/.test(opts[k]))fail(k+' 需要为正整数');
 if(opts.mapping&&!opts.form)fail('复用配置前需通过 --form 提供本次表单结构，不能只用旧配置。');
 let b;
 if(/\.json$/i.test(input)){
  if(!opts.out||Object.keys(opts).some(k=>!['out','form','mapping'].includes(k)))fail('进度文件仅接受 --out、--form 和 --mapping。');
  if(fs.existsSync(opts.out))fail('请指定新的输出目录');
  b=sdk.restore(JSON.parse(read(input,48*1024*1024)));
 }else{
 const source=sheets(input);
 if(opts.list){console.log(JSON.stringify(source.map(s=>({sheet:s.name,rows:s.rows.length})),null,2));return}
 if(!opts.out)fail('需要用 --out 指定不存在的新输出目录');
 if(fs.existsSync(opts.out))fail('输出目录已存在，请换用新目录，原有内容未改动');
 if(!opts.sheet&&source.length!==1)fail('请选择一个工作表 --sheet，候选为 '+source.map(s=>s.name).join(' / '));
 const sheet=opts.sheet?source.find(s=>s.name===opts.sheet):source[0];
 if(!sheet)fail('指定工作表不存在或不可见');
 b=Batch.analyze(sheet,opts);
 if(opts.limit){
  const keep=new Set([...new Set(b.jobs.map(j=>sheet.name==='文本指令'?j.origin:j.line))].slice(0,Number(opts.limit)));
  b.jobs=b.jobs.filter(j=>keep.has(sheet.name==='文本指令'?j.origin:j.line));
 }
 Batch.files(b,opts.files?listFiles(opts.files):null);
 if(opts.pages)loadPages(b,opts.pages);
 }
 const json=JSON.stringify(b);if(Buffer.byteLength(json)>48*1024*1024)fail('结果超过 48 MB，请缩小批次');
 const result={'batch.json':json,'tasks.csv':Batch.csv(b),'sources.csv':Batch.sourceCsv(b)};
 
 const roles={body:'正文',title:'标题',meta:'元数据',review:'待核',drop:'排除候选',file:'附件',media:'媒体'};
 result['review.txt']=b.jobs.filter(j=>j.review).map(j=>{
  const bl=j.review.blocks,keep=bl.filter(k=>k.role==='body');
  return ['任务 '+j.id+'　表格行 '+j.line+'　原文行 '+j.origin+'　'+j.title,j.url,...j.review.warnings,'建议起点 '+(keep[0]?.no||'待定')+'　建议终点 '+(keep.at(-1)?.no||'待定'),...bl.map(k=>k.no+' 〔'+roles[k.role]+'〕 '+k.text+'\n    '+k.why)].join('\n')
 }).join('\n\n')||'暂未导入正文。核对 sources.csv 后，仅在授权范围内通过浏览器取得原文。';
 let mapped=null;
 if(opts.form){
  const form=JSON.parse(read(opts.form,1000000));
  if(form.format!=='cms-form-3')fail('请提供 cms-form-3 表单结构，而非旧映射文件。');
  const prev=opts.mapping?JSON.parse(read(opts.mapping,2000000)):null;
  const m=Mapping.bind(form,b,prev);
  result['form.json']=JSON.stringify(m.config.schema,null,2);
  result['mapping.json']=JSON.stringify(m.config,null,2);
  result['mapping.csv']=Mapping.csv(m);
  
  result['coverage.csv']=Mapping.coverage(b,m);
  const checks=b.jobs.map(j=>{
    const {issue,prepared}=Flow.evaluate(j,m),flags=[];
    if(issue)flags.push(issue);
    if(!j.checked)flags.push(j.kind==='article'?'需逐段核稿':'需确认复核');
    if(j.checks?.length)flags.push(...j.checks);
    if(j.files.length&&j.attachments.some(a=>a.state!=='名称匹配'))flags.push('附件尚未匹配');
    if(!Mapping.actionsForDraft(m.config.schema).length)flags.push('缺明确草稿按钮');
    return [j.id,j.line,j.title,j.action,prepared?.values.length??'',prepared?.images.length??'',j.files.length,prepared?.draft||'',flags.join(' / ')||'待在当前新增页核验与授权']
  });
  result['execution-check.csv']=Batch.table([['任务号','行号','标题','处理方式','字段数','图数','附件数','草稿动作','预检结论'],...checks]);
  const stats=b.jobs.map(j=>Mapping.assess(j,m));
  mapped={profile:m.config.schema.profile,module:m.config.schema.module,fields:m.rules.length,matched:m.rules.filter(x=>x.source).length,requiredGaps:m.rules.filter(r=>r.required&&!r.source&&r.state!=='保留原值').length,excluded:stats.filter(r=>r.skip).length,needsReview:stats.filter(r=>!r.skip&&r.notes.length).length,reused:m.reused,warnings:m.warnings};
  result['mapping-summary.txt']=['只读映射预检',mapped.module+' / '+mapped.profile,'字段 '+mapped.fields+' 项，建议映射 '+mapped.matched+' 项，必填缺列 '+mapped.requiredGaps+' 项。','不适用 '+mapped.excluded+' 条，映射检查有提示 '+mapped.needsReview+' 条。','旧配置核对通过并复用 '+(mapped.reused?'是':'否'),'未使用的列 '+(m.unmatched.join('、')||'无'),...m.warnings,'未发现映射问题也不表示已获授权，未提交任何记录。'].join('\n');
 }
 const studio=path.join(__dirname,'../dist/index.html');
 const embedded = JSON.stringify({batch:b,form:result['form.json']?JSON.parse(result['form.json']):null,mapping:result['mapping.json']?JSON.parse(result['mapping.json']):null}).replace(/</g,'\\u003c');
 if(!fs.existsSync(studio))fail('请先执行 node tools/build.cjs');
 result['review.html']=fs.readFileSync(studio,'utf8').replace('id="initial-state">null<',()=> 'id="initial-state">'+embedded+'<');
 result['review-status.csv']=sdk.statusCSV(b);
 result['reviewed.json']=JSON.stringify(sdk.reviewed(b),null,2);
 fs.mkdirSync(opts.out,{mode:0o700});
 for(const [n,s] of Object.entries(result))fs.writeFileSync(path.join(opts.out,n),s,{flag:'wx',mode:0o600});
 console.log(JSON.stringify({sheet:b.sheet,tasks:b.jobs.length,forms:b.jobs.filter(j=>j.kind==='form').length,articles:b.jobs.filter(j=>j.kind==='article').length,sources:new Set(b.jobs.map(j=>j.url).filter(Boolean)).size,candidates:b.jobs.filter(j=>j.action==='新增候选').length,review:sdk.stats(b),withHints:b.jobs.filter(j=>Batch.pending(j).length||j.checks?.length).length,analyzed:b.jobs.filter(j=>j.review).length,output:opts.out,mapped,submitted:0}))
}
try{main()}catch(e){console.error(e.message);process.exitCode=1}

