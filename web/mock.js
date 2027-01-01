// A fresh, memory-only adapter per imported batch. Contains no network provider.
function createSimulator(){
  const ledger=new Map(), records=new Map();
  let busy=false, preview=null, files=[];
  const adapter={
    async read(key){return ledger.get(key);},
    async write(key,entry){ledger.set(key,{...entry});},
    async before(){preview=null;files=[];},
    async attach(plan){files=[...plan.files];},
    async image(){throw Error('本地模拟不转存图片');},
    async fill(plan){preview=JSON.parse(JSON.stringify(plan.values));},
    async verify(plan){
      if(!api.Flow.same(preview,plan.values)||!api.Flow.same(files,plan.files))throw Error('模拟回读失败');
    },
    async save(plan){
      const number='DEMO-'+String(records.size+1).padStart(3,'0');
      const receipt={number,title:plan.title,status:'草稿',site:plan.site};
      records.set(number,{receipt,fields:preview,files});
      return receipt;
    }
  };
  return async plan=>{
    if(busy)throw Error('正在处理上一条模拟草稿');
    if(plan.images.length)throw Error('本地模拟仅接收文本及附件名称');
    busy=true;
    try {
      const [result]=await api.Flow.run([plan],adapter,'draft');
      if(result?.action==='hold')throw Error('本次会话已核对过同名的其他内容，已停止模拟。');
      if(!['saved','skip'].includes(result?.action))throw Error(result?.reason||'未获得模拟回执');
      return {result,...records.get(result.number)};
    } finally {busy=false;}
  };
}
async function simulate(job){
  const plan=api.prepareDraft(job,model);
  const active=simulator;
  const schema=model.config.schema;
  const {result,receipt,fields,files}=await active(plan);
  if(active!==simulator||job!==currentJob())return;
  const pairs=fields.map(v=>{
    const name=schema.fields.find(f=>f.id===v.id)?.label||v.id;
    const value=v.parts?v.parts.map(p=>p.runs?.map(x=>x.text).join('')||'〔表格〕').join('\n'):
      Array.isArray(v.value)?v.value.join('、'):String(v.value);
    return [name,value];
  });
  if(files.length)pairs.push(['文末附件',files.join('、')]);
  const text=result.action==='skip'?'检测到相同内容，已跳过重复保存。':'模拟填表和回读通过，已在内存中保存一份草稿。';
  show('本地模拟回执 · '+receipt.number,
    notice(text)+'<p class="muted">仅在本页有效，未连接后台或上传文件。切换清单或刷新后模拟记录清空。</p>'+
    fieldList([['目标模块',schema.module],['回执状态',receipt.status+'（模拟）'],...pairs]),
    cmd('close','完成','','primary'));
}
