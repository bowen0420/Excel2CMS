'use strict';

const Boundary=(()=>{
 const clean=s=>String(s??'').trim();
 const key=s=>clean(s).normalize('NFKC').replace(/[\u200b-\u200f\uFEFF\s·—《》〈〉“”‘’""、，。:：,、_]/g,'').toLowerCase();
 const prefix=/^\s*["“]?\s*(新增[^：:\n]{0,12}|关联政策|关联图解|关联链接|已有政策|待核对)[：:]\s*/;
 const urlre=/https?:\/\/[^\s、，。；\u4e00-\u9fff"“”<>｜]+/gi;
 function scrub(raw){
   try{
     const u=new URL(raw);
     if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.host==='')return null;
     let removed=false;
     for(const k of [...u.searchParams.keys()])if(/session|ticket|access_token|openid|credential|passwor|api.?key|signature|token|secret|^(key|code|auth|token|signature|sid|pass|password|secret|jwt|sk|apikey|api_key|shareid|userid|user_id|oauth|state|sso)$/i.test(k)){u.searchParams.delete(k);removed=true}
     if(u.hash&&!/^#\d+$/.test(u.hash)){u.hash='';removed=true}
     return {url:u.href,host:u.hostname,removed};
   }catch{return null}
 }
 function parse(text,rows=null){
   if(text.length>3000000)throw Error('请拆分至 300 万字以内。');
   const lines=text.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n').split('\n'),tasks=[],bad=[];
   let cur=null;
   for(const [i,row] of lines.entries()){
     const m=row.match(prefix),s=clean(row);if(!s||s==='"'){if(cur&&cur.quote){cur.raw+='\n';if(s==='"'){cur.quote=false;cur.end=i+1}}continue}
     if(rows||m||!cur||cur.verb==='待核对'&&cur.raw.includes('://')||(!m&&!cur.quote&&/https?:\/\//.test(s)&&cur.raw.includes('://'))){
       cur={start:i+1,end:i+1,verb:m?m[1]:rows?.[i+1]?.verb||'待核对',raw:'',quote:s.startsWith('"')};tasks.push(cur)
     }
     cur.end=i+1;cur.raw+=(cur.raw?'\n':'')+(m?row.slice(m[0].length):row);
     if(s.endsWith('"')&&s.length>1)cur.quote=false;
   }
   const map=new Map(),refs=[];
   for(const task of tasks){
     const matches=Array.from(task.raw.matchAll(urlre));let last=0;
     if(!matches.length){bad.push('第 '+task.start+' 行找不到网址');continue}
     for(const [idx,m] of matches.entries()){
       const title=task.raw.slice(last,m.index).replace(/^\s*["“、，；;,]?\s*(?:\d{1,3}\s*[、.．)）]\s*)?/,'').replace(/["”]\s*$/,'').trim();
       const line=task.start+(task.raw.slice(0,m.index).match(/\n/g)||[]).length;
       last=m.index+m[0].length;
       const safe=scrub(m[0]);if(!safe){bad.push('第 '+line+' 行网址异常');continue}
       const {url,host,removed}=safe;
       if(!map.has(url))map.set(url,{id:map.size+1,url,host,titles:[],verbs:[],refs:[],warnings:[],removed});
       const x=map.get(url),note=/^\d{4}年\d{1,2}月根据|征求意见（未收到/.test(title);
       const ref={...rows?.[task.start],line,from:task.start,to:task.end,pos:idx+1,total:matches.length,verb:task.verb,title,note,id:x.id};
       if(!x.verbs.includes(task.verb))x.verbs.push(task.verb);
       if(title&&!note&&!x.titles.includes(title))x.titles.push(title);
       x.removed=x.removed||removed;
       x.refs.push(ref);refs.push(ref);
     }
     if(task.raw.slice(last).replace(/["”\s，。、；,;]+/g,''))bad.push('第 '+task.start+' 行网址之后还有文字，请核对');
   }
   const records=[...map.values()];
   for(const x of records){
     x.title=x.titles[0]||(x.refs.some(r=>r.note)?'进展说明所附来源（非正式标题）':'缺少标题，请定位具体文章');
     x.submit=x.verbs.includes('新增政策');
     x.kind=x.verbs.length>1?'核对用途':x.submit?'新增候选':x.verbs[0].includes('已有')?'查找已有':x.verbs[0].includes('图解')?'图解关联':x.verbs[0].includes('相关')||x.verbs[0].includes('关联')?'关联线索':'核对用途';
     x.list=/\/(?:index(?:_\d+)?|list|list_\d+)\.(?:s?html?|aspx|jsp)(?:[?#]|$)/i.test(x.url)&&!x.titles.length;
     if(x.list){x.kind='列表待定位';x.warnings.push('未指定具体文章，不能抓取整页或默认首条。')}
     if(!x.titles.length&&!x.list)x.warnings.push('缺正式标题，核对材料用途。');
     if(x.refs.some(r=>r.note))x.warnings.push('编辑进展说明与原政策分开，请勿拼进旧文。');
     if(x.verbs.length>1)x.warnings.push('同址有不同指令，逐项确认关联对象。');
     if(x.titles.length>1)x.warnings.push('同一链接对应多种标题。');
     if(x.verbs.some(v=>/新增.*已有/.test(v)))x.warnings.push('操作同时出现新增与已有，请核对原记录。');
     if(x.removed)x.warnings.push('已去除会话或身份参数，请使用公开永久链接。');
     if(x.host==='mp.weixin.qq.com')x.warnings.push('未读取微信原文，图文及图片需通过授权素材核对。');
     if(/^http:/.test(x.url)||/^[0-9.]+$/.test(x.host))x.warnings.push('请确认正式 HTTPS 来源，扩展不读取该地址。');
     if(x.kind==='图解关联')x.warnings.push('图解可能只有图片，逐张核对顺序和说明。');
     if(!x.submit&&x.refs.some(r=>!r.item))x.warnings.push('请补充应关联的事项编号或原记录，不能从重复次数推断。');
     if(new Set(x.refs.map(r=>r.scope).filter(Boolean)).size>1)x.warnings.push('同址对应多个采集范围，请按事项分别审核，不能共用同一份正文结论。');
   }
   const m=new Map();
   for(const r of records){if(!r.titles.length)continue;const k=key(r.title);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
   for(const xs of m.values())if(xs.length>1)for(const x of xs)x.warnings.push('存在同名异址，核对版本。');
   return {tasks:tasks.length,refs,records,bad,multi:tasks.filter(t=>(t.raw.match(urlre)||[]).length>1).length}
 }
 function fromSheet(sheet){
   const re=/^(?:链接|链接地址|来源网址|网址|原文链接|文章链接|url)$/i, find=(arr,regex)=>arr.findIndex(x=>regex.test(clean(x)));
   const h=sheet.rows.findIndex(r=>find(r.cells,re)>=0);
   if(h<0)throw Error('请提供含“链接”列的工作表。');
   const head=sheet.rows[h].cells,u=find(head,re),t=find(head,/^(标题|文章标题|推送标题|政策名称|名称)$/),v=find(head,/^(指令|操作|操作类型|用途|类型)$/);
   const lines=[],notes=[],rows={};
   const cols={item:/^(?:事项|问题|咨询|记录)(?:id|编号|编码)$/i,scope:/^(?:采集范围|正文范围|采集对象)$/,unit:/^所在单位$/,channel:/^(?:发布到|目标栏目)$/,module:/^(?:模块|目标模块)$/,origin:/^原文行号$/,ordinal:/^链接序位$/,originalId:/^来源编号$/,existing:/^已有记录编号$/,comments:/^核对备注$/};
   const positions=Object.entries(cols).map(([k,re])=>[k,find(head,re)]);
   for(const row of sheet.rows.slice(h+1)){
     if(!row.line||row.line>100000)throw Error('行号超限，请拆分工作表');
     const text=clean(row.cells[u]),target=clean(row.links[u]);
     const url=target||text;
     if(row.flags.length||row.notes.length)notes.push('第 '+row.line+' 行有批注、公式或隐藏内容，回表核对。');
     if(target&&/^https?:\/\//i.test(text)&&target!==text)notes.push('第 '+row.line+' 行显示地址与超链接不同。');
     if(!url&&!clean(row.cells[t]))continue;
     const v0=clean(row.cells[v])||'待核对',title=clean(row.cells[t]);
     rows[row.line]={verb:v0,...Object.fromEntries(positions.map(([k,n])=>[k,clean(row.cells[n])]))};
     const line=(prefix.test(url)?url:title+' '+url).replace(/[\r\n]+/g,' ');
     lines[row.line-1]=line
   }
   const z=parse(lines.join('\n'),rows);z.bad.push(...notes);return z;
 }
 function classify(raw,expected=''){
   const blocks=raw.filter(x=>x&&clean(x.text)).map(x=>({...x,text:clean(x.text)}));
   if(!blocks.length||blocks.length>3500||blocks.reduce((a,x)=>a+x.text.length,0)>350000)throw Error('内容为空或过长，请先选定一篇完整文章。');
   const wanted=key(expected);let started=false,tail=false,foundTitle=false;
   let warnings=[],pending=[];
   let sawDate=false,postSection=false,lastTitle='';
   for(const [i,b] of blocks.entries()){
     const s=b.text, k=key(s),same=wanted&&k===wanted;
     let role='body',why='正文范围内的连续内容';
     const begin=/^(各|致|有关单位|各有关|为贯彻|为进一步|根据|[一二三四五六七八九十]+[、.．]|第[一二三四五六七八九十百零0-9]+[条章节]|[（(][一二三四五六七八九十]+[）)])/.test(s);
     const stamp=/^(?:19|20)\d{2}\s*[年.\/-]\s*\d{1,2}\s*[月.\/-]\s*\d{1,2}\s*日?$/.test(s);
     const end=/^(?:相关稿件|相关阅读|相关推荐|延伸阅读|相关新闻|相关规则|规则变迁|上一篇|下一篇|更多新闻|网民留言|返回规则目录|返回上一页|阅读原文|分享|分享到|打印本页|关闭窗口|返回首页|在看|点赞|写留言|版权(?:所有)?)(?:[：:\s>》»]|$)|^(?:©|备案号|主办单位[：:]|技术支持单位[：:])/.test(s);
     const meta=/^(?:索引号|公开类别|发文日期|发布日期|发布时间|发布机构|发布机关|信息来源|消息来源|来源|作者|编辑|浏览次数|访问量|索取号|字体大小|文件编号|发文文号|信息分类)[：:\s|]/.test(s);
     const docno=/^.{0,12}[〔\[【]\d{4}[〕\]】]\s*\d+\s*号$/.test(s);
     const linkFile=b.kind==='file'||/\.(pdf|docx?|xlsx?|pptx?|zip|rar)(?:\s|$|[?#）)])/i.test(s)||/^(点击查看文件下载|附件下载|文件下载|查阅全文|正文下载)$/.test(s);
     const isPic=['image','video','media'].includes(b.kind);
     const isSupplement=/^(附件|附表|附录|附[：:]|材料下载|下载附件|附[一二三四五六七八九十\d]+[\s：:])/.test(s);
     const special=/^[(（]?此页无正文|^[(（]?以下无正文/.test(s);
     if(b.kind==='pagination'){role='review';why='可能分页，逐页核实全文后再排除提示'}
     else if(b.zone==='chrome'){role='drop';why='导航、侧栏或页脚区域，检查是否误排正文'}
     else if(linkFile){role='file';why='下载或附件线索，单独核文件和正文引用'}
     else if(isPic){role='media';why='保留原位置，人工核对图文、视频或二维码用途'}
     else if((same||b.kind==='h1')&&!started&&!tail){role='title';why=foundTitle?'重复标题，不在正文重复录入':'标题单独映射';foundTitle=true;lastTitle=s}
     else if(!started&&(/^(当前位置|首页[ >›》]|您现在的位置|热门搜索|扫一扫|打印|返回首页|无障碍|收藏|字号|字体[：: ])/i.test(s)||/^(政策原文|分类标签|受理服务|扶持力度|申报程序|提交材料|申报条件)$/.test(s))){role='drop';why='页头或栏目导航候选'}
     else if(end||/^[〔【\[(（]?\s*返回\s*[〕】\])）]?$/.test(s)){role='drop';why='页面功能或相关推荐，检查下方内容';if(started)tail=true}
     else if(tail){role='review';why='疑似正文结尾之后仍有内容，不能直接丢弃'}
     else if(special){role='review';why='版式提示不能用作终点，向后检查落款'}
     else if(meta){role=started?'review':'meta';why=started?'文中出现来源或编辑信息，核实是否属于原文':'元数据与内文分开，核对文号、来源或日期'}
     else if(isSupplement){role='review';why='附件可能是正文内嵌全文，也可能只是附件名。逐项判断'}
     else if(!started&&stamp&&!docno){role='review';why='文前独立日期，核对是否为原文组成部分'}
     else if(!started&&!begin&&!docno&&!foundTitle&&b.kind!=='table'){
       role='review';why='没有可靠的标题或开篇信号，需手动标记';
     }else if(sawDate&&!postSection&&!stamp){
       postSection=true;role='review';why='落款后仍有内容。请分辨附文、联系人和页尾，不能只按日期截断';
     }else{
       started=true;
       if(stamp){sawDate=true;why='落款日期，与网页发布时间分开，不在这里截断'}
       else if(sawDate||isSupplement){postSection=true;why='落款后的内容，核对正式附文或联系方式'}
       if(docno)why='公文文号，保留一次';
       if(b.kind==='table')why='表格按整体保留，核对列、表头及合并关系';
       if(/^(联系人|咨询电话|技术支持|政策咨询|监督电话)/.test(s))why='可能是文章专用联系方式，不能按网站页脚删除';
     }
     if(b.kind==='link'&&role==='body'){role='review';why='正文内含链接，保留文字并核实目标'}
     b.why=why;b.role=b.initial=role;b.no=i+1;
     if(role==='review')pending.push(i);
   }
   if(!foundTitle&&wanted)warnings.push('未从素材中核实完整标题，需与清单逐字比对。');
   if(lastTitle&&wanted&&key(lastTitle)!==wanted)warnings.push('来源页标题与目标标题不同，请核对文件版本。');
   if(postSection)warnings.push('落款之后还有内容，请逐段检查附文、联系人和落款。');
   if(!blocks.some(b=>b.role==='body'))warnings.push('未识别到可靠正文，请检查图解、列表页、动态加载或单独文件。');
   if(!tail)warnings.push('未识别到明确页尾，人工确认最后一段和下方附件。');
   if(blocks.some(b=>b.kind==='table'))warnings.push('检查表头、跨行跨列及单元格内容。仅有文字时须对照原表。');
   if(blocks.some(b=>b.kind==='media'||b.kind==='image'||b.kind==='video'))warnings.push('媒体按原位标记。核对每张图片或改判排除，视频需另行处理。');
   if(blocks.some(b=>b.links))warnings.push('含引用或可点击文字，目标网址和附件需逐项回看。');
   if(blocks.some(b=>/详见附件|见附件|参见附件/.test(b.text))&&!blocks.some(b=>b.role==='file'))warnings.push('正文提到附件但未提取到独立文件，请核查遗漏。');
   return {blocks,warnings}
 }
 function plain(s){return clean(s).split(/\r?\n/).filter(l=>l.trim()).map(text=>({kind:'text',text}))}
 return {parse,fromSheet,clean,key,classify,scrub,plain}
})();
module.exports = Boundary;
