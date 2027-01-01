'use strict';
const Boundary = require('./Boundary.cjs');
const Batch=(()=>{
 const t=s=>String(s??'').trim(), key=s=>t(s).normalize('NFKC').toLowerCase().replace(/[\s*＊：:\u200b]/g,'');
 const header={
  name:'标题|名称|资讯标题|新闻标题|稿件标题|咨询标题|问题标题|事项名称|title|企业名称|申请项目名称|推送标题|文章标题|政策名称|事项标题|服务事项名称|单位名称|项目名称|机构名称|综合体名称|姓名',
  item:'事项编号|事项ID|编号|咨询编号|问题编号|业务编号|序号|序号No.|记录编号|ID',verb:'指令|用途|操作类型|操作|任务类型',
  url:'链接|原文链接|原文网址|文章链接|外网原文|原文地址|来源网址|网址|URL',link:'跳转链接|跳转地址|链接地址',
  body:'文章内容|内容正文|候选正文|正文|正文内容|正文文本|文章正文|资讯内容|正文内容文本|body|article body',scope:'采集范围|正文范围',kind:'录入场景|场景|录入方式',mod:'目标模块|模块',
  origin:'原文行号|原始行号',trace:'来源编号|引用原行|引用次数|候选组号',pos:'链接序位',file:'附件|附件清单|文档附件|上传附件|附件路径|附件名|附件文件名|文件名|照片|封面|图片|封面图|附件文件|封面文件名|封面/附件',
  note:'备注|注意事项|核对备注|说明|批注|审核备注|录入要求',existing:'已有记录编号|后台编号|原记录编号'
 };
 const is=(h,k)=>header[k].split('|').some(v=>key(v)===key(h));
 const sensitive=/口令|密码|票据|密钥|验证码|令牌|身份证号|银行卡号|账号密码|password|authorization|sessionid|cookie|secret|token|api[ _-]?key|access[ _-]?key|passwd|private[ _-]?key/i;
 const clean=s=>t(s).replace(/https?:\/\/[^\s、，。；<>"“”]+/gi,u=>Boundary.scrub(u)?.url||'〔无效地址〕');
 const splitFiles=s=>t(s).split(/[;；|\r\n]+/).map(v=>v.trim().normalize('NFC')).filter(v=>v&&!/^(?:-|无|暂无|无附件)$/.test(v));
 function day(v,epoch){
  if(typeof v==='number'&&v>10000&&v<100000){const d=new Date((v-(epoch?24107:25569))*86400000);return d.toISOString().slice(0,v%1?19:10).replace('T',' ')}
  return t(v)
 }
 function canonicalAction(verb,scope,hasUrl){
  if(/删除|取消|撤回|更新|修改|覆盖|下架|已有新政|暂缓|待核|暂停|不发布/.test(verb))return '人工核对';
  if(/图解/.test(verb+scope))return '图解核对';
  if(/已有|关联|相关|仅链接/.test(verb+scope))return '查找关联';
  if(!verb)return hasUrl?'采集待核':'表单核对';
  return /^(?:新建|新增|添加|录入|导入)(?:政策|文章|记录|资讯|事项|表单)?$/.test(verb)?'新增候选':'人工核对'
 }
 function instructions(text){
  const x=Boundary.parse(text);
  if(x.bad.length)throw Error(x.bad.slice(0,4).join('；')+'。请整理不明确的行后重试。');
  const rows=[{line:1,cells:['原文行号','链接序位','操作类型','标题','原文链接','备注']}];
  for(const r of x.refs){
   const src=x.records[r.id-1];
   rows.push({line:rows.length+1,cells:[r.line,r.pos,r.verb,r.note?'':r.title,src.url,[r.note?r.title:'',src.removed?'网址已脱敏，请核实永久链接':''].filter(Boolean).join(' / ')]});
  }
  return {name:'文本指令',rows};
 }
 function analyze(sheet,options={}){
  const mode=options.mode||'auto',first=Number(options.header||0);
  if(!['auto','form','article'].includes(mode))throw Error('模式只支持 auto、form、article');
  const hi=sheet.rows.findIndex(r=>first?r.line===first:options.identity?r.cells.some(v=>key(v)===key(options.identity)):r.cells.some(h=>is(h,'url')||is(h,'name'))||r.cells.filter(v=>t(v)).length>=2&&r.cells.some(h=>is(h,'file')||is(h,'item')));
  if(hi<0)throw Error('未识别表头，请指定表头行号。');
  const h=Array.from(sheet.rows[hi].cells,t),names=h.filter(Boolean).map(key);
  if(names.length!==new Set(names).size)throw Error('表头同名，先区分对应列。');
  const pos=Object.fromEntries(Object.keys(header).map(k=>[k,h.findIndex(x=>is(x,k))]));
  if(options.identity){
   const index=h.findIndex(v=>key(v)===key(options.identity));
   if(index<0||sensitive.test(h[index])||['verb','url','scope','kind','existing','origin','trace','pos','mod','note','file','item','body'].some(k=>is(h[index],k)))throw Error('主标识必须是表中普通可见名称列');
   pos.name=index
  }
  const jobs=[];
  for(const row of sheet.rows.slice(hi+1)){
   const cells=row.cells, links=row.links||{},get=k=>t(cells[pos[k]]),flags=[...(row.flags||[])],files=[],fields=[],notes=(row.notes||[]).map(clean);
   if(!cells.some(v=>t(v))&&!flags.length&&!notes.length&&!Object.keys(links).length)continue;
   for(const [i,raw] of Array.from(cells).entries()){
    const label=h[i],v=t(raw);if(!v&&!links[i])continue;
    if(!label){flags.push('有内容的列缺表头');continue}
    if(sensitive.test(label)){flags.push('已忽略敏感字段');continue}
    if(is(label,'file')){if(links[i]||/^https?:\/\//i.test(v))flags.push('附件为网址，人工核原件');else files.push(...splitFiles(v));continue}
    if(is(label,'note')){notes.push(clean(v));continue}
    if(['url','verb','scope','kind','existing','origin','trace','pos','mod','item'].some(k=>is(label,k)))continue;
    let value=/日期|发布时间|推送时间/.test(label)?day(raw,sheet.epoch):v;
    if(links[i]&&is(label,'link'))value=links[i];
    if(value)fields.push([label,clean(value)]);
    if(/^\s*[=@+]/.test(value))flags.push(label+' 有特殊前缀，需核原表');
   }
   if(notes.some(s=>/暂缓|暂不|不发|先不|删除|不上传|不要|不上线/.test(s)))flags.push('备注要求暂缓，核对原表');
   if(notes.length)flags.push('含备注或批注');
   const titleLink=pos.name>=0&&links[pos.name]&&!t(cells[pos.url])&&!links[pos.url]&&mode!=='form'&&!/表单|结构化/.test(get('kind'));
   const lpos=titleLink?pos.name:pos.url<0&&mode==='article'?pos.link:pos.url;
   if(titleLink)flags.push('从标题的超链接取得来源，请确认采集用途');
   const raw=t(cells[lpos]),dest=t(links[lpos]),title=clean(get('name')),verb=clean(get('verb')),scope=clean(get('scope'));
   if(dest&&/^https?:\/\//i.test(raw)&&raw!==dest)flags.push('显示网址与实际超链接不一致');
   if(h.filter(q=>is(q,'url')).length>1)flags.push('多列来源网址，仅按第一列解析，请确认');
   const source=dest||raw;
   const inline=get('kind'),kind=mode!=='auto'?mode:/表单|结构化/.test(inline)?'form':/文章|采集|政策|图解/.test(inline)||source||get('body')||scope||/政策|相关|图解|文章|资讯/.test(verb)?'article':'form';
   if(inline&&!/^(表单|结构化|文章|采集|政策|图解|普通表单|文章链接)$/.test(inline))flags.push('录入场景待确认');
   const singleAddress=/^https?:\/\/[^\s、，。；<>"“”｜|]+$/i.test(source)&&(source.match(/https?:\/\//gi)||[]).length===1;
   const matches=singleAddress?[source]:Array.from(source.matchAll(/https?:\/\/[^\s、，。；;<>"“”｜|\u4e00-\u9fff]+/gi),m=>m[0]);
   if(source&&!matches.length)flags.push('来源地址无效，核对原始链接');
   if(matches.length>1)flags.push('同一行有多个网址，分别确认目标及标题');
   if(matches.length===1&&source!==matches[0])flags.push('网址列混有其他文字，核对完整地址');
   if(cells.some((q,k)=>t(q)&&is(h[k],'file')&&/封面|图片|照片/.test(h[k])))flags.push('封面或照片需核对独立上传入口');
   if(!title)flags.push('缺少名称或文章标题');
   if(!fields.length&&kind==='form')flags.push('无可映射字段，请检查表头');
   if(files.length!==new Set(files).size)flags.push('同一行附件重复');
   if(row.inherited&&Object.keys(row.inherited).length)flags.push('检查合并单元格，未沿用上一行值');
   for(const [m,u] of (matches.length?matches:['']).entries()){
    const f=flags.slice(),safe=Boundary.scrub(u),url=safe?.url||'',module=clean(get('mod')||options.module||'');
    if(u&&!url)f.push('来源网址含身份信息或格式有误');
    if(safe?.removed)f.push('已移除会话参数或片段，请核对永久链接');
    if(url&&!/^https:/.test(url))f.push('需核对 HTTPS 正式来源');
    if(url&&(/^(?:localhost|[\d.]+|\[.*\])$/i.test(safe.host)||/\.(local|internal)$/i.test(safe.host)))f.push('非普通公开来源，请核对访问范围');
    const list=!!url&&/\/(?:index|list|category)(?:[_-]\d+)?\.(?:aspx|html?|shtml|jsp)(?:$|[?#])/i.test(url);
    if(list)f.push('疑似列表页，请提供目标详情页');
    const action=canonicalAction(verb,scope,kind==='article');
    if(kind==='article'&&!url&&!get('body'))f.push('缺原文链接或正文');
    if(kind==='article'&&!verb)f.push('采集用途未定，不按新增处理');
    if(action==='人工核对')f.push('操作指令须人工确认');
    if(/关联|图解/.test(action)&&!get('item'))f.push('关联事项编号缺失');
    if(get('existing'))f.push('已提供后台编号，先核已有记录');
    if(!module)f.push('目标模块待确认');
    const body=get('body');
    const j={id:jobs.length+1,line:row.line,origin:clean(get('origin'))||String(row.line),pos:clean(get('pos'))||String(m+1),item:clean(get('item')),module,kind,action,scope,verb,title,url,fields,notes,files,existing:clean(get('existing')),flags:f,list,review:null,remark:'',checked:false};
    if(body&&kind==='article')j.review=classify(Boundary.plain(clean(body)),title,'Excel 正文');
    jobs.push(j);
    if(jobs.length>30000)throw Error('超过 3 万条，请拆分批次。')
   }
  }
  if(!jobs.length)throw Error('表头下没有可处理的记录。');
  const sources=new Map(),titles=new Map(),ids=new Map();
  for(const j of jobs){
   for(const [idx,k] of [[titles,key(j.title)],[ids,key(j.item)],[sources,j.url]])if(k){
    if(!idx.has(k))idx.set(k,{id:idx.size+1,jobs:[]});idx.get(k).jobs.push(j);
   }
  }
  for(const j of jobs){
   const g=sources.get(j.url);
   j.source=g?'S'+String(g.id).padStart(4,'0'):'';
   j.count=g?.jobs.length||0;
   if(g&&j.count>1)j.flags.push('网址重复引用 '+j.count+' 次，保留每项用途');
   if(j.title&&titles.get(key(j.title))?.jobs.length>1)j.flags.push('同标题，核对版本及已有记录');
   if(j.item&&ids.get(key(j.item))?.jobs.length>1)j.flags.push('编号重复，确认多项关联或重复录入');
   j.flags=[...new Set(j.flags)];
  }
  const columns=h.filter(x=>x&&!sensitive.test(x)&&!['verb','scope','kind','existing','origin','trace','pos','mod','item','note'].some(k=>is(x,k))).map(x=>is(x,'file')?'附件清单':is(x,'url')?'原文链接':x);
  return {format:'excel-cms-1',sheet:sheet.name,header:sheet.rows[hi].line,columns:[...new Set(columns)],jobs}
 }
 function classify(raw,title,method){
  const rev=Boundary.classify(raw,title);
  for(const b of rev.blocks)if(b.kind==='h1'&&b.role==='body'){b.role=b.initial='review';b.why='出现另一处主标题，检查是否相邻文章或附文'}
  const heads=rev.blocks.filter(b=>b.role==='title');
  if(heads.length>1)rev.warnings.push('出现多个标题，检查是否混有其他文章。');
  if(!heads.length)rev.warnings.push('粘贴素材缺少明确主标题。');
  if(raw.some(b=>/^(?:上一页|下一页|全文共|第\s*\d+\s*页)/.test(b.text)))rev.warnings.push('可能分页，请逐页核对并去除重叠段。');
  return {...rev,method}
 }
 function index(files){
  const idx=new Map();
  for(const f of files){
   const p=t(f.path).normalize('NFC').replace(/\\/g,'/');
   if(!p||p.split('/').some(q=>q.startsWith('.')))continue;
   for(const k of new Set([p,p.split('/').pop()])){
    if(!idx.has(k))idx.set(k,[]);idx.get(k).push(f);
   }
  }return idx
 }
 function files(batch,idx=null){
  for(const j of batch.jobs){
   j.attachments=j.files.map(name=>{
    const invalid=/[\\:\x00]|^\//.test(name)||name.split('/').some(s=>!s||s.startsWith('.'));
    const hits=idx?.get(name)||[],f=hits.length===1?hits[0]:null;
    let state=invalid?'路径异常':!idx?'尚未选目录':!hits.length?'缺件':!f?'同名多份':!(f.size>0)?'空文件':'名称匹配';
    return {name,state,size:invalid?null:(f?.size??null)}
   })
  }
  return batch
 }
 function pending(j){
  const p=[...j.flags];
  for(const a of j.attachments||[])if(a.state!=='名称匹配')p.push(a.name+' '+a.state);
  if(j.kind==='article'&&!/关联|图解/.test(j.action)){
    if(!j.review)p.push('待获取正文');
    else if(!j.review.blocks.some(b=>b.role==='body'))p.push('没有可确认的正文');
    else if(j.review.blocks.some(b=>b.role==='review'))p.push('含待核段落');
  }
  if(j.review?.blocks.some(b=>['file','media'].includes(b.role)))p.push('另核附件和媒体');
  return [...new Set(p)]
 }
 function matrix(j,labels){
  const groups=[['标题','文章标题','推送标题'],['名称','机构名称','服务事项名称','事项标题'],['业务专区','业务类型'],['内容类别','推文类型'],['正文','正文内容','文章内容'],['分类','服务分类','类型']];
  const pairs=j.fields.slice();
  if(j.url)pairs.push(['来源网址',j.url]);
  return pairs.map(([label,v])=>{
   const aliases=!j.url||label!=='来源网址'?groups.find(a=>a.includes(label))||[label]:['来源网址','外网原文'];
   const hits=labels.filter(x=>aliases.some(a=>key(a)===key(x)));
   return [label,hits.length===1?hits[0]:hits.length?'同名待核':'手动核对',v]
  })
 }
 function table(rows){return '\ufeff'+rows.map(r=>r.map(v=>{let s=String(v??'');if(/^[\x00-\x20\s]*[=+\-@＝＋－＠]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(',')).join('\r\n')}
 function csv(b,headers=[],values=()=>[]){
  return table([['任务号','工作表','表格行','原文行号','链接序位','事项编号','目标模块','操作类型','处理建议','采集范围','标题','来源编号','原文链接','引用次数','附件核对','核对提示','正文起点','正文终点','复核记录','处理备注','已有记录编号',...headers],...b.jobs.map(j=>{
   const blocks=j.review?.blocks.filter(x=>x.role==='body')||[];
   return [j.id,b.sheet,j.line,j.origin,j.pos,j.item,j.module,j.verb,j.action,j.scope,j.title,j.source,j.url,j.count,j.attachments.map(x=>x.name+' '+x.state).join(' / '),pending(j).join(' / '),blocks[0]?.text.slice(0,100),blocks.at(-1)?.text.slice(-100),j.checked?'已人工查看':'待查看',j.remark,j.existing,...values(j)]
  })])
 }
 function sourceCsv(b){
  const m=new Map();
  for(const j of b.jobs)if(j.source){
   if(!m.has(j.source))m.set(j.source,[j.source,j.url,j.title,j.count,new Set(),new Set(),new Set()]);
   const a=m.get(j.source);a[4].add(j.action);a[5].add(j.scope);a[6].add(j.origin)
  }
  return table([['来源编号','原文链接','首条标题','引用次数','处理建议','采集范围','原文行号'],...[...m.values()].map(a=>a.map(v=>v instanceof Set?[...v].filter(Boolean).join('、'):v))])
 }
function validate(b){
 const roles={body:1,meta:1,title:1,drop:1,file:1,media:1,review:1};
 const all=new Set();
 const bad=()=>{throw Error('请选择本版的 batch.json 或“采编复核进度”文件')},string=s=>typeof s==='string',arr=a=>Array.isArray(a)&&a.every(string);
 if(b?.format!=='excel-cms-1'||(b.columns!=null&&!arr(b.columns))||!string(b.sheet)||!Array.isArray(b.jobs)||!b.jobs.length||b.jobs.length>30000)bad();
 for(const j of b.jobs){
  if(!j||![j.url,j.title,j.item,j.module,j.source,j.origin,j.remark,j.kind,j.action,j.pos,j.scope,j.verb].every(string)||!['article','form'].includes(j.kind)||!Number.isSafeInteger(j.line)||!arr(j.flags)||!arr(j.notes)||!arr(j.files)||!Array.isArray(j.fields)||!j.fields.every(p=>arr(p)&&p.length===2)||!Array.isArray(j.attachments)||j.attachments.some(a=>!string(a?.name)||!string(a.state)))bad();
  if(!Number.isSafeInteger(j.id)||j.id<1||all.has(j.id)||!string(j.existing)||!Number.isSafeInteger(j.count))bad();
  all.add(j.id);
  if(j.url&&Boundary.scrub(j.url)?.url!==j.url)bad();
  if(typeof j.list!=='boolean' || j.count<0 || j.line<1 || !/^([S]\d+)?$/.test(j.source))bad();
  if(j.review){
   const m=j.review;
   if(!string(m.method)||!arr(m.warnings)||!Array.isArray(m.blocks)||m.blocks.length>3500||m.blocks.some((p,i)=>p?.no!==i+1||!Object.hasOwn(roles,p.role)||!Object.hasOwn(roles,p.initial)||!string(p.text)||!string(p.why)||(p.links&&!arr(p.links))))bad()
  }
  j.checked=j.checked===true
 }
 return b
}
 return {canonicalAction,validate,instructions,analyze,files,index,pending,classify,table,csv,sourceCsv,matrix,clean}
})();
module.exports = Batch;
