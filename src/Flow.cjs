'use strict';
const Batch = require('./Batch.cjs');
const Boundary = require('./Boundary.cjs');
const Mapping = require('./Mapping.cjs');
const Flow=(()=>{
 const fail=s=>{throw Error(s)},same=(a,b)=>{const toString=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);return toString(a)===toString(b)};
 const label=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
 function publicURL(v){
  const q=Boundary.scrub(v);
  if(!q||q.removed||q.url!==v||!v.startsWith('https://')||/[\s\\]/.test(v))return '';
  const u=new URL(v);
  if(u.port||!u.hostname.includes('.')||/\.$/.test(u.hostname)||/(?:^|\.)(localhost|local|internal|lan|corp|home|test|invalid|example|onion)$|^[0-9.]+$|[:\[\]]/i.test(u.hostname)||/\/(?:admin|login|signin|logout|delete|api|oauth|console|manage|account|inbox|private|auth|download)(?:\/|\.|$)/i.test(u.pathname)||[...u.searchParams.keys()].some(k=>/pass|secret|sign|tok|auth|ticket|session|key|expire|access|action|delete/i.test(k)))return '';
  return u.href
 }
 function cleanAsset(name){
  return typeof name==='string'&&name.length>0&&name.length<250&&!/[\\:\x00-\x1f<>?"*|]/.test(name)&&!name.split('/').some(s=>!s||s.trim()!==s||s.startsWith('.')||s.endsWith('.'))
 }
 const imgExt=/\.(png|jpe?g|gif|webp)$/i;
 function fileInfo(f,field,img=false){
  if(!cleanAsset(f.name)||!(img?imgExt:/\.(png|jpe?g|gif|webp|zip|rar|pdf|docx?|xlsx?|pptx?)$/i).test(f.name))fail('文件格式或路径需人工确认');
  if(!Number.isSafeInteger(f.size)||f.size<1||f.size>5*1024*1024)fail('文件为空或超过单文件 5 MB 上限');
  const ext=f.name.split('.').pop().toLowerCase(),mime=({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',pdf:'application/pdf',zip:'application/zip',rar:'application/vnd.rar',doc:'application/msword',xls:'application/vnd.ms-excel',ppt:'application/vnd.ms-powerpoint',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'})[ext];
  if(field.accept&&!field.accept.toLowerCase().split(',').map(q=>q.trim()).some(q=>q==='.'+ext||q===mime||q===mime.split('/')[0]+'/*'))fail('控件不接受 '+ext+' 格式');
  return mime
 }
 function checkBytes(name,bytes){
  const ext=name.split('.').pop().toLowerCase(),head=[...bytes.slice(0,16)].map(n=>n.toString(16).padStart(2,'0')).join('');
  const ok={png:/^89504e470d0a1a0a/,gif:/^474946383[79]61/,jpg:/^ffd8ff/,webp:/^52494646.{8}57454250/,pdf:/^255044462d/,zip:/^504b0304/,rar:/^526172211a07/,ole:/^d0cf11e0a1b11ae1/};
  const kind=/^(?:doc|ppt|xls)$/.test(ext)?'ole':/^(?:docx|pptx|xlsx)$/.test(ext)?'zip':ext==='jpeg'?'jpg':ext;
  if(!ok[kind]?.test(head))fail('文件头与扩展名不符，请验证原件');
  return kind
 }
 const bodyCol=c=>Mapping.bodyNames.some(k=>Mapping.norm(c)===Mapping.norm(k));
 function article(j){
  if(!j.review?.blocks?.length)fail('需要完整原文');
  const blocks=j.review.blocks,parts=[],images=[],files=[];
  if(blocks.some(b=>b.role==='review'))fail('存在待核段落，请先改判');
  if(j.url){
   const heads=blocks.filter(b=>b.role==='title');
   if(heads.length!==1||Boundary.key(heads[0].text)!==Boundary.key(j.title))fail('原文须有唯一且与清单一致的主标题');
  }
  for(const b of blocks){
   if(['title','meta','drop'].includes(b.role))continue;
   if(b.role==='file'){
    if(!cleanAsset(b.local)||!j.files.includes(b.local))fail('第 '+b.no+' 段须绑定本行已列附件或明确排除');
    files.push(b.local);continue
   }
   if(b.role==='media'){
    if((b.kind!=='media'&&b.kind!=='image')||!['img','image',undefined].includes(b.mediaType))fail('第 '+b.no+' 段不是可转存的图片');
    const local=b.local||'',src=local?'':publicURL(b.src);
    if(local?!cleanAsset(local)||!imgExt.test(local):!src)fail('第 '+b.no+' 段需提供本地图片或正式图片地址');
    images.push({no:b.no,local,src});parts.push({tag:'img',no:b.no,alt:typeof b.alt==='string'?b.alt.slice(0,180):''});continue
   }
   if(b.role!=='body'||['file','media','image','video','pagination'].includes(b.kind))fail('第 '+b.no+' 段不能用占位符代替媒体或附件');
   if(b.kind==='table'){
    if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>350||b.complex||b.rows.some(r=>!Array.isArray(r)||!r.length||r.length>60||r.some(c=>typeof c?.text!=='string'||!Number.isInteger(c.rs)||!Number.isInteger(c.cs)||c.rs<1||c.cs<1||c.rs>350||c.cs>60)))fail('复杂表格或文字占位，需人工核对');
    parts.push({tag:'table',rows:b.rows.map(r=>r.map(c=>({text:c.text,rs:c.rs,cs:c.cs,head:c.head===true})))});
   }else{
    if(b.links?.length||b.kind==='link'){
     if(!Array.isArray(b.runs)||!b.runs.some(t=>t.href)||b.runs.some(t=>typeof t?.text!=='string'||(t.href&&!publicURL(t.href)))||label(b.runs.map(t=>t.text).join(''))!==label(b.text))fail('第 '+b.no+' 段含未核实的链接');
    }
    const runs=(b.runs||[{text:b.text}]).map(x=>({text:String(x.text),href:x.href?publicURL(x.href):'',strong:x.strong===true,em:x.em===true}));
    if(label(runs.map(t=>t.text).join(''))!==label(b.text))fail('正文分段与原稿不一致');
    parts.push({tag:['h2','h3','h4','blockquote'].includes(b.tag)?b.tag:'p',runs});
   }
  }
  if(images.length>12)fail('单篇图片超过 12 张，请单独复核');
  if(!parts.some(x=>x.tag!=='img'))fail('无可核的文字或表格正文');
  return {parts,images,files}
 }
 function plan(j,m){
  const s=m.config.schema;
  if(Mapping.invalidSite(s))fail('模块、新增页或字段完整性未确认');
  if(!j.module||Mapping.norm(j.module)!==Mapping.norm(s.module))fail('目标模块不匹配');
  if(j.action!=='新增候选'||Batch.canonicalAction(j.verb,j.scope,j.kind==='article')!=='新增候选'||j.existing||j.list||!j.title.trim())fail('只处理标题明确的新增行，排除关联、已有、图解和列表');
  if(j.flags.length)fail(j.flags.join(' / '));
  if(new Set(j.fields.map(v=>Mapping.norm(v[0]))).size!==j.fields.length)fail('存在重名业务字段');
  if(j.notes.length)fail('先核对备注并整理新清单');
  if(!j.files.every(cleanAsset)||new Set(j.files).size!==j.files.length)fail('附件路径异常或重复');
  if(j.url&&(!j.url.startsWith('https://')||Boundary.scrub(j.url)?.url!==j.url))fail('请核对原文网址');
  const values=[],story=j.kind==='article'?article(j):null;
  let hasTitle=false,body=false,attachment=null;
  const imageFields=s.fields.filter(f=>!f.readOnly&&Mapping.imageSlot(f));
  if(story?.images.length&&imageFields.length!==1)fail('未识别唯一、独立的正文图片上传入口');
  for(const [idx,r] of m.rules.entries()){
   const f=s.fields[idx];
   if(Mapping.imageSlot(f)){if(f.required&&!story?.images.length)fail('缺正文图片');continue}
   const needed=f.required===true;
   if(/冲突|重复/.test(r.state))fail(f.label+' 存在映射冲突');
   if(!r.source){if(needed)fail(f.label+' 必填项未映射，含受保护的必填字段');continue}
   if(f.readOnly||Mapping.blocked.test(f.label)||f.type==='unknown')fail(f.label+' 不可自动操作');
   let v=Mapping.getValue(j,r.source);
   if(f.type==='file'){
    if(attachment||r.source!=='附件清单')fail('附件入口有歧义');
    if(needed&&!j.files.length)fail('缺必填附件');
    if(j.files.length>1&&!f.multiple)fail('上传入口不接受多附件');
    if(j.files.length)attachment=f;
    continue
   }
   if(story&&bodyCol(r.source)){
    if(body)fail('正文目标不唯一');body=true;
    if(!['textarea','richtext'].includes(f.type))fail('正文需要多行文本或富文本');
    if(f.type==='textarea'&&story.parts.some(p=>p.tag!=='p'||p.runs.some(r=>r.href||r.strong||r.em)))fail('当前文本框无法保留图文和表格');
    v=story.parts.map(p=>p.runs?.map(t=>t.text).join('')||p.rows?.flat().map(t=>t.text).join('')||'').join('\n');
    if(f.maxLength&&v.length>f.maxLength)fail(f.label+' 超出最大长度');
    if(f.type==='richtext'){values.push({id:f.id,type:f.type,parts:story.parts});continue}
   }
   if(!v){if(needed)fail(f.label+' 缺值');continue}
   if(v===j.title&&['text','textarea'].includes(f.type)&&!bodyCol(r.source))hasTitle=true;
   if(f.maxLength&&v.length>f.maxLength)fail(f.label+' 超出长度');
   if(!['richtext','textarea','multi'].includes(f.type)&&/[\r\n]/.test(v))fail(f.label+' 不能换行');
   if(f.type==='number'&&!/^-?(?:\d+|\d*\.\d+)$/.test(v))fail(f.label+' 不是数值');
   if(f.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))fail(f.label+' 邮箱格式异常');
   if(f.type==='url'||r.source==='原文链接'){const u=Boundary.scrub(v);if(!u||u.removed||!u.url.startsWith('https:'))fail(f.label+' 网址未核实')}
   if(['date','datetime'].includes(f.type)){
    const dt=v.replace(' ','T');
    if(!(f.type==='date'?/^\d{4}-\d\d-\d\d$/:/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/).test(dt)||isNaN(Date.parse(dt.slice(0,10)))||new Date(dt.slice(0,10)).toISOString().slice(0,10)!==dt.slice(0,10))fail(f.label+' 日期无效');
    v=dt.replace(/(T\d\d:\d\d):00$/,'$1')
   }
   if(f.type==='checkbox'){
    if(!['是','否','true','false','1','0'].includes(v))fail(f.label+' 需明确是否勾选');
    v=['是','1','true'].includes(v);if(needed&&!v)fail(f.label+' 必须勾选')
   }
   if(['select','multi','radio'].includes(f.type)){
    const vals=f.type==='multi'?v.split(/[;；]/).map(x=>x.trim()):[v];
    if(!f.options||new Set(vals).size!==vals.length||vals.some(x=>!x||/请选择/.test(x)||f.options.filter((o,i)=>o===x&&!f.unavailable[i]).length!==1))fail(f.label+' 缺少可用的唯一选项');
    v=vals
   }
   if(f.type==='richtext')values.push({id:f.id,type:f.type,parts:v.split(/\r?\n/).map(text=>({text})).map(x=>({tag:'p',runs:[x]}))});
   else values.push({id:f.id,type:f.type,value:v})
  }
  if(!hasTitle)fail('标题或名称必须有可回读的目标字段');
  if(story&&!body)fail('文章缺少正文映射');
  if(j.files.length&&!attachment)fail('无唯一附件入口');
  const used=new Set(m.rules.map(r=>r.source));
  const lost=j.fields.filter(([k,v])=>v&&!used.has(k)&&!(story&&bodyCol(k)&&body));
  if(lost.length)fail('以下非空列未映射，请核对工作副本 '+lost.map(x=>x[0]).join('、'));
  if(j.kind==='form'&&j.url&&!used.has('原文链接'))fail('网址列未映射');
  return {id:j.id,line:j.line,title:j.title,site:s.site,module:s.module,route:s.route,values,images:story?.images||[],imageField:imageFields[0]??null,files:j.files,attachment,draft:Mapping.actionsForDraft(s).length===1?Mapping.actionsForDraft(s)[0]:''}
 }
 function evaluate(j,m){
  try{const prepared=plan(j,m);return {id:j.id,line:j.line,prepared,issue:''}}
  catch(e){return {id:j.id,line:j.line,issue:e.message||'数据异常'}}
 }
 function key(p){return JSON.stringify([p.site,label(p.module),label(p.title)])}
 async function hash(v){
  const data=typeof v==='string'?new TextEncoder().encode(v):v;
  const webcrypto=globalThis.crypto || (typeof window==='undefined' && require('node:crypto').webcrypto);
  if(!webcrypto?.subtle)fail('此环境未提供 Web Crypto');
  return [...new Uint8Array(await webcrypto.subtle.digest('SHA-256',data))].map(c=>c.toString(16).padStart(2,'0')).join('')
 }
 const states={started:'已开始，待核查',image:'图片转存中',attachment:'附件处理中',filling:'正在填表',checked:'回读通过',saving:'已请求存草稿',uncertain:'结果待核，禁止重试',saved:'草稿已核实',cleared:'已人工确认未落库'};
 async function run(plans,io,mode='draft'){
  if(!['draft','prefill'].includes(mode)||!plans.length||mode==='prefill'&&plans.length!==1)fail('执行范围无效');
  if(new Set(plans.map(key)).size!==plans.length)fail('队列存在同名任务');
  const results=[];let nextPage=false;
  for(const p of plans){
   if(io.stop?.())break;
   const id=await hash(key(p)),signature=await hash(JSON.stringify([p.site,p.route,p.values,p.images,p.files,p.material||[],p.draft]));
   const old=await io.read(id);
   if(old&&old.state!=='cleared'){
    const action=old.state==='saved'&&old.signature===signature?'skip':'hold';
    results.push({id:p.id,action,number:old.number||''});io.notice?.(p,action,old);
    if(action==='hold')break;
    continue
   }
   if(mode==='draft'&&!p.draft)fail('缺明确的独立草稿按钮');
   if(mode==='prefill'&&(p.images.length||p.files.length))fail('仅预填不触碰上传控件');
   let rec=null;
   async function stage(state,extra={}){
    rec={...rec,state,time:new Date().toISOString(),signature,...extra};
    await io.write(id,rec);io.notice?.(p,state,rec)
   }
   function check(){if(io.stop?.())fail('已停止，先核查当前记录')}
   try{
    if(nextPage)await io.next(p);
    check();await io.before(p);check();
    if(mode==='draft')await stage('started');
    const hosted={};
    for(const im of p.images){
     check();await stage('image',{step:im.no});check();
     const dest=await io.image(p,im);
     if(!dest||new URL(dest).origin!==p.site||Object.values(hosted).includes(dest))fail('未获得唯一的站内图片回执');
     hosted[im.no]=dest;
    }
    if(p.files.length){check();await stage('attachment');check();await io.attach(p)}
    check();if(mode==='draft')await stage('filling');check();
    await io.fill(p,hosted);check();await io.verify(p,hosted);
    if(mode==='prefill'){results.push({id:p.id,action:'prefilled'});io.notice?.(p,'prefilled');break}
    await stage('checked');check();await stage('saving');check();
    const receipt=await io.save(p,hosted);
    if(!receipt||receipt.status!=='草稿'||receipt.title!==p.title||!/^[a-zA-Z0-9_-]{1,64}$/.test(receipt.number||'')||receipt.site!==p.site)fail('缺标题、编号和草稿状态的匹配回执');
    await stage('saved',{number:receipt.number});
    results.push({id:p.id,action:'saved',number:receipt.number});nextPage=true
   }catch(e){
    if(rec&&rec.state!=='saved')await stage('uncertain',{at:rec.state});
    results.push({id:p.id,action:rec?'uncertain':'halt',reason:e.message});io.notice?.(p,'halt',{reason:e.message});break
   }
  }
  return results
 }
 return {plan,evaluate,run,states,hash,key,label,publicURL,cleanAsset,checkBytes,fileInfo,same}
})();
module.exports = Flow;
