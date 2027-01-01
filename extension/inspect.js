'use strict';
// This function is injected as a standalone function. No dependencies, writes or requests.
function inspectCurrent(expected) {
  try {
    const reject = message => { throw new Error(message); };
    const here = new URL(location.href);
    if (here.href !== expected || here.protocol !== 'https:' || here.username || here.password ||
        here.hash || here.port || !here.hostname.includes('.') || /^[0-9.]+$/.test(here.hostname) ||
        /(?:\.local|\.internal|\.lan|\.corp|\.localhost)$/.test(here.hostname) ||
        /\/(?:admin|login|signin|console|manage|account|inbox|auth|oauth|private)(?:\/|\.|$)/i.test(decodeURIComponent(here.pathname)) ||
        [...here.searchParams].some(([key,value]) =>
          !/^(?:id|page|article_id|p)$/i.test(key) || !/^\d{1,12}$/.test(value))) {
      reject('请选择不含身份参数的公开 HTTPS 永久链接，或手动提供原文。');
    }
    const visible = node => {
      if (!node.getClientRects().length) return false;
      const style = getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    };
    const find = s => Array.from(document.querySelectorAll(s)).filter(visible);
    if (find('input[type=password]').length) reject('请勿在登录页面操作。');
    const selectors = ['#js_content','.TRS_Editor','#articleContent','.article-content',
      '.article-body','.article-detail-content','article','[itemprop="articleBody"]','main'];
    let root;
    for (const selector of selectors) {
      const matches = find(selector);
      if (matches.length>1) reject('存在多篇候选文章，请打开单篇详情页。');
      if (matches.length) { root=matches[0]; break; }
    }
    if (!root || root.querySelector('input[type=password],textarea,[contenteditable="true"]'))
      reject('没有找到唯一、只读的正文区域，请手动提供原文。');

    const blocks = [];
    let text='', kind='text', zone='', hasLink=false, count=0, length=0;
    function add(value, type=kind) {
      const clean=String(value||'').replace(/\s+/g,' ').trim();
      if (!clean) return;
      length+=clean.length;
      if (length>350000 || blocks.length>=3500) reject('文章太长，请手动提供原文。');
      const block={kind:type,text:clean};
      if (zone) block.zone=zone;
      if (hasLink) block.links=['待核'];
      blocks.push(block);
    }
    function flush() {
      add(text);
      text=''; kind='text'; hasLink=false;
    }
    function walk(node,depth=0) {
      if (++count>50000 || depth>100) reject('页面过于复杂，请手动提供原文。');
      if (node.nodeType===3) { text+=node.nodeValue; return; }
      if (node.nodeType!==1) return;
      const tag=node.localName;
      if (/^(script|style|template|noscript|form|textarea|input|button|select|object|link|meta)$/.test(tag)
          || node.hidden || node.getAttribute('aria-hidden')==='true' || !visible(node)) return;
      const boundary=/^(p|div|section|li|ul|ol|h[1-6]|table|br|hr|blockquote|pre|figure|figcaption|nav|aside|footer)$/.test(tag);
      const previous=zone;
      if (boundary) flush();
      if (/^(nav|aside|footer)$/.test(tag)) zone='chrome';
      if (tag==='h1') kind='h1';
      if (tag==='table') {
        add(node.innerText,'table');
        if(node.querySelector('a,img,iframe,video')) add('表格含媒体或链接，核对原件','media');
      } else if (/^(img|video|audio|canvas|svg|iframe)$/.test(tag)) {
        flush();
        add('〔'+tag+'〕 '+(node.getAttribute('alt')||'核对原件'),'media');
      } else {
        if (tag==='a' && node.getAttribute('href')) {
          hasLink=true;
          if (/\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|csv)(?:[?#]|$)/i.test(node.getAttribute('href'))) kind='file';
          else if (kind==='text') kind='link';
          if (!node.innerText?.trim()) text+='〔无文字链接〕';
        }
        for (const child of node.childNodes) walk(child,depth+1);
      }
      if (boundary) flush();
      zone=previous;
    }
    const titles=find('h1,#activity-name');
    if (titles.length===1 && !root.contains(titles[0])) add(titles[0].innerText,'h1');
    walk(root);
    flush();
    if (find('.pagination,.pager,a[rel=next],.page-next').length) add('下一页（请核查分页）','pagination');
    if (!blocks.length) reject('未提取到文字，请手动提供原文。');
    return {format:'excel2cms-source-1',url:here.href,blocks};
  } catch(e) { return {error:e.message}; }
}
