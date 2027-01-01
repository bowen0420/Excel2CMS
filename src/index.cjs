'use strict';
/** Public API. All operations are offline. Flow.run requires an explicit I/O adapter. */
const SheetReader = require('./SheetReader.cjs');
const Boundary = require('./Boundary.cjs');
const Batch = require('./Batch.cjs');
const Mapping = require('./Mapping.cjs');
const Flow = require('./Flow.cjs');
const inspectCurrent = require('../extension/inspect.js');
function extractArticle(snapshot,url) {
  if(!snapshot || typeof snapshot!=='object' || ![1,9,11].includes(snapshot.nodeType))
    throw Error('请传入离线网页节点树');
  const result=inspectCurrent(url,snapshot);
  if(result.error)throw Error(result.error);
  return result;
}
const labels = { hold: '需处理', ready: '待复核', done: '已复核' };
const roles = {title:'标题',meta:'元数据',body:'正文',file:'附件',media:'媒体',drop:'排除',review:'待定'};

function fromSheet(sheet, options = {}, files = null) {
  return Batch.files(Batch.analyze(sheet, options), files ? Batch.index(files) : null);
}
function fromText(text, options = {}) {
  const sheet = options.delimiter === 'txt' ? Batch.instructions(text)
    : SheetReader.csv(text, options.delimiter || (text.split('\n')[0].includes('\t') ? '\t' : ','))[0];
  return fromSheet(sheet, options);
}
function restore(data) {
  const b = Batch.validate(data);
  for (const job of b.jobs) {
    if (job.files.length !== job.attachments.length ||
        job.files.some((v,i) => job.attachments[i].name !== v)) throw Error('进度中的附件清单不一致');
    if (job.checks && (!Array.isArray(job.checks) || job.checks.some(v=>typeof v!=='string'))) throw Error('扩展检查记录损坏');
    if (job.review && job.review.blocks.some(x=>x.local!=null && typeof x.local!=='string')) throw Error('进度中的附件标记无效');
    if (blockers(job).length) job.checked=false;
  }
  return b;
}
function references(batch) {
  const index = new Map();
  for(const j of batch.jobs) {
    if(!j.url) continue;
    if(!index.has(j.url)) index.set(j.url,{id:j.source, url:j.url, title:j.title, refs:[]});
    index.get(j.url).refs.push(j);
  }
  return Array.from(index.values());
}
function needsStory(j) {
  return j.kind==='article' && !/关联|图解/.test(j.action);
}
function blockers(j) {
  const errors = [...(j.checks || [])];
  if(!j.title.trim()) errors.push('缺少标题或名称，请修订来源表格');
  if(j.list) errors.push('请在来源表格中改用文章详情页');
  if(j.action==='人工核对') errors.push('请先在原表明确操作类型');
  if(/关联|图解/.test(j.action) && !j.item) errors.push('关联前请补充事项编号');
  for (const a of j.attachments) if(a.state!=='名称匹配') errors.push(a.name+' · '+a.state);
  if(needsStory(j) && !j.review) errors.push('请先补充原文');
  if(j.review) {
    const blocks=j.review.blocks;
    const n=blocks.filter(p=>p.role==='review').length;
    if(n) errors.push(n+' 段内容待判定');
    if(needsStory(j) && !blocks.some(p=>p.role==='body')) errors.push('请选择至少一段正文');
    const heads=blocks.filter(p=>p.role==='title');
    if(heads.length>1 || heads.some(h=>Boundary.key(h.text)!==Boundary.key(j.title)))
      errors.push('请核对原文标题，需与任务一致');
  }
  for(const f of j.flags) if(/公式|错误值|单元格异常|暂缓|隐藏行|来源网址含身份|来源地址无效|表头同名|显示网址与实际|有内容的列缺表头/.test(f)) errors.push(f);
  return [...new Set(errors)];
}
function status(job) {
  return blockers(job).length ? 'hold' : job.checked ? 'done' : 'ready';
}
function stats(b) {
  const total={all:b.jobs.length,hold:0,ready:0,done:0};
  for(const j of b.jobs) total[status(j)]++;
  return total;
}
function check(job, value=true) {
  const issues=blockers(job);
  if(value && issues.length) throw Error(issues.join(' · '));
  job.checked=Boolean(value);
  return job;
}
function setRole(job,no,role) {
  const block=job.review?.blocks[no-1];
  if(!block || block.no!==no || !Object.hasOwn(roles,role)) throw Error('无效段落或角色');
  block.role=role;
  job.checked=false;
}
function setArticle(job, input) {
  if(job.kind!=='article') throw Error('仅文章任务可补充原文');
  let blocks;
  if(typeof input==='string') {
    blocks=Boundary.plain(Batch.clean(input));
  } else {
    if(input?.format!=='excel2cms-source-1'||!Array.isArray(input.blocks)||!input.blocks.length ||
        !job.url || input.url!==job.url) throw Error('采集文件与当前任务的原文链接不匹配');
    blocks=input.blocks.map(b=>{
      if(!b || typeof b.text!=='string') throw Error('采集段落格式异常');
      const kind=['text','h1','media','file','table','link','pagination'].includes(b.kind)?b.kind:'text';
      const out={kind,text:Batch.clean(b.text)};
      if(b.zone==='chrome')out.zone='chrome';
      if(kind==='media')out.mediaType='placeholder';
      if(b.links?.length)out.links=['须核对原始链接'];
      if(kind==='table')out.complex=true;
      return out;
    });
  }
  const meta=input?.extraction;
  const method=['正文标记','文章区域','主内容区','段落密度'].includes(meta?.method)?meta.method:'';
  const origin=typeof input==='string'?'手动提供的原文':meta?.origin==='html'?'离线网页':'浏览器采集文本';
  job.review=Batch.classify(blocks,job.title,origin+(method?' · '+method:''));
  if(meta?.origin==='html') job.review.warnings.push('保存的网页只解析静态内容，请核对隐藏区、分页及动态加载部分。');
  job.flags=job.flags.filter(t=>t!=='缺原文链接或正文');
  job.checked=false;
}
function prepareDraft(job, binding) {
  if(status(job)!=='done') throw Error('请先处理问题并确认复核');
  return Flow.plan(job,binding);
}
function matchFiles(b, files) {
  const before=b.jobs.map(j=>JSON.stringify(j.attachments));
  Batch.files(b,Batch.index(files));
  b.jobs.forEach((j,i)=>{ if(j.files.length && (j.checked || before[i]!==JSON.stringify(j.attachments))) j.checked=false; });
  return b;
}
function manuscript(j) {
  const body=[], attachments=new Set(j.files);
  for(const p of j.review?.blocks||[]) {
    if(p.role==='body') body.push(p.text);
    if(p.role==='media') body.push('〔媒体〕'+p.text);
    if(p.role==='file') {
      const label=p.local||p.text.replace(/^附件[：:]\s*/,'');
      if(!j.files.some(file=>file===label || file.endsWith('/'+label)))attachments.add(label);
    }
  }
  return {title:j.title, body, attachments:[...attachments]};
}
function reviewed(batch) {
  // Never emit raw form data or hidden paragraphs as a reviewed article.
  return {format:'excel2cms-review-1', sheet:batch.sheet, records:batch.jobs.filter(j=>status(j)==='done').map(j=>({
    id:j.id,line:j.line,origin:j.origin,source:j.source,url:j.url,kind:j.kind,action:j.action,
    item:j.item,existing:j.existing,module:j.module,scope:j.scope,remark:j.remark,
    fields:j.fields.filter(([name])=>j.kind==='form'||!Mapping.bodyNames.some(k=>Mapping.norm(k)===Mapping.norm(name))),
    ...manuscript(j)
  }))};
}
function statusCSV(batch) {
  return Batch.csv(batch, ['状态','阻塞项'], job => [
    labels[status(job)],blockers(job).join(' / ')
  ]);
}
// Only explicitly trusted JS modules can run code. Input files cannot register hooks.
function createPipeline({rules=[], exporters={}}={}) {
  function apply(batch) {
    const results=batch.jobs.map(job=>{
      const copy=JSON.parse(JSON.stringify({...job, checks:[],checked:false}));
      return rules.flatMap(rule=>{
        const result=rule(copy);
        if(result==null||result==='') return [];
        const items=Array.isArray(result)?result:[result];
        if(items.some(s=>typeof s!=='string')) throw Error('检查规则仅可返回文字、文字数组或空值');
        return items;
      });
    });
    batch.jobs.forEach((job,i)=>{
      const prev=JSON.stringify(job.checks||[]);
      job.checks=results[i];
      if(prev!==JSON.stringify(job.checks)) job.checked=false;
    });
    return batch;
  }
  return {
    apply,
    export(batch,name) {
      if(!Object.hasOwn(exporters,name)||typeof exporters[name]!=='function') throw Error('没有此导出器');
      const copy=JSON.parse(JSON.stringify(batch));
      return exporters[name](reviewed(apply(copy)));
    }
  };
}
const {draftPacket,createCMSAdapter}=require('./Adapter.cjs')(prepareDraft);
module.exports={draftPacket,createCMSAdapter,extractArticle,SheetReader,Boundary,Batch,Mapping,Flow,fromText,fromSheet,restore,roles,labels,
  references,needsStory,blockers,status,stats,check,setRole,setArticle,matchFiles,manuscript,reviewed,statusCSV,createPipeline,prepareDraft};
