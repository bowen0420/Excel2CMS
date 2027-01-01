'use strict';
const read=document.getElementById('read');
const describe=document.getElementById('describe');
const save=document.getElementById('save');
const preview=document.getElementById('preview');
const statusLine=document.getElementById('status');
let current=null;
async function collect(form){
  read.disabled=describe.disabled=save.disabled=true;
  preview.hidden=true;
  current=null;
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!tab?.id || !tab.url?.startsWith('https://'))throw Error('请打开获准使用的 HTTPS 页面。');
    const moduleName=document.getElementById('module').value.trim();
    if(form&&!moduleName)throw Error('请填写工作表里的目标模块名。');
    const [{result}]=await chrome.scripting.executeScript({
      target:{tabId:tab.id}, func:form?inspectForm:inspectCurrent, args:form?[tab.url,moduleName]:[tab.url]
    });
    if(!result||result.error)throw Error(result?.error||'未取得可供核对的内容');
    current=result;
    statusLine.textContent=form?result.fields.length+' 个字段，导出前请检查路径和标签。':
      result.url+' · '+result.blocks.length+' 段，请逐段检查。';
    preview.textContent=form?JSON.stringify(result,null,2):result.blocks.map((b,i)=>(i+1)+' · '+b.text).join('\n\n');
    preview.hidden=false;
    save.disabled=false;
    save.textContent=form?'导出表单 JSON':'导出来源 JSON';
  }catch(e){statusLine.textContent=e.message;}
  finally{read.disabled=describe.disabled=false;}
}
read.onclick=()=>collect(false);
describe.onclick=()=>collect(true);
save.onclick=()=>{
  if(!current)return;
  const form=current.format==='cms-form-3';
  const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=form?'form.json':'source.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  statusLine.textContent=form?'请在工作台的“字段映射”中选择“载入配置”。':'在对应任务中选择“补充原文”，导入来源 JSON。';
};
