'use strict';
// Only describe a single top-level form. Never return control values, option text, or hidden fields.
function inspectForm(expected,moduleName){
  try{
    const url=new URL(location.href);
    if(url.href!==expected || url.protocol!=='https:' || url.username || url.password ||
       url.search || url.hash || /\/(?:login|signin|user|account|security|password|auth|pay|checkout|bank|delete|edit|update)(?:[./]|$)/i.test(url.pathname))
      throw Error('请选择不含记录参数的 HTTPS 空白新增页。');
    const visible=el=>el.getClientRects().length>0 && !el.hidden && getComputedStyle(el).visibility!=='hidden';
    const forms=Array.from(document.forms).filter(visible);
    if(forms.length!==1 || document.querySelector('input[type="password"]'))
      throw Error('需要一个可见的非登录表单。也可手工编写 form.json。');
    const form=forms[0];
    const safe=s=>typeof s==='string'&&s.length>0&&s.length<=64&&
      !/[<>\u0000-\u001f@]|https?:|[?&]\w+=|密码|票据|密钥|账号|验证码|身份证号|银行卡|令牌|登录|passwd|token|secret|cookie|password|sessionid|authorization|api.?key/i.test(s);
    if(!safe(moduleName))throw Error('请填写简短的模块名称。');
    const fields=[];
    let partial=!!form.querySelector('iframe,[role=combobox],[role=listbox]');
    for(const el of form.querySelectorAll('input,select,textarea,[contenteditable="true"]')){
      if(!visible(el) || ['hidden','password','submit','button','reset','image'].includes(el.type))continue;
      // Use explicit labels only. A label wrapping controls could contain option text.
      const plain=Array.from(el.labels||[]).find(l=>visible(l)&&!l.querySelector('input,textarea,select,[contenteditable]'));
      const label=(el.getAttribute('aria-label')||plain?.innerText||'').trim().replace(/\s+/g,' ');
      if(!safe(label)||!label.replace(/[：:*＊\s]/g,'')){partial=true;continue;}
      const type=el.isContentEditable?'richtext':el.localName==='select'?(el.multiple?'multi':'select'):el.type;
      const field={label,type,required:!!el.required||el.getAttribute('aria-required')==='true',
        readOnly:!!el.readOnly||!!el.disabled};
      if(el.maxLength>0)field.maxLength=el.maxLength;
      if(el.localName==='select'){field.optionCount=el.options.length;partial=true;}
      if(type==='file'){field.multiple=!!el.multiple;field.accept=el.accept;}
      if(type==='radio')partial=true;
      fields.push(field);
      if(fields.length>240)throw Error('请缩小到一个新增表单。');
    }
    if(!fields.length)throw Error('没有可识别的字段标签，请使用手写配置。');
    const buttons=Array.from(form.querySelectorAll('button,[role="button"]')).filter(visible);
    const actions=buttons.map(el=>el.innerText.trim()).filter(s=>/^(预览|保存草稿|存为草稿|暂存|暂存草稿|保存为草稿|保存|发布|提交)$/.test(s));
    const route=/^\/[a-z0-9._/-]{0,240}$/i.test(url.pathname)?url.pathname:'';
    return {format:'cms-form-3',module:moduleName,site:url.origin,route,page:'add',actions,fields,partial:partial||!route};
  }catch(err){return {error:err.message};}
}
