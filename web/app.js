
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=(v,target)=>v===target?' selected':'';
const opt=(v,name,selected)=>`<option value="${esc(v)}"${attr(v,selected)}>${esc(name)}</option>`;
const cmd=(id,title,symbol='',cls='',extra='')=>`<button type="button" class="${cls}" data-act="${id}" ${extra}>${symbol?icon(symbol):''}${title}</button>`;
const iconBtn=(id,title,symbol,disabled=false)=>cmd(id,'',symbol,'square',`title="${title}" aria-label="${title}" ${disabled?'disabled':''}`);
const {Batch,Boundary,SheetReader,Mapping,labels,roles}=api;
let simulator, batch, demo=false, filename='', sourceList=[], form, model, manual={}, dirty=false;
let view='tasks', status='all', kind='all', query='', page=0, selected=1, pane='review', mobile=false;
let sourceQuery='', onlyDup=false, sourcePage=0, loadedSheets, batchFile;
const limit=8, modal=$('modal');
const modes={tasks:['采编工作台','grid'],sources:['来源查重','link'],mapping:['字段映射','map']};
const kinds={all:'全部类型',article:'文章采编',form:'表单录入',ref:'查找关联',image:'图解核对'};
const types={article:'doc',form:'sheet',ref:'link',image:'eye'};
const typeOf=j=>/关联/.test(j.action)?'ref':/图解/.test(j.action)?'image':j.kind;
const hasText=(values,q)=>!q||values.join(' ').toLowerCase().includes(q.toLowerCase().trim());
const flagBadge=j=>`<span class="pill ${api.status(j)}"><i></i>${labels[api.status(j)]}</span>`;
function toast(s) {
  $('toast').textContent=s;
  $('toast').className='visible';
  clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>$('toast').className='',3500);
}
function show(title,body,foot='',wide=false) {
  modal.className=wide?'wide':'';
  modal.innerHTML=`<header><h2 id="modal-title">${esc(title)}</h2>${iconBtn('close','关闭窗口','x')}</header>
    <div class="dialog-body">${body}<div id="error" role="alert"></div></div>${foot?'<footer>'+foot+'</footer>':''}`;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
const dialogActions=(id,label)=>cmd('close','取消')+cmd(id,label,'','primary');
function error(err) {
  const reason=String(err?.message||err);
  if(modal.open && $('error')){$('error').textContent=reason;$('error').scrollIntoView({block:'nearest'});}
  else show('暂时无法完成',`<p>${esc(reason)}</p>`,cmd('close','知道了','','primary'));
}
function download(name,data,type='text/plain;charset=utf-8') {
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([data],{type}));
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function saveJSON(name,data) {
  const json=JSON.stringify(data,null,2);
  if(new Blob([json]).size>48*1024**2)throw Error('结果大于 48 MB，请拆分清单或缩短导入的原文。');
  download(name,json,'application/json');
}
function sampleExcel(){
  download('library.xlsx',Uint8Array.from(atob(fixtures.sample),c=>c.charCodeAt(0)),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function init(b,name,isDemo=false,schema=null,mapping=null) {
  const current=schema||fixtures.form;
  const binding=Mapping.bind(current,b,mapping);
  simulator=createSimulator();
  batch=b;filename=name;demo=isDemo;form=current;model=binding;manual=binding.config.manual;
  sourceList=api.references(b);
  dirty=false;view='tasks';status=kind='all';query=sourceQuery='';page=sourcePage=0;
  onlyDup=false;selected=b.jobs[0].id;pane='review';mobile=false;
  modal.close();render();
}
function example() {
  const b=api.fromText(fixtures.csv);b.sheet='采编清单';
  // Match the worksheet rows even when the CSV field contains several lines.
  b.jobs.forEach((job,i)=>{job.line=i+2;job.origin=String(job.line);});
  for(const i of [8,10]){api.check(b.jobs[i]);b.jobs[i].remark='演示记录，已核对示例内容。';}
  init(b,'星屿图书馆 · 春季采编清单.xlsx',true);
}
function filterJobs() {
  return batch.jobs.filter(j=>(status==='all'||api.status(j)===status) && (kind==='all'||kind===typeOf(j)) &&
    hasText([j.title,j.module,j.source,j.url,j.line,j.item,j.origin,j.verb,j.action,...j.files],query));
}
function currentJob(){return batch.jobs.find(j=>j.id===selected)}
function header() {
  $('nav').innerHTML=Object.entries(modes).map(([k,[name,g]])=>cmd('nav-'+k,name,g,k===view?'active':'',k===view?'aria-current="page"':'')).join('');
  $('guide').innerHTML=icon('help')+'<span>使用指南</span>';
  $('heading').innerHTML=`<div class="intro"><div><h1>${modes[view][0]}</h1>
   <div class="sub">${icon('sheet',15)}<span class="filename" title="${esc(filename)}">${esc(filename)}</span>
   ${demo?'<b class="demo">演示数据</b>':'<span>· '+esc(batch.sheet)+'</span>'}
   ${dirty?'<span class="unsaved" title="复核进度仅在当前页面，导出 JSON 可恢复">未导出</span>':''}</div></div>
   <div class="flex toolbar">${cmd('folder','匹配附件','file')}${cmd('export','导出结果'+icon('down',13),'out')}${cmd('import','导入清单','up','primary')}</div></div>`;
}
function summary() {
  if(view!=='tasks'){$('summary').innerHTML='';return;}
  const sums=api.stats(batch);
  const groups=[['all','全部任务','stack'],['hold','需处理','flag'],['ready','待复核','wait'],['done','已复核','done']];
  $('summary').innerHTML=`<div class="metrics">${groups.map(([k,v,g])=>`<button data-act="filter-${k}" class="metric ${k} ${status===k?'active':''}" aria-pressed="${status===k}">
    <span class="statIcon">${icon(g,23)}</span><span class="countLabel">${v}</span><strong>${sums[k]}</strong>
   </button>`).join('')}</div>`;
}
function render() {
  header();summary();
  document.body.classList.toggle('focus',mobile&&view==='tasks');
  if(view==='tasks'){
    $('workspace').innerHTML=`<div class="split">
      <section class="panel tasks"><div class="listTools"><h2>${labels[status]||'任务清单'}</h2>
      <div class="flex push toolsRight">
       <label class="search">${icon('search',16)}<input id="search" type="search" aria-label="搜索任务" placeholder="搜索标题、来源或行号" value="${esc(query)}"></label>
       <select id="kind" aria-label="任务类型">${Object.entries(kinds).map(([v,name])=>opt(v,name,kind)).join('')}</select></div></div>
      <div id="rows"></div></section><aside id="detail" class="panel" aria-label="任务详情"></aside></div>`;
    rows();
  }else if(view==='sources')sources();
  else mapping();
}
function pages(n,pageNow,per=limit) {
  const total=Math.max(1,Math.ceil(n/per));
  return `<div class="pager"><span>共 ${n} 条${n?' · 显示 '+(pageNow*per+1)+'–'+Math.min((pageNow+1)*per,n):''}</span><div class="flex push">${iconBtn('pgPrev','上一页','left',!pageNow)} <b>${pageNow+1} / ${total}</b> ${iconBtn('pgNext','下一页','right',pageNow+1>=total)}</div></div>`;
}
const empty=(s,c='')=>`<div class="empty">${icon('search',26)}<p>${esc(s)}</p>${c}</div>`;
function rows() {
  const visible=filterJobs();
  page=Math.max(0,Math.min(page,Math.ceil(visible.length/limit)-1));
  const part=visible.slice(page*limit,(page+1)*limit);
  if(!part.some(j=>j.id===selected)) {selected=part[0]?.id;pane='review';}
  $('rows').innerHTML=`<div class="line tablehead"><span>行号</span><span>标题 / 名称</span><span>任务类型</span><span class="colSource">来源</span><span>状态</span></div>
    ${part.map(j=>`<button data-act="job" data-id="${j.id}" class="line task ${j.id===selected?'selected':''}" aria-pressed="${j.id===selected}">
      <span class="num">${j.line}</span>
      <span class="taskName"><span class="docIcon ${typeOf(j)}">${icon(types[typeOf(j)],16)}</span>
      <span class="clamp" title="${esc(j.title)}">${esc(j.title||'未命名任务')}${j.files.length?' '+icon('clip',13):''}</span></span>
      <span class="kind">${kinds[typeOf(j)]}</span>
      <span class="colSource ${j.count>1?'reused':''}" title="${esc(j.url)}">${esc(j.source)||'—'}${j.count>1?'<small>×'+j.count+'</small>':''}</span>
      ${flagBadge(j)}</button>`).join('')||empty('没有符合条件的任务',cmd('clear','清除筛选'))}
    ${pages(visible.length,page)}`;
  detail(visible);
}
function fieldList(fields) {
  return `<dl>${fields.filter(([k,v])=>v!==''&&v!=null).map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}
function attachmentList(j){
  return j.files.length?`<div class="files">${j.attachments.map(a=>`<div class="flex">${icon('clip',15)}${esc(a.name)}<span class="push ${a.state==='名称匹配'?'green':'orange'}">${esc(a.state)}</span></div>`).join('')}
    ${cmd('folder','选择附件文件夹','file','small')}${demo&&j.id===5?cmd('sample-file','获取示例附件','out','linkish small'):''}
    <p class="muted">仅按路径、文件名和大小匹配。请另行核实文件内容。</p></div>`:'';
}
function preview(j) {
  const msg=api.manuscript(j);
  return `<article><h3>${esc(msg.title||'未填写标题')}</h3>${msg.body.map(p=>'<p>'+esc(p)+'</p>').join('')||'<p class="muted">尚无已选正文</p>'}
    ${msg.attachments.length?'<hr><b>附件</b>'+msg.attachments.map(n=>'<p>'+esc(n)+'</p>').join(''):''}</article>`;
}
function notice(s,t='info') {return `<div class="notice ${t}">${icon('alert',16)}<div>${s}</div></div>`;}
function detail(visible=filterJobs()) {
  const j=currentJob();
  if(!j){$('detail').innerHTML=empty('选择任务后在这里查看详情');return;}
  const index=visible.indexOf(j), blocks=j.review?.blocks||[];
  const notes=api.blockers(j), fieldPairs=[['原表位置',batch.sheet+' · 第 '+j.line+' 行'],['原文行 / 序位',j.origin+' / '+j.pos],['目标模块',j.module],['操作类型',j.verb],['处理建议',j.action],['事项编号',j.item],['原记录编号',j.existing],['来源编号',j.source],['原文地址',j.url],['采集范围',j.scope],...j.fields,['备注',j.notes.join(' / ')]];
  const todo=blocks.filter(p=>p.role==='review');
  let content='';
  if(pane==='fields') content=fieldList(fieldPairs);
  else if(pane==='preview')content=(notes.length?notice('当前仅为预览，待定段落暂未计入。','warn'):'')+preview(j)+cmd('textout','导出文稿 TXT','out','small');
  else {
    const pending=todo[0];
    if(pending) content+=`<section class="resolve"><div class="flex">${icon('flag',16)}<strong>第 ${pending.no} 段待判定</strong><span class="push">剩余 ${todo.length} 段</span></div>
    <p>${esc(pending.text.slice(0,110))}${pending.text.length>110?'…':''}</p>
    <div class="flex">${cmd('include','计入正文','check','small yes')}${cmd('exclude','排除','x','small')}${cmd('locate','定位段落','','quiet small push')}</div></section>`;
    const issues=notes.filter(n=>!n.includes('段内容待判定')&&!n.includes('请先补充原文')&&!j.attachments.some(a=>n.startsWith(a.name+' · ')));
    const hints=[...j.flags.filter(f=>!notes.includes(f)&&!f.startsWith('网址重复引用')&&f!=='含备注或批注'&&f!=='缺原文链接或正文'),...j.notes];
    if(issues.length)content+=notice(issues.map(esc).join('<br>'),'warn');
    if(j.count>1)content+=notice(`该来源被引用 ${j.count} 次，已保留每行用途。${cmd('same','查看关联行','','linkish small')}`);
    if(hints.length)content+=notice(hints.map(esc).join('<br>'));
    if(j.kind==='article'&&blocks.length){
      content+=`<div class="flex blockhead"><b>原文分段</b><span class="muted">${blocks.length} 段${/^(离线网页|浏览器采集)/.test(j.review.method)?' · '+esc(j.review.method):''}</span>
        ${cmd('addstory','更换原文','pen','quiet small push')}</div>
       <div class="blocks">${blocks.map(p=>`<div class="para ${p.role}" id="p-${p.no}">
       <span class="pno">${String(p.no).padStart(2,'0')}</span>
       <span class="excerpt" title="${esc(p.why)}">${esc(p.text)}</span>
       <select class="role" data-no="${p.no}" title="${esc(p.why)}" aria-label="第 ${p.no} 段分类">${Object.entries(roles).map(([v,n])=>opt(v,n,p.role)).join('')}</select></div>`).join('')}</div>
       ${j.review.warnings.length?'<details><summary>原文核对提示 · '+j.review.warnings.length+'</summary>'+j.review.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+'</details>':''}`;
    }else if(api.needsStory(j)) {
      content+=`<div class="empty">${icon('doc',28)}<h3>待补充原文</h3><p>粘贴文字，或从 HTML 网页和采集文件中提取。</p>${cmd('addstory','补充原文','plus','primary')} ${demo&&j.id===7?cmd('sampleHtml','试读示例网页','eye'):''}</div>`;
    }else {
      if(typeOf(j)==='ref'||typeOf(j)==='image') content+=notice('保留该行的事项关系，需另行核对已有记录。此任务不会生成新增稿件。');
      content+=fieldList(fieldPairs);
    }
    content+=attachmentList(j);
  }
  const tabs=[['review','内容复核'],['fields','原始字段'],...(j.kind==='article'?[['preview','稿件预览']]:[])];
  $('detail').innerHTML=`<div class="detailTop">
    <div class="flex detailbar">${cmd('backlist','返回清单','left','quiet mobileBack')}<h2>任务详情</h2>
     <span class="push tiny">第 ${j.line} 行</span>${iconBtn('prev','上一条','left',index<=0)}${iconBtn('next','下一条','right',index<0||index>=visible.length-1)}</div>
    <div class="subject"><h3>${esc(j.title||'未命名任务')}</h3>${flagBadge(j)}</div>
    <div class="sub tags">${esc(j.module||'未指定模块')}<em>/</em>${esc(j.action)}${j.url?`<em>/</em>${cmd('same',esc(j.source),'link','linkish small')}`:''}</div>
    <div class="tabs">${tabs.map(([key,v])=>cmd('pane-'+key,v,'',pane===key?'active':'')).join('')}</div></div>
    <div class="detailBody" id="scrollbox">${content}</div>
    <div class="detailFooter"><div class="flex">${cmd('remark',j.remark?'查看备注':'添加备注','note','quiet')}
    ${j.checked?cmd('undo','撤销复核','','quiet push')+cmd('packet','草稿核对单','','small')+cmd('simulate','模拟存草稿','','primary'):cmd('approve',notes.length?'处理待核项':'确认复核',notes.length?'pen':'check','primary push')}</div></div>`;
}


function sources(){
  $('workspace').innerHTML=`<section class="panel widePanel"><div class="listTools"><h2>来源索引</h2>
    <span class="muted">${sourceList.length} 个链接 · ${batch.jobs.filter(j=>j.url).length} 次引用</span>
    <div class="flex push toolsRight"><label class="toggle"><input id="dup" type="checkbox" ${onlyDup?'checked':''}>仅看重复</label>
    <label class="search">${icon('search',16)}<input type="search" id="sourceSearch" placeholder="搜索网址、来源或标题" value="${esc(sourceQuery)}"></label></div></div>
    <div id="sourceRows"></div></section>`;
  sourceRows();
}
function sourceRows(){
  const list=sourceList.filter(s=>(!onlyDup||s.refs.length>1) && hasText([s.id,s.url,...s.refs.map(j=>j.title)],sourceQuery));
  sourcePage=Math.max(0,Math.min(sourcePage,Math.ceil(list.length/limit)-1));
  $('sourceRows').innerHTML=list.slice(sourcePage*limit,sourcePage*limit+limit).map(s=>`<div class="sourceRow">
   <div class="origin"><span class="docIcon ref">${icon('link',18)}</span>
    <div><b>${esc(s.id)} · ${esc(s.title||'未命名来源')}</b><div class="url">${esc(s.url)}</div></div></div>
   <span class="refnum ${s.refs.length>1?'orange':''}">引用 ${s.refs.length} 次</span>
   <div class="jumps">${s.refs.map(j=>cmd('jump','行 '+j.line+' · '+esc(j.action),'','small',`data-id="${j.id}" title="${esc(j.title)}"`)).join('')}</div></div>`).join('')+pages(list.length,sourcePage);
  if(!list.length)$('sourceRows').innerHTML=empty('没有匹配的原文链接',cmd('clearSource','重置条件'));
}
function mapping(){
  const schema=model.config.schema;
  const sample=batch.jobs.find(j=>!Mapping.assess(j,model).skip);
  $('workspace').innerHTML=`<section class="panel widePanel"><div class="listTools">
    <h2>${esc(schema.module)}</h2><span class="demo">${schema.site.endsWith('.example.org')?'示例表单':'本地结构'}</span>
    <div class="flex push toolsRight">${cmd('useform','切换表单','map')}${cmd('load-schema','载入配置','up')}${cmd('save-map','导出映射','out','primary')}</div></div>
    <div class="mapbody"><p>${esc(schema.site+schema.route)}　·　已匹配 ${model.rules.filter(r=>r.source).length} / ${model.rules.length} 个字段　·　${sample?'以第 '+sample.line+' 行展示样例':'当前没有匹配此模块的任务'}</p>
    ${!sample?notice('请切换到目标模块，或导入自己的 cms-form-3 表单结构。'):''}
    <div class="mapRow tablehead"><span>目标字段</span><span>清单来源</span><span>匹配结果</span><span>样例 / 提示</span></div>
    ${model.rules.map(r=>{
      const v=sample&&r.source?Mapping.getValue(sample,r.source):'';
      return `<div class="mapRow"><div><b>${esc(r.label)}</b>${r.required?'<b class="orange"> *</b>':''}<div class="muted">${esc(Mapping.names[r.type])}</div></div>
        <select aria-label="${esc(r.label)}的来源" data-map="${r.id}" ${r.choices.length?'':'disabled'}>
        ${opt('','暂不映射',r.source)}${r.choices.map(k=>opt(k,k,r.source)).join('')}</select>
        <span class="${r.source?'green':r.required?'orange':''}">${esc(r.state)}</span>
        <div class="muted"><div class="clamp">${esc(v)}</div>${esc(r.why)}</div></div>`;
    }).join('')}
    <div class="flex mapFoot">${cmd('reset-map','重置为自动匹配','back')}${cmd('compare-schema','比对新表单','map')}${cmd('coverage','下载逐行检查 CSV','out','push')}</div>
    ${model.warnings.length?notice(model.warnings.map(esc).join('<br>')):''}
    <p class="muted">字段配置与复核进度分别导出。映射不会写入后台，也不会改变原始列或段落选择。</p></div></section>`;
}
function importDialog() {
  show('导入清单',`<button class="droparea" data-act="choose"><span class="statIcon">${icon('up',24)}</span>
    <b>选择清单或拖放到这里</b><span>XLSX、CSV、TSV、TXT 或进度 JSON</span></button>
    <p class="muted">表格上限 24 MB，进度文件上限 48 MB。文件始终在本地处理。</p>
    <div class="flex mapFoot">${cmd('try-example','试读示例 Excel','sheet','linkish')}${cmd('download-example','下载示例','out','linkish')}${cmd('sample','载入演示','back','linkish push')}</div>
    ${dirty?notice('导入会替换当前工作。'+cmd('save','先导出进度','','linkish small'),'warn'):''}`);
}
function selection() {
  show('确认导入',`<p class="filename">${esc(batchFile)}</p>
    <label>工作表<select id="sheetChoice">${loadedSheets.map((s,i)=>opt(i,s.name+' · '+s.rows.length+' 行（含表头）',0)).join('')}</select></label>
    <div class="fields2"><label>识别方式<select id="mode"><option value="auto">自动逐行识别</option><option value="form">统一为表单</option><option value="article">统一为文章</option></select></label>
    <label>表头行号<input id="header" type="number" min="1" placeholder="自动识别"></label>
    <label>标题列名<input id="identity" placeholder="如 活动主题"></label>
    <label>缺省模块<input id="defaultModule" placeholder="仅填充空值"></label></div>
    <p class="muted">一行一项，多个附件用中文分号分隔。重复来源仍保留各行用途。</p>
    ${dirty?notice('当前进度将被替换。'+cmd('save','先导出进度','','linkish small'),'warn'):''}`,dialogActions('parse','开始预检'));
}
async function readInput(file) {
  if(!file)return;
  let data;
  if(/\.json$/i.test(file.name)){
    if(file.size>48*1024**2)throw Error('进度文件超过 48 MB');
    data=api.restore(JSON.parse(await file.text()));
    batchFile=file.name;loadedSheets=null;
    show('恢复复核进度',`<p>${esc(file.name)} · ${data.jobs.length} 条任务</p>
      <p>附件状态为保存时的快照，请再次匹配实际交付的文件夹。字段映射需单独载入。</p>
      ${dirty?notice('当前进度将被替换。'+cmd('save','先导出进度','','linkish small'),'warn'):''}`,dialogActions('restore','恢复进度'));
    readInput.pending=data;return;
  }
  if(file.size>24*1024**2)throw Error('清单超过 24 MB，请拆分后导入。');
  if(/\.xlsx$/i.test(file.name)&&!window.DecompressionStream) throw Error('当前浏览器无法解压工作簿，请使用新版 Chrome 或导入 UTF-8 CSV。');
  loadedSheets=/\.txt$/i.test(file.name)?[Batch.instructions(await file.text())]:await SheetReader.load(file);
  batchFile=file.name;selection();
}
function guide() {
  show('Excel2CMS 使用指南',`<div class="manual">
    <h3>用演示清单走完一次复核</h3>
    <p>选择第 2 行。把“附录”计入正文，打开“稿件预览”检查顺序，再点“确认复核”。点击“模拟存草稿”查看本地回执，再点一次验证重复拦截。第 3、4、9 行使用同一来源，可在来源查重中分别查看。</p>
    <p>第 6 行可下载虚构报名表，放进单独的文件夹后匹配。第 8 行可用示例原文体验补录。演示预置两条已复核记录。</p>
    <h3>导入自己的任务</h3>
    <p>首行写“标题、录入场景、操作类型、目标模块、原文链接、正文、附件”。场景填文章或表单，操作可填新增或关联。关联行再填事项编号。保留前导零的编号请设为文本。</p>
    <p>有原文链接时，粘贴获准使用的文字，或导入配套扩展生成的来源 JSON。页面不主动访问网址。对照原件核对链接、图片及表格，附件标签统一排列在文末。</p>
    <h3>复核与导出</h3>
    <p>“需处理”表示仍有待定段落、缺件或原表问题。“待复核”需要你逐项确认。“已复核”只表示人工看过内容，不代表实际发布。修改内容或重配附件后需再次确认。</p>
    <p>导出进度 JSON 可以继续工作。清单 CSV 保留原行、来源和核对信息。导出已复核 JSON 只含已确认记录。映射页提供独立配置和逐行检查。</p>
    <p>所有演示资料均为虚构。清单及导出文件可能包含业务信息，请勿上传到公开仓库。</p></div>`,
     cmd('download-example','下载示例工作簿','out')+cmd('sample','重新载入演示','back','primary'),true);
}
function exportMenu(){
  const n=api.stats(batch).done;
  const actions=[
   ['save','doc','全部复核进度','JSON · '+batch.jobs.length+' 条，可再次导入'],
   ['csv','sheet','当前清单明细','CSV · 按当前筛选导出 '+filterJobs().length+' 条，含状态与问题'],
   ['sourcecsv','link','来源索引','CSV · '+sourceList.length+' 个来源及全部引用行号'],
   ['reviewed','done','已复核内容','JSON · '+n+' 条，含正文、原行和文末附件名称']
  ];
  show('导出结果',actions.map(([id,g,name,desc])=>cmd(id,`<div><b>${name}</b><span>${desc}</span></div>${icon('out',16)}`,g,'exportBtn',((id==='reviewed'&&!n)||(id==='csv'&&!filterJobs().length))?'disabled':'')).join('')+
   '<p class="muted">文件保存到浏览器的下载目录。实际附件不会嵌入，字段配置在映射页导出。</p>');
}
let storyPreview=null;
function previewSource(job,source) {
  const probe={...job};
  api.setArticle(probe,source);
  const {blocks,method}=probe.review;
  const count=key=>blocks.filter(b=>b.role===key).length;
  const caption=b=>'<li class="capture-'+b.role+'"><span>'+esc(roles[b.role])+'</span><div>'+esc(b.text)+'</div></li>';
  const stats=['body','file','media','review','drop'].map(key=>'<b>'+count(key)+'</b> '+roles[key]).join('　');
  storyPreview={job,source};
  show('网页提取预览','<div class="capture-stats"><strong>'+esc(method)+'</strong><p>'+stats+'</p></div>'+
    '<p class="muted">第 '+job.line+' 行 · '+esc(job.title)+'<br>'+esc(job.url)+'</p>'+
    (blocks.some(b=>b.kind==='pagination')?notice('页面可能分页，需另行核对下页内容。','warn'):'')+
    (blocks.some(b=>b.role==='title'&&Boundary.key(b.text)!==Boundary.key(job.title))?notice('标题和清单不一致，请先核对来源。','warn'):'')+
    '<ol class="capture-list">'+blocks.map(caption).join('')+'</ol>'+
    '<p class="muted">仅替换本行并清除原复核状态。待定段落须手动处理，附件仅保留名称。</p>',
    cmd('addstory','返回')+cmd('useSource','采用提取结果','','primary'),true);
}
function previewHtml(job,raw) {
  // The template never enters the active document. Render only escaped blocks.
  if(!job?.url)throw Error('请先在表格中提供原文链接。');
  if(raw.length>2000000)throw Error('HTML 请控制在 2 MB 以内。');
  const template=document.createElement('template');
  template.innerHTML=raw;
  previewSource(job,api.extractArticle(template.content,job.url));
}
function editStory(j) {
  storyPreview=null;
  show('补充原文',`<p class="muted">${esc(j.title)} · 仅更新本行，保留其他来源引用</p>
    <div class="capture-drop">${cmd('articleFile','导入 HTML / 来源 JSON / TXT','up','small')}
    ${demo&&j.id===7?cmd('sampleHtml','试读示例网页','eye','small'):''}
    <p>自动提取已保存的网页。HTML 需包含与本行一致的 canonical 或 og:url 原文地址。</p></div>
    <label>文章标题和正文，每段一行<textarea id="fulltext" rows="5" maxlength="350000" placeholder="粘贴完整原文，包括标题、落款和附文"></textarea></label>
    <p class="muted">粘贴文字会重新分段并清除本行的原有分类。导入来源 JSON 时，将比对原文链接。</p>
    <div class="flex">${demo&&j.id===7?cmd('sampleArticle','使用示例原文','','linkish small'):''}</div>`,
    dialogActions('applyStory','重新分段'));
}
function redrawJob(keepScroll=false) {
  const scroll=$('scrollbox')?.scrollTop||0;
  const id=selected;
  dirty=true;header();summary();rows();
  if(keepScroll&&selected===id&&$('scrollbox'))$('scrollbox').scrollTop=scroll;
  if(!currentJob()){mobile=false;document.body.classList.remove('focus');}
}
function jump(id,clear=false) {
  if(clear){view='tasks';query='';status=kind='all';}
  selected=id;page=Math.max(0,Math.floor(filterJobs().findIndex(j=>j.id===id)/limit));
  mobile=matchMedia('(max-width: 900px)').matches;
  pane='review';render();
}
function confirmReview(j) {
  if(api.blockers(j).length) {
    pane='review';detail();
    if(j.review?.blocks.some(x=>x.role==='review')){document.querySelector('.resolve button')?.focus();return;}
    if(api.needsStory(j)&&!j.review){editStory(j);return;}
    const unmatched=j.attachments.some(a=>a.state!=='名称匹配');
    show('尚有待处理项目',notice(api.blockers(j).map(esc).join('<br>'),'warn')+
     '<p>需修改表格的项目，请在原清单修正后重新导入。换表前可以导出本次进度。</p>',
     cmd('close','返回')+(unmatched?cmd('folder','匹配附件','file','primary'):cmd('save','导出进度','out','primary')));
    return;
  }
  const hints=[...j.flags,...j.notes,...(j.review?.warnings||[])];
  if(j.review?.blocks.some(b=>['file','media'].includes(b.role)))hints.push('稿件中的附件名称和媒体占位已对照原件核实');
  if(!j.module)hints.push('目标模块未指定');
  if(hints.length)show('请确认已核对以下内容',notice([...new Set(hints)].map(esc).join('<br>'),'warn')+'<p>确认只记录本行的人工复核状态，不提交后台。</p>',dialogActions('forceReview','确认已核对'));
  else complete(j);
}
function complete(j){
  api.check(j);modal.close();redrawJob();toast('已记录复核结果 · 未提交后台');
}
function setMapping(schema,prev=null,edits) {
  const next=Mapping.bind(schema,batch,prev,edits);
  model=next;form=schema;manual=next.config.manual;modal.close();mapping();
}


function packetPreview(job) {
  const packet=api.draftPacket(job,model);
  const fields=packet.fields.map(f=>{
    const value=f.parts?f.parts.map(p=>p.runs?.map(r=>r.text).join('')||
      p.rows?.map(row=>row.map(c=>c.text).join(' | ')).join('\n')||'').join('\n'):
      Array.isArray(f.value)?f.value.join('、'):String(f.value);
    return [f.id+' · '+[f.section,f.label].filter(Boolean).join(' / '),value];
  });
  if(packet.files.length)fields.push(['文末附件 · 仅名称',packet.files.join('、')]);
  show('单条草稿核对单',
    '<div class="capture-stats"><strong>'+esc(packet.module)+' · 第 '+packet.line+' 行</strong><p>'+
    esc(packet.site+packet.route)+'<br>'+packet.fields.length+' 个字段 · '+packet.files.length+' 个附件</p></div>'+
    fieldList(fields)+notice('包含本行实际内容。请在获准的新增页用 Chrome 扩展比对字段，核对单不会自动填表或提交。'),
    cmd('close','关闭')+cmd('packet-out','下载核对单 JSON','out','primary'),true);
}
function compareForm(raw) {
  if(raw?.format!=='cms-form-3')throw Error('请选择新采集的表单结构 form.json。');
  const now=Mapping.snapshot(raw),before=model.config.schema;
  const diffs=Mapping.difference(before,now);
  const info=diffs.length?notice('发现 '+diffs.length+' 处变化，旧映射保持不变。','warn'):
    notice('已核对的结构一致。实际选项、权限与页面内容仍需检查。');
  show('表单结构比对',info+fieldList([['当前配置',before.module+' · '+before.site+before.route],
    ['对比文件',now.module+' · '+now.site+now.route]])+
    (diffs.length?'<ul>'+diffs.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':'')+
    (now.partial?notice('新结构存在未识别的控件或未采集的选项，请人工补齐。','warn'):'')+
    '<p class="muted">本次只比对。要替换当前表单，可在字段映射中选择“载入配置”。</p>',cmd('close','返回映射','','primary'),true);
}
function choose(el){$(el).value='';$(el).click();}
function click(button) {
  const act=button.dataset.act,j=currentJob(),id=Number(button.dataset.id);
  if(act.startsWith('nav-')||act==='home') {
    view=act==='home'?'tasks':act.slice(4);mobile=false;render();return;
  }
  if(act.startsWith('filter-')) {
    status=act.slice(7);query='';kind='all';page=0;selected=null;render();return;
  }
  if(act.startsWith('pane-')){pane=act.slice(5);detail();return;}
  switch(act){
    case 'close':storyPreview=null;modal.close();break;
    case 'guide':guide();break;
    case 'import':importDialog();break;
    case 'choose':choose('input');break;
    case 'folder':choose('folder');break;
    case 'export':exportMenu();break;
    case 'try-example':{
      const sample=new File([Uint8Array.from(atob(fixtures.sample),c=>c.charCodeAt(0))],'library.xlsx');
      readInput(sample).catch(error);break;
    }
    case 'download-example':sampleExcel();break;
    case 'sample':
      if(dirty) show('重新载入演示',`<p>这将替换当前清单和复核选择。${cmd('save','先导出进度','','linkish small')}</p>`,dialogActions('reset','继续载入'));
      else example();
      break;
    case 'reset':example();break;
    case 'sample-file':download('报名表.csv',fixtures.attachment,'text/csv;charset=utf-8');break;
    case 'parse':{
      const opts={mode:$('mode').value,header:$('header').value,identity:$('identity').value.trim(),module:$('defaultModule').value.trim()};
      if(opts.header&&!/^[1-9]\d{0,6}$/.test(opts.header))throw Error('表头行号须为正整数');
      const b=api.fromSheet(loadedSheets[Number($('sheetChoice').value)],opts);
      init(b,batchFile);loadedSheets=null;toast('已导入 '+b.jobs.length+' 条任务');break;
    }
    case 'restore':init(readInput.pending,batchFile);readInput.pending=null;toast('已恢复进度');break;
    case 'job':jump(id);break;
    case 'jump':jump(id,true);break;
    case 'prev':case 'next':{
      const list=filterJobs(),next=list[list.indexOf(j)+(act==='next'?1:-1)];
      if(next)jump(next.id);break;
    }
    case 'backlist':mobile=false;document.body.classList.remove('focus');break;
    case 'clear':query='';kind=status='all';page=0;render();break;
    case 'clearSource':sourceQuery='';onlyDup=false;sourcePage=0;sources();break;
    case 'pgNext':case 'pgPrev':{
      const delta=act==='pgNext'?1:-1;
      if(view==='sources'){sourcePage+=delta;sourceRows();}else{page+=delta;rows();}
      break;
    }
    case 'same':
      sourceQuery=j.url;sourcePage=0;onlyDup=false;view='sources';mobile=false;render();break;
    case 'remark':
      show('复核备注',`<p>${esc(j.title)}</p><textarea aria-label="备注" id="comment" rows="5" maxlength="2000" placeholder="记录本次核对结果或需要交接的事项">${esc(j.remark)}</textarea>`,dialogActions('saveRemark','保存备注'));break;
    case 'saveRemark':j.remark=$('comment').value.trim();modal.close();redrawJob(true);break;
    case 'addstory':editStory(j);break;
    case 'sampleHtml':previewHtml(j,fixtures.webpage);break;
    case 'useSource':
      if(!storyPreview||storyPreview.job!==j)throw Error('任务已变化，请重新提取。');
      api.setArticle(j,storyPreview.source);storyPreview=null;modal.close();pane='review';redrawJob();
      toast('已导入网页分段，请核对原文与附件');break;
    case 'sampleArticle':$('fulltext').value=fixtures.text;break;
    case 'articleFile':choose('article');break;
    case 'applyStory':api.setArticle(j,$('fulltext').value);modal.close();pane='review';redrawJob();break;
    case 'include':case 'exclude':case 'locate':{
      const p=j.review.blocks.find(b=>b.role==='review');
      if(act==='locate'){$('p-'+p.no).scrollIntoView({block:'center'});$('p-'+p.no).querySelector('select').focus();break;}
      api.setRole(j,p.no,act==='include'?'body':'drop');redrawJob();toast('已更新第 '+p.no+' 段的分类');break;
    }
    case 'approve':confirmReview(j);break;
    case 'forceReview':complete(j);break;
    case 'packet':packetPreview(j);break;
    case 'packet-out':saveJSON('draft-'+j.id+'.json',api.draftPacket(j,model));break;
    case 'compare-schema':choose('compareSchema');break;
    case 'simulate':simulate(j).catch(error);break;
    case 'undo':api.check(j,false);redrawJob();toast('已撤销复核');break;
    case 'save':saveJSON('batch.json',batch);dirty=false;header();toast('已请求下载复核进度');break;
    case 'reviewed':saveJSON('reviewed.json',api.reviewed(batch));break;
    case 'sourcecsv':download('sources.csv',Batch.sourceCsv(batch),'text/csv;charset=utf-8');break;
    case 'csv':download('tasks.csv',api.statusCSV({...batch,jobs:filterJobs()}),'text/csv;charset=utf-8');break;
    case 'textout':{
      const r=api.manuscript(j);
      const fileList=r.attachments.map((s,i)=>'附件 '+(i+1)+'　'+s);
      download('article-'+j.id+'.txt',[...(j.checked?[]:['〔复核草稿〕']),r.title,...r.body,...fileList].join('\n\n'));break;
    }
    case 'useform':{
      const modules=[...new Set(batch.jobs.map(j=>j.module).filter(Boolean))];
      show('选择目标表单',`<label>目标模块<select id="moduleChoice">${modules.map(v=>opt(v,v,schemaName())).join('')}${opt('','自定义名称',modules.length?'?':'')}</select></label>
      <label>自定义模块名<input id="moduleText" placeholder="自定义名称时填写"></label>
      <label>字段模板<select id="formChoice"><option value="form">文章 · 标题、来源、正文、附件等</option><option value="events">活动 · 名称、电话、地址、日期</option><option value="custom">自定义字段清单</option></select></label>
      <label>自定义字段，每行一个，星号标记必填<textarea id="fieldText" rows="4" placeholder="标题*&#10;摘要&#10;正文"></textarea></label>
      <p class="muted">更换后会重置字段选择。附带模板是通用示例，实际站点请使用“载入配置”。</p>`,dialogActions('applyform','应用模板'));break;
    }
    case 'applyform':{
      const module=$('moduleChoice').value||$('moduleText').value.trim();
      if(!module)throw Error('请填写模块名');
      const type=$('formChoice').value;
      const schema={...(fixtures[type]||fixtures.form),module,heading:''};
      if(type==='custom')schema.fields=$('fieldText').value.trim().split(/\r?\n/).filter(s=>s.trim()).map(label=>({label,type:/附件/.test(label)?'file':/正文/.test(label)?'textarea':/链接|网址/.test(label)?'url':'text'}));
      setMapping(schema);break;
    }
    case 'load-schema':choose('schema');break;
    case 'save-map':saveJSON('mapping.json',model.config);break;
    case 'coverage':download('coverage.csv',Mapping.coverage(batch,model),'text/csv;charset=utf-8');break;
    case 'reset-map':setMapping(form);break;
  }
}
function schemaName(){return model.config.schema.module;}
document.addEventListener('click',e=>{
  const target=e.target.closest('button[data-act]');
  if(target&&!target.disabled){try{click(target);}catch(err){error(err);}}
});
document.addEventListener('input',e=>{
  if(e.target.id==='search'){query=e.target.value;page=0;rows();}
  if(e.target.id==='sourceSearch'){sourceQuery=e.target.value;sourcePage=0;sourceRows();}
});
document.addEventListener('change',async e=>{
  const el=e.target;
  try{
    if(el.dataset.map){
      const edits={...manual,[el.dataset.map]:el.value};
      setMapping(form,null,edits);
    }else if(el.dataset.no){
      api.setRole(currentJob(),Number(el.dataset.no),el.value);redrawJob(true);
    }else if(el.id==='kind'){kind=el.value;page=0;rows();}
    else if(el.id==='dup'){onlyDup=el.checked;sourcePage=0;sourceRows();}
    else if(el.id==='input')await readInput(el.files[0]);
    else if(el.id==='folder'&&el.files.length) {
      if(el.files.length>20000)throw Error('附件数量超过 2 万，请分批核对。');
      const list=Array.from(el.files,f=>({path:(f.webkitRelativePath||f.name).replace(/^[^/]+\//,''),size:f.size}));
      api.matchFiles(batch,list);modal.close();dirty=true;render();
      const all=batch.jobs.flatMap(j=>j.attachments);
      toast('已匹配 '+all.filter(a=>a.state==='名称匹配').length+' / '+all.length+' 个附件引用');
    }else if(el.id==='compareSchema' && el.files.length) {
      const file=el.files[0];
      if(file.size>2000000)throw Error('字段配置过大');
      compareForm(JSON.parse(await file.text()));
    }else if(el.id==='schema' && el.files.length) {
      if(el.files[0].size>2000000)throw Error('字段配置过大');
      const obj=JSON.parse(await el.files[0].text());
      if(obj.format==='cms-form-3')setMapping(obj);
      else if(obj.format==='cms-map-3')setMapping(obj.schema,obj);
      else throw Error('请选择 cms-form-3 或 cms-map-3 格式的 JSON 文件');
      toast('已载入字段配置，仅供本地复核');
    }else if(el.id==='article' && el.files.length) {
      const file=el.files[0],job=currentJob(),editor=$('fulltext');
      if(file.size>2000000)throw Error('原文文件过大，请控制在 2 MB 以内');
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(!modal.open||!editor||editor!==$('fulltext')||job!==currentJob())return;
      if(/\.html?$/i.test(file.name)){previewHtml(job,raw);return;}
      if(/\.txt$/i.test(file.name)){$('fulltext').value=raw;return;}
      previewSource(job,JSON.parse(raw));
    }
  }catch(err){error(err);}
});
window.addEventListener('dragover',e=>{
  e.preventDefault();if(!modal.open && e.dataTransfer.types.includes('Files')) $('drag').hidden=false;
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drag').hidden=true;});
window.addEventListener('drop',async e=>{
  e.preventDefault();$('drag').hidden=true;
  if(modal.open&&!modal.querySelector('.droparea'))return;
  try{
    if(e.dataTransfer.files.length!==1)throw Error('请一次导入一份清单');
    await readInput(e.dataTransfer.files[0]);
  }catch(err){error(err);}
});
document.addEventListener('keydown',e=>{
  if(modal.open||e.target.closest('input,select,textarea')||view!=='tasks')return;
  if(e.key==='Escape'&&mobile){mobile=false;render();}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
    const list=filterJobs(),n=list.indexOf(currentJob())+(e.key==='ArrowDown'?1:-1);
    if(list[n]){e.preventDefault();jump(list[n].id);}
  }
});
window.addEventListener('beforeunload',e=>{if(dirty&&!demo){e.preventDefault();e.returnValue='';}});
try{
  const input=JSON.parse($('initial-state').textContent);
  if(input)init(api.restore(input.batch),input.batch.sheet,false,input.form,input.mapping);
  else example();
}catch(err){example();error(err);}

