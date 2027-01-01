'use strict';

// Chrome serializes this function on its own. The workbench passes an inert
// template fragment and the CLI passes a plain tree made by html_tree.py.
function inspectCurrent(expected, saved = null) {
  try {
    const fail = msg => { throw Error(msg); };
    const live = saved === null;
    const here = new URL(live ? location.href : expected);
    if (here.href !== expected || here.protocol !== 'https:' || here.username || here.password ||
        here.hash || here.port || !here.hostname.includes('.') || /^[0-9.]+$/.test(here.hostname) ||
        /(?:\.local|\.internal|\.lan|\.corp|\.localhost)$/.test(here.hostname) ||
        /\/(?:admin|login|signin|console|manage|account|inbox|auth|oauth|private)(?:\/|\.|$)/i.test(decodeURIComponent(here.pathname)) ||
        [...here.searchParams].some(([k,v]) => !/^(?:id|page|article_id|p)$/i.test(k) || !/^\d{1,12}$/.test(v))) {
      fail('需要不含身份参数的公开 HTTPS 永久链接。');
    }
    const clean = s => String(s || '').replace(/[\s\u200b\ufeff]+/g,' ').trim();
    const attr = (el,k) => el.getAttribute ? el.getAttribute(k) : el.attrs?.[k] ?? null;
    const hidden = el => {
      if (el.hidden || attr(el,'hidden') != null || attr(el,'aria-hidden') === 'true' ||
          /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?)\s*(?:!important)?\s*(?:$|;)/i.test(attr(el,'style')||'')) return true;
      if (!live) return false;
      const s = getComputedStyle(el);
      return s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' ||
        s.opacity === '0' || (s.display !== 'contents' && !el.getClientRects().length);
    };
    const filePattern = /\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|7z|csv|od[tp]|ofd|wps|rtf|txt)(?:[?#]|$)/i;
    const roots = [], headings = [], canonical = [], metaTitles = [], attachments=[];
    let count=0, chars=0, pages=false, serial=0;
    const children = el => el.childNodes || [];
    const isNoise = /(?:^|[\s_-])(?:breadcrumb[s]?|sidebar|related|recommend(?:ed)?|advert(?:isement)?|ads?|share|social|toolbar|copyright|comments?|menu|nav(?:igation)?|footer|pager|pagination|page-next|print-btn)(?:$|[\s_-])/i;
    const isStrong = /(?:^|\s)(?:js_content|trs_editor|article[_-]?(?:detail[_-]?)?(?:body|content|text)|post[_-]?(?:body|content)|entry-content|rich_media_content|news[_-]?(?:text|content)|zwgk_content|content正文|detail[_-]?content|zoom)(?:$|\s)/i;
    function collect(el,depth=0,chrome=false,inLink=false) {
      if (++count>50000 || depth>100) fail('页面过于复杂，请先选取单篇文章。');
      if (el.nodeType===3) {
        const text=el.nodeValue || '';
        if ((chars+=text.length)>2000000) fail('网页文字过长。');
        const len=chrome?0:clean(text).length;
        return {tag:'#',text,len,links:inLink?len:0,lines:0};
      }
      const tag=el.localName || 'fragment';
      const get=k=>attr(el,k)||'';
      if (tag==='input' && /^password$/i.test(get('type'))) fail('请勿在登录页面操作。');
      if (tag==='link' && /\bcanonical\b/i.test(get('rel'))) canonical.push(get('href'));
      if (tag==='meta' && get('property').toLowerCase()==='og:url') canonical.push(get('content'));
      if (tag==='meta' && get('property').toLowerCase()==='og:title') metaTitles.push(clean(get('content')));
      if (tag==='link' && /\bnext\b/i.test(get('rel'))) pages=true;
      if (/^(?:script|style|title|template|noscript|input|button|select|object|link|meta|base|option|dialog)$/.test(tag)) return;
      if (el.nodeType!==11 && el.nodeType!==9 && (el.nodeType!==1 || hidden(el))) return;
      if (tag==='form') return;
      const names=(get('id')+' '+get('class')).toLowerCase();
      const role=get('role');
      if (/(?:^|\s)(?:pagination|pager|page-next)(?:$|\s)/.test(names) ||
          (tag==='a' && /\bnext\b/i.test(get('rel')))) pages=true;
      chrome ||= /^(?:nav|aside|footer)$/.test(tag) || /^(?:navigation|complementary|contentinfo|banner)$/.test(role) || isNoise.test(names);
      const node={tag,chrome,kids:[],len:0,links:0,lines:0,start:serial++};
      node.title=tag==='h1'||get('id')==='activity-name'||/^(?:article|news|post)[_-]?title$/i.test(get('class'));
      node.media=/^(?:img|video|audio|canvas|svg|iframe|embed)$/.test(tag);
      if (node.media) node.alt=clean(get('alt')).slice(0,300);
      node.link=tag==='a' && !!get('href');
      node.file=node.link && (attr(el,'download')!=null || filePattern.test(get('href')));
      node.editable=tag==='textarea' || el.isContentEditable || /^(?:true|plaintext-only)$/i.test(get('contenteditable')) || attr(el,'contenteditable')==='';
      if (!node.media && !node.editable) for (const child of children(el)) {
        const n=collect(child,depth+1,chrome,inLink||node.link);
        if (!n) continue;
        node.kids.push(n);
        node.len+=n.len; node.lines+=n.lines; node.links+=n.links;
        if (n.editable) node.editable=true;
        if (n.media || n.link || n.rich) node.rich=true;
      }
      node.end=serial;
      if (chrome) return node;
      if (node.file) attachments.push(node);
      if (node.title && node.len) headings.push(node);
      if (tag==='p' && node.len>node.links) ++node.lines;
      const strong=isStrong.test(names) || /\barticleBody\b/i.test(get('itemprop'));
      const article=tag==='article'||role==='article';
      const main=tag==='main'||role==='main';
      const prose=node.len-node.links;
      if ((strong||article||main||/^(?:div|section|td|body|fragment)$/.test(tag)) &&
          (prose>0 && node.links<=node.len*0.6) &&
          (strong||article||main||node.lines>=2||prose>=90)) {
        const signal = strong ? 115 : article ? 95 : main ? 48 : tag==='body'||tag==='fragment' ? -12 : 0;
        const score=signal + Math.min(50,node.lines*10) + Math.min(prose,1200)/24 - 90*node.links/node.len;
        roots.push({node,score,method:strong?'正文标记':article?'文章区域':main?'主内容区':'段落密度',explicit:strong||article});
      }
      return node;
    }
    if ((live ? document : saved).querySelectorAll?.('input[type=password]').length) fail('请勿在登录页面操作。');
    const tree=live ? document.body : saved;
    if (!tree) fail('页面尚未加载完成。');
    if (live) {
      for (const e of document.querySelectorAll('meta[property="og:title"]')) metaTitles.push(clean(attr(e,'content')));
      if (document.querySelectorAll('link[rel=next]').length) pages=true;
    }
    collect(tree);
    if (!live) {
      if (!canonical.length) fail('保存的 HTML 缺少 canonical 或 og:url 来源标记，请改用扩展导出 JSON。');
      for (const value of canonical) {
        let verified=false;
        try { verified=/^https:\/\//i.test(value) && new URL(value).href===here.href; } catch {}
        if (!verified) fail('网页标注的原文链接与任务不匹配，请核实来源。');
      }
    }
    roots.sort((a,b)=>b.score-a.score || a.node.len-b.node.len);
    if (!roots.length) fail('没有足够的正文内容，请打开单篇详情页或粘贴原文。');
    const top=roots[0], root=top.node;
    const within=(a,b)=>a.start<=b.start && b.start<a.end;
    // Compare independent siblings, not the same text in nested wrappers.
    let last=null;
    for (const {node} of roots.filter(r=>r.explicit||r.score>=top.score-9).sort((a,b)=>a.node.start-b.node.start)) {
      if (last && !within(last,node)) fail('存在多篇相近的候选正文，请打开单篇详情页。');
      last=node;
    }
    if (root.editable) fail('候选正文包含可编辑区域，请改用只读详情页。');
    const flat=n=>n.tag==='#'?n.text:n.kids.map(flat).join(n.tag==='tr'?' | ':n.tag==='table'||n.tag==='tbody'||n.tag==='thead'?' / ':'');
    const blocks=[];
    let total=0, buf='', linked=false, zone=false, title=false;
    function add(value,kind='text',links=false) {
      const text=clean(value);
      if (!text) return;
      if ((total+=text.length)>350000 || blocks.length>=3500) fail('文章过长，请分段核对。');
      const b={kind,text};
      if (zone) b.zone='chrome';
      if (links) b.links=['待核'];
      blocks.push(b);
    }
    function flush() {
      add(buf,title?'h1':linked?'link':'text',linked);
      buf='';linked=false;
    }
    function walk(n) {
      if (n.tag==='#') {buf+=n.text;return;}
      const separate=n.chrome!==zone || n.file || n.media || n.title ||
        /^(?:p|div|section|article|header|li|ul|ol|h[1-6]|table|br|hr|blockquote|pre|figure|figcaption|nav|aside|footer|dt|dd)$/.test(n.tag);
      if (separate) flush();
      const oldZone=zone,oldTitle=title;
      zone=n.chrome; title||=n.title;
      if (n.file) {
        add(clean(flat(n)) || '〔无文字附件，请对照原页〕','file',true);
        if (n.rich) add('附件包含媒体，请核对原件','media');
      } else if (n.media) add('〔'+n.tag+'〕 '+(n.alt||'核对原件'),'media');
      else if (n.tag==='table') {
        add(flat(n),'table');
        if (n.rich) add('表格含媒体或链接，核对原件','media');
      } else {
        if (n.link) {linked=true;if (!clean(flat(n))) buf+='〔无文字链接〕';}
        for (const child of n.kids) walk(child);
      }
      if (separate) flush();
      zone=oldZone;title=oldTitle;
    }
    if (!headings.some(h=>within(root,h))) {
      if (headings.length===1) add(flat(headings[0]),'h1');
      else if (metaTitles.length===1) add(metaTitles[0],'h1');
    }
    walk(root);
    flush();
    // Some CMS templates place the download panel next to the body.
    const parent=roots.filter(r=>r.node!==root && within(r.node,root) && ['文章区域','主内容区'].includes(r.method))
      .sort((a,b)=>b.node.start-a.node.start)[0]?.node;
    if (parent) for (const attachment of attachments) {
      if (within(parent,attachment) && !within(root,attachment)) walk(attachment);
    }
    if (pages) add('下一页（请核查分页）','pagination');
    if (!blocks.some(b=>!b.zone && ['text','table','link'].includes(b.kind))) fail('只发现标题或附件，请手动核对原文。');
    return {format:'excel2cms-source-1',url:here.href,blocks,
      extraction:{method:top.method,origin:live?'browser':'html',pagination:pages,
        characters:blocks.filter(b=>!b.zone && b.kind==='text').reduce((sum,b)=>sum+b.text.length,0)}};
  } catch(err) {return {error:err.message};}
}

if (typeof module!=='undefined') module.exports=inspectCurrent;
