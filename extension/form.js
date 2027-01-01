'use strict';
// Self-contained function serialized by chrome.scripting. No control values or option text.
function inspectForm(expected,moduleName) {
  try {
    const url=new URL(location.href);
    if (url.href!==expected || url.protocol!=='https:' || url.username || url.password ||
      url.search || url.hash || !/^\/(?!\/)[a-z0-9._/-]{0,240}$/i.test(url.pathname) ||
      /\/(?:login|signin|user|account|security|password|auth|pay|checkout|bank|delete|edit|update)(?:[./]|$)/i.test(url.pathname))
      throw Error('请选择不含记录参数的 HTTPS 空白新增页。');
    const visible=el=>{
      if (!el || el.hidden || el.getAttribute('aria-hidden')==='true' || !el.getClientRects().length) return false;
      const s=getComputedStyle(el);
      return s.display!=='none' && s.visibility!=='hidden' && s.opacity!=='0';
    };
    const forms=Array.from(document.forms).filter(visible);
    if (forms.length!==1 || document.querySelector('input[type="password"]'))
      throw Error('需要一个可见的非登录表单。也可手工编写 form.json。');
    const form=forms[0];
    const safe=s=>typeof s==='string'&&s.trim().length>0&&s.length<=64&&
      !/[<>\u0000-\u001f@]|https?:|[?&]\w+=|密码|票据|密钥|账号|验证码|身份证号|银行卡|令牌|凭据|登录|passwd|token|secret|cookie|password|sessionid|authorization|api.?key/i.test(s);
    if (!safe(moduleName)) throw Error('请填写简短的模块名称。');
    const tidy=s=>String(s||'').trim().replace(/\s+/g,' ');
    // Restrict nested labels to plain text and inline typography. Do not
    // traverse inputs, selected options, editors or arbitrary external nodes.
    function labelText(el,level=0) {
      if (level>5 || !visible(el) || el.isContentEditable ||
          !/^(?:label|legend|span|strong|b|em|i|small|th|abbr|sup|div)$/.test(el.localName)) return '';
      return tidy(Array.from(el.childNodes).slice(0,40).map(n=>n.nodeType===3?n.nodeValue:
        n.nodeType===1?labelText(n,level+1):'').join(''));
    }
    const fields=[],issues=new Set(),seen=new Set();
    if (form.querySelector('iframe,[role=combobox],[role=listbox]')) issues.add('框架或自定义控件需手动确认');
    const controls=form.querySelectorAll('input,select,textarea,[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]');
    if (controls.length>1000) throw Error('表单控件过多，请缩小范围。');
    for (const el of controls) {
      if (!visible(el) || ['hidden','password','submit','button','reset','image'].includes(el.type))continue;
      let label=tidy(el.getAttribute('aria-label')),via='aria';
      const labelled=tidy(el.getAttribute('aria-labelledby'));
      if (!label && labelled) {
        const refs=labelled.split(' ').slice(0,4).map(id=>document.getElementById(id));
        if (refs.every(ref=>ref&&form.contains(ref)&&!ref.contains(el)&&!ref.querySelector('input,select,textarea,[contenteditable]')))
          label=tidy(refs.map(ref=>labelText(ref)).join(' '));
      }
      if (!label) {
        via='label';
        label=Array.from(el.labels||[]).map(node=>labelText(node)).find(Boolean)||'';
      }
      if (!safe(label)||!label.replace(/[：:*＊\s]/g,'')) {issues.add('已略过无可靠标签的字段');continue;}
      let type=el.isContentEditable?'richtext':el.localName==='select'?(el.multiple?'multi':'select'):el.type;
      if (type==='datetime-local') type='datetime';
      if (!/^(?:text|textarea|select|multi|richtext|date|datetime|number|url|file|checkbox|radio|email|tel)$/.test(type)) {
        type='unknown';issues.add('存在未支持的控件');
      }
      const section=labelText(el.closest?.('fieldset')?.querySelector(':scope > legend'));
      const field={label,type,via,required:!!el.required||el.getAttribute('aria-required')==='true'||/[*＊]/.test(label),
        readOnly:!!el.readOnly||!!el.disabled||!!el.matches?.(':disabled')||el.getAttribute('aria-readonly')==='true'||el.getAttribute('aria-disabled')==='true'};
      if (safe(section)) field.section=section;
      const key=[field.section||'',label].join('|').normalize('NFKC').toLowerCase().replace(/[:*\s]/g,'');
      if (seen.has(key)) issues.add('同分区内存在同名字段');
      seen.add(key);
      if (el.maxLength>0) field.maxLength=el.maxLength;
      if (el.localName==='select') field.optionCount=el.options.length;
      if (/^(?:select|multi|radio)$/.test(type)) issues.add('选项文字未采集，请另行补齐');
      if (type==='file') {
        field.multiple=!!el.multiple;
        if (/^[\w.+*\/,\s-]{1,260}$/.test(el.accept||'')) field.accept=el.accept;
      }
      if (/^(?:date|datetime|number)$/.test(type)) for (const k of ['min','max','step']) {
        const v=el.getAttribute(k);
        if (v && /^(?:[\d:T.\-]{1,32}|any)$/.test(v)) field[k]=v;
      }
      fields.push(field);
      if (fields.length>240) throw Error('请缩小到一个新增表单。');
    }
    if (!fields.length) throw Error('没有可识别的字段标签，请使用手写配置。');
    const actions=Array.from(form.querySelectorAll('button,[role="button"]'))
      .filter(el=>visible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true')
      .map(el=>tidy(el.innerText||el.getAttribute('aria-label')))
      .filter(s=>/^(预览|保存草稿|存为草稿|暂存|暂存草稿|保存为草稿|保存|发布|提交|保存并发布|提交审核)$/.test(s));
    if (actions.filter(s=>/草稿$/.test(s)).length>1) issues.add('存在多个草稿入口');
    return {format:'cms-form-3',module:moduleName.trim(),site:url.origin,route:url.pathname,page:'add',
      actions,fields,partial:issues.size>0,issues:[...issues]};
  } catch(err) {return {error:err.message};}
}

// Runs only in the popup. Never pass a reviewed packet to the page.
function comparePacket(form,packet) {
  if (form?.format!=='cms-form-3' || packet?.format!=='excel2cms-draft-1' ||
      !Array.isArray(packet.fields) || !packet.fields.length || packet.fields.length>240 ||
      !Array.isArray(packet.files)) throw Error('请选择工作台导出的单条草稿核对单。');
  if (['site','route','module'].some(k=>packet[k]!==form[k])) throw Error('站点、路径或模块不匹配。');
  const tidy=s=>String(s||'').trim().replace(/^[*＊\s]+|[:：*＊\s]+$/g,'');
  const errors=[],used=new Set();
  for (const v of packet.fields) {
    if (!/^F\d{3}$/.test(v?.id)||used.has(v.id)) throw Error('字段编号异常或重复。');
    used.add(v.id);
    const f=form.fields[Number(v.id.slice(1))-1];
    if (!f || tidy(f.label)!==v.label || (f.section||'')!==v.section || f.type!==v.type || f.readOnly)
      errors.push(v.id+' 的标签、分区、控件类型或只读状态不符');
  }
  form.fields.forEach((f,i)=>{
    const id='F'+String(i+1).padStart(3,'0');
    if (f.required && !used.has(id)) errors.push(id+' 必填字段未列入核对单');
  });
  if (form.partial) errors.push('表单结构不完整，需人工复核');
  if (packet.files.length) errors.push('附件需人工逐件核实');
  return {count:used.size,errors};
}
