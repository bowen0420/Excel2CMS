'use strict';
// Driver code comes from the host application, never from imported JSON.
const Mapping = require('./Mapping.cjs');
const Flow = require('./Flow.cjs');
const clone = value => JSON.parse(JSON.stringify(value));

function target(raw) {
  const s = Mapping.snapshot(raw);
  if (raw.format!=='cms-form-3' || Mapping.invalidSite(s) || s.fields.length!==raw.fields.length)
    throw Error('请核实完整的新增表单配置');
  if (!s.route || s.site!==raw.site || !/^\/(?!\/)[a-z0-9._/-]*$/i.test(s.route) ||
      new URL(s.route,s.site).pathname!==s.route || /\/(?:delete|edit|update|login|account|password|pay|checkout)(?:[./]|$)/i.test(s.route))
    throw Error('配置需要明确的站点和新增页路径');
  return s;
}
function buildPacket(plan,s) {
  if (plan.images.length) throw Error('正文图片需在专用适配器中验证和转存。');
  const fields=plan.values.map(v=>{
    const field=s.fields.find(f=>f.id===v.id);
    if (!field || field.readOnly || field.type!==v.type || Mapping.blocked.test(field.label))
      throw Error('存在受保护或未知的目标字段。');
    return {...clone(v),label:field.label,section:field.section||''};
  });
  return {format:'excel2cms-draft-1',site:s.site,route:s.route,module:s.module,
    line:plan.line,title:plan.title,fields,files:[...plan.files]};
}

module.exports = function adapterAPI(prepareDraft) {
  function draftPacket(job,binding) {
    const s=target(binding.config.schema);
    return buildPacket(prepareDraft(job,binding),s);
  }
  function createCMSAdapter({schema,driver,ledger}={}) {
    const pinned=target(schema);
    if (!['snapshot','fill','readBack'].every(name=>typeof driver?.[name]==='function'))
      throw Error('适配器需提供 snapshot、fill 和 readBack');
    if (ledger && (!['read','write'].every(name=>typeof ledger[name]==='function')))
      throw Error('操作日志须支持 read 和 write');
    let busy=false;
    async function checkPage(needBlank) {
      const live=await driver.snapshot();
      const changed=Mapping.difference(pinned,target(live?.schema));
      if (changed.length) throw Error('页面结构已变化，请重新映射。'+changed.slice(0,3).join('。'));
      if (needBlank && live.blank!==true) throw Error('请先确认是空白新增页。');
    }
    async function run(job,binding,mode='prefill') {
      if (busy) throw Error('上一条任务执行中');
      if (mode!=='prefill' && mode!=='draft') throw Error('仅支持单条预填或存草稿');
      if (mode==='draft' && (!ledger || typeof driver.saveDraft!=='function'))
        throw Error('存草稿需提供操作日志和 saveDraft');
      if (Mapping.difference(pinned,target(binding.config.schema)).length)
        throw Error('绑定的配置与目标不一致');
      const plan=clone(prepareDraft(job,binding));
      if (plan.files.length || plan.images.length)
        throw Error('通用适配器只写入字段，附件或配图请使用经过核验的素材适配器。');
      const packet=buildPacket(plan,pinned);
      plan.material=[pinned]; // Include schema and field identities in retry checks.
      let key;
      function checkStillReviewed(){
        if (!Flow.same(packet,draftPacket(job,binding))) throw Error('复核数据已变化，请重新检查。');
      }
      const io={
        async read(id){key=id;return ledger?.read(id);},
        async write(id,entry){return ledger.write(id,clone(entry));},
        async before(){await checkPage(true);checkStillReviewed();},
        async fill(){checkStillReviewed();await driver.fill(clone(packet));},
        async verify(){
          await checkPage(false);
          const fields=await driver.readBack();
          if (!Flow.same(fields,packet.fields)) throw Error('字段回读不一致，未请求保存。');
          checkStillReviewed();
        },
        async save(){
          await checkPage(false);
          checkStillReviewed();
          return driver.saveDraft(clone(packet),key);
        }
      };
      busy=true;
      try {
        const [outcome]=await Flow.run([plan],io,mode);
        return outcome;
      } finally {busy=false;}
    }
    return {run};
  }
  return {draftPacket,createCMSAdapter};
};
