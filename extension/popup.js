'use strict';
const byId=id=>document.getElementById(id);
const labels={h1:'标题',text:'文字',table:'表格',file:'附件',media:'媒体',link:'链接',pagination:'分页'};
let current=null,page=null,busy=false,formMode=false;
function message(text,error=false) {
  byId('status').textContent=text;
  byId('status').dataset.error=String(error);
}
function reset() {
  current=null; page=null;
  byId('preview').replaceChildren();
  byId('results').hidden=byId('comparison').hidden=true;
  byId('filter').value='all';
}
function mode(form) {
  if (busy || form===formMode) return;
  reset();formMode=form;
  byId('articleTab').setAttribute('aria-pressed',String(!form));
  byId('formTab').setAttribute('aria-pressed',String(form));
  byId('articleBox').hidden=form;byId('formBox').hidden=!form;
  message(form?'请自行确认页面为空白新增表单。':'仅提取当前页面，不自动翻页。');
}
function display() {
  const list=byId('preview');
  list.replaceChildren();
  const filter=byId('filter').value;
  const rows=formMode?current.fields:current.blocks;
  rows.forEach((row,i)=>{
    if (!formMode && ((filter==='material'&&!['media','file'].includes(row.kind)) ||
       (filter==='check'&&!['link','pagination'].includes(row.kind)))) return;
    const li=document.createElement('li'),tag=document.createElement('span');
    tag.textContent=formMode?('F'+String(i+1).padStart(3,'0')+' · '+row.type+
      (row.required?' · 必填':'')+(row.readOnly?' · 只读':'')+(row.optionCount!=null?' · '+row.optionCount+' 项':'')):
      (i+1)+' · '+(row.zone==='chrome'?'页面边栏':labels[row.kind]||'文字');
    li.append(tag,formMode?[row.section,row.label].filter(Boolean).join(' / '):row.text);
    list.append(li);
  });
  if (!list.childElementCount) list.textContent='此筛选下没有分段。';
  list.scrollTop=0;
}
async function assertPage(tab) {
  const [now]=await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab || tab.id!==now?.id || tab.url!==now.url) {
    reset();throw Error('当前页面已变化，请重新读取。');
  }
}
async function collect() {
  if (busy) return;
  reset();busy=true;
  const buttons=['read','describe','articleTab','formTab','module'];
  buttons.forEach(id=>byId(id).disabled=true);
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if (!tab?.id || !tab.url?.startsWith('https://'))throw Error('请打开获准使用的 HTTPS 页面。');
    const name=byId('module').value.trim();
    if (formMode&&!name) throw Error('请填写工作表里的目标模块名。');
    const [{result}]=await chrome.scripting.executeScript({
      target:{tabId:tab.id},func:formMode?inspectForm:inspectCurrent,
      args:formMode?[tab.url,name]:[tab.url]
    });
    if (!result || result.error) throw Error(result?.error||'未获取到内容。');
    await assertPage(tab);
    current=result;page={id:tab.id,url:tab.url};
    byId('filter').hidden=formMode;
    byId('compare').hidden=!formMode;
    byId('info').textContent=formMode?name+' · '+result.fields.length+' 个字段':
      result.extraction.method+' · '+result.blocks.length+' 段';
    const warnings=formMode?[...result.issues,'操作入口 · '+(result.actions.join('、')||'未识别')]:
      [result.extraction.pagination?'可能分页，请逐页核实。':'','附件 '+result.blocks.filter(b=>b.kind==='file').length+
        ' · 媒体 '+result.blocks.filter(b=>b.kind==='media').length+' · 筛选不影响导出'];
    byId('issues').textContent=warnings.filter(Boolean).join(' / ');
    byId('issues').hidden=false;
    byId('save').textContent=formMode?'导出表单 JSON':'导出来源 JSON';
    display();byId('results').hidden=false;message(tab.url);
  } catch(e) {reset();message(e.message,true);}
  finally {buttons.forEach(id=>byId(id).disabled=false);busy=false;}
}
async function exportData(copy) {
  if (!current) return;
  try {
    const record=current;
    await assertPage(page);
    if (current!==record) return;
    const data=JSON.stringify(record,null,2);
    if (copy) {
      try {await navigator.clipboard.writeText(data);message('已复制完整 JSON，请只粘贴到可信位置。');}
      catch {message('剪贴板不可用，请使用导出 JSON。',true);}
      return;
    }
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;a.download=formMode?'form.json':'source.json';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    message(formMode?'在工作台的“字段映射”中选择“载入配置”。':'请在对应任务中选择“补充原文”并导入来源 JSON。');
  } catch(e) {message(e.message,true);}
}
byId('articleTab').onclick=()=>mode(false);
byId('formTab').onclick=()=>mode(true);
byId('read').onclick=byId('describe').onclick=collect;
byId('module').oninput=()=>{reset();message('模块已更改，请重新读取。');};
byId('filter').onchange=display;
byId('copy').onclick=()=>exportData(true);
byId('save').onclick=()=>exportData(false);
byId('compare').onclick=()=>{byId('packet').value='';byId('packet').click();};
byId('packet').onchange=async e=>{
  const file=e.target.files[0],form=current;
  if (!file || !formMode || !form) return;
  const area=byId('comparison');
  area.hidden=true;
  try {
    if (file.size>2000000) throw Error('请选择 2 MB 以内的单条核对单。');
    const data=JSON.parse(await file.text());
    if (form!==current) return;
    await assertPage(page);
    if (form!==current) return;
    const {count,errors}=comparePacket(form,data);
    area.textContent=errors.length?'请核对 · '+errors.join(' / '):count+' 个字段标识一致。未检查实际值，未写入表单。';
    area.hidden=false;
  } catch(err) {message(err instanceof SyntaxError?'文件不是有效的 JSON。':err.message,true);}
};
