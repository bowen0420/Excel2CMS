'use strict';
const Batch = require('./Batch.cjs');
const Mapping=(()=>{
 const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s*＊：:()（）_\-]/g,'');
 const text=(s,n=64)=>{if(typeof s!=='string'||!s.trim()||s.length>n||/[\u0000-\u001f<>]|https?:\/\/|[?&]\w+=/.test(s))throw Error('字段或模块名称异常，请仅提供简短可见标签');return s.trim()};
 const match=(s,group)=>group.some(q=>norm(q)===norm(s));
 const sensitive=/密码|口令|账号密码|登录|证件号码|身份证号|银行卡|验证码|凭据|密钥|令牌|password|passwd|cookie|token|secret|sessionid|authorization|api[ _-]?key|access[ _-]?key|private[ _-]?key/i;
 const blocked=/^id$|记录编号|唯一标识|系统编号|审核|审批|删除|状态|发布开关|立即发布|是否发布|是否上架|权限|角色|支付|财务账号|密码|登录|密钥|凭据|访问令牌|验证码|^是否公开$|自动发布|^发布状态$|^上线|^下架|^上架|^发布设置|^审核|^启用|^状态|publish|password|authenticat|approv|submit|delete|permission|account|^status$|^role$|^pin$|系统生成|内网地址|站内(链接|地址)|权重|置顶|文章模板|^模板$|^编辑$|^抄送|^链接地址$|^操作$|^发布时间$|^发布时刻$|^发布人$|^创建时间$|更新时间|自动编号|^发布$|^保存$|^提交$/i;
 const excluded=/^(操作类型|用途|操作|指令|事项编号|原文行号|链接序位|来源编号|已有记录编号|工作表|采集范围|目标模块|模块|录入场景|备注|核对备注|账号|复核记录|审核备注)$/;
 const types='text textarea select richtext date datetime number url file checkbox radio email tel multi unknown'.split(' ');
 const names={text:'单行',textarea:'多行',select:'下拉',richtext:'富文本',date:'日期',datetime:'日期时间',number:'数值',url:'网址',file:'文件',checkbox:'复选',radio:'单选',email:'邮箱',tel:'电话',multi:'多选',unknown:'待确认'};
 const urlNames=['原文链接','原文网址','来源网址','外网原文','链接','网址','URL','文章链接','原文地址','出处链接'];
 const fileNames=['文件','附件','上传附件','附件路径','附件名','文件名','文档附件','文章附件','附件清单','附件上传','上传文件','文档上传','附件文件名','附件文件'];
 const bodyNames=['正文','文章正文','body','article body','正文内容','文章内容','内容正文','候选正文','正文文本','正文内容文本','资讯内容'];
 const colURL='原文链接',colFile='附件清单',colBody='候选正文';
 const common=[
  ['标题','文章标题','推送标题','资讯标题','政策名称','稿件标题','新闻标题','title','咨询标题','问题标题','文稿标题','标题名称'],
  bodyNames,urlNames,fileNames,['文章摘要','简介摘要','摘要','内容摘要','summary','摘要内容'],
  ['消息来源','文章来源','信息来源','来源单位','来源机构','发文机构','发布机构'],
  ['业务类型','业务专区','业务分类','业务类型专区'],
  ['内容类别','推文类型','文章类别','文章类型'],
  ['发布到','发布栏目','目标栏目','所属栏目','栏目名称'],
  ['所在单位','填报单位','报送单位'],
  ['联系人','联系人员','联络人'],['联系电话','联系方式','联系人电话','电话','联系电话号码'],
  ['服务地址','地址','详细地址','办公地址'],['服务事项名称','事项名称','事项标题'],
  ['服务分类','类型','事项类别','服务类别'],['电子邮箱','邮箱','Email'],
  ['单位名称','机构名称','组织名称','企业名称','单位全称','机构全称','company name'],['咨询内容','问题描述','咨询问题','问题内容'],['回复内容','解答内容','答复内容','答复意见'],['项目名称','项目全称','申请项目名称','project name'],['负责人','项目负责人','负责人姓名'],['所属地区','所在地区','所属区域'],['受理部门','承办部门'],['开始日期','起始日期'],['截止日期','结束日期'],['服务简介','服务介绍','服务说明'],['跳转地址','跳转链接'],['项目简介','项目介绍'],
  ['邮政编码','邮编'],['服务时间','办事时间','开放时间'],['所属区县','区县','行政区']
 ];
 const actionSet=['添加','新增','保存','保存草稿','存为草稿','暂存','暂存草稿','保存为草稿','保存并发布','保存并上架','保存并提交','发布','提交','提交审核','确定','确认','上架','删除','预览','返回','关闭'];
 function snapshot(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('未取得可识别的表单结构');
  const address=new URL(raw.site);if(address.protocol!=='https:'||address.username||address.password)throw Error('请输入 HTTPS 站点，不含登录信息');
  if(!Array.isArray(raw.fields)||raw.fields.length<1||raw.fields.length>240)throw Error('需提供 1 至 240 个可见字段');
  const fields=[];
  for(const v of raw.fields){
   if(!v||typeof v.label!=='string'||sensitive.test(v.label)||v.type==='password'||v.type==='hidden')continue;
   const label=text(v.label.replace(/^[*＊\s]+|[:：*＊\s]+$/g,''));
   let type=String(v.type||'unknown').toLowerCase();
   if(type==='select-one')type='select';if(type==='select-multiple')type='multi';
   if(type==='datetime-local')type='datetime';if(/ewebeditor|富文本|contenteditable/i.test(type))type='richtext';
   if(!types.includes(type))type='unknown';
   const f={id:'F'+String(fields.length+1).padStart(3,'0'),label,type,required:v.required===true||/[*＊]/.test(v.label),readOnly:v.readOnly===true||v.disabled===true};
   if(Number.isInteger(v.maxLength)&&v.maxLength>0&&v.maxLength<=1000000)f.maxLength=v.maxLength;
   if(['select','radio','multi'].includes(type)&&Number.isSafeInteger(v.optionCount)&&v.optionCount>=0)f.optionCount=v.optionCount;
   if(v.section)f.section=text(v.section);
   if(v.anchor&&/^[A-Za-z0-9_$.:/-]{1,120}$/.test(v.anchor)&&!sensitive.test(v.anchor))f.anchor=v.anchor;
   if(v.widget&&['eWebEditor','TinyMCE','CKEditor','UEditor','设计区','ARIA','原生','框架'].includes(v.widget))f.widget=v.widget;
   if(v.via&&['label','aria','group','cell','placeholder','editor','name'].includes(v.via))f.via=v.via;
   if(['select','radio','multi','checkbox'].includes(type)&&Array.isArray(v.options)){
    if(v.options.length>500||v.options.some(o=>typeof o!=='string'||o.length>120||/[\u0000-\u001f<>]|https?:\/\//i.test(o)))throw Error('选项过多或标签异常，请缩小范围');
    f.options=v.options.map(x=>x.trim());f.optionCount=f.options.length;
    f.unavailable=f.options.map((_,i)=>!!v.unavailable?.[i]);
   }
   if(type==='file'){f.multiple=v.multiple===true;f.accept=typeof v.accept==='string'&&/^[\w.+*\/,\s-]{0,260}$/.test(v.accept)?v.accept.trim():''}
   if(['number','date','datetime'].includes(type))for(const k of ['min','max','step'])if(v[k]&&/^[\d:T.\-]{1,32}$|^any$/.test(String(v[k])))f[k]=String(v[k]);
   fields.push(f)
  }
  if(!fields.length)throw Error('没有适合核对的字段。');
  const has=(...choices)=>fields.some(f=>match(f.label,choices));
  const news=has('所在单位')&&has('发布到')&&has('文章标题','资讯标题')&&has('文章内容','资讯内容','来源网址');
  const pushForm=has('业务类型','业务专区')&&has('推文类型','内容类别')&&has('文章标题','标题')&&has('外网原文','文章内容');
  const english=news&&/^(?:添加|新增|新建|创建|修改|编辑)英文资讯$/.test(raw.heading||'');
  const profile=english&&!pushForm?'英文资讯':news&&pushForm?'多个模块特征':news?'资讯管理':pushForm?'内容推送':'通用表单';

  const actions=[...new Set((Array.isArray(raw.actions)?raw.actions:[]).filter(s=>actionSet.includes(s)))].sort();
  const page=['add','edit','unknown'].includes(raw.page)?raw.page:'unknown';
  const heading=raw.heading&&/^(添加|新建|新增|创建|编辑|修改)[\u4e00-\u9fffA-Za-z0-9 ]{0,17}$/.test(raw.heading)?text(raw.heading):'';
  const derived=heading.replace(/^(?:添加|新建|新增|创建|编辑|修改)/,'').trim();
  const module=raw.module?text(raw.module):['资讯管理','英文资讯','内容推送'].includes(profile)?profile:derived&&!/^(?:表单|记录|信息|内容|数据|页面)$/.test(derived)?derived:'未命名模块';
  const route=typeof raw.route==='string'&&/^\/[a-z0-9._\/%#-]{0,240}$/i.test(raw.route)&&!sensitive.test(raw.route)?raw.route:'';
  return {format:'cms-form-3',site:address.origin,route,module,profile,page,heading,actions,partial:raw.partial===true,fields}
 }
 function warnings(s){
  const z=[];
  if(s.page!=='add')z.push(s.page==='edit'?'当前是编辑页，禁止套用新增配置。':'尚未确认是空白新增页。');
  if(s.module==='未命名模块')z.push('请填写业务模块名，以便区分同站点表单。');
  if(s.profile==='多个模块特征')z.push('有多个模块特征，请仅选择一个新增表单。');
  if(['资讯管理','英文资讯','内容推送'].includes(s.profile)&&norm(s.profile)!==norm(s.module))z.push('字段特征与指定模块不一致，请核对页面。');
  if(s.partial)z.push('存在未识别或跨域控件，当前结构不完整。');
  if(s.actions.some(a=>/发布|上架/.test(a))&&!s.actions.some(a=>/^(保存|暂存|存为草稿|保存草稿|保存为草稿|暂存草稿)$/.test(a)))z.push('有发布或上架操作，未识别独立保存按钮，请勿自动提交。');
  if(!s.actions.length)z.push('未识别操作按钮，保存方式未知。');
  if(actionsForDraft(s).length>1)z.push('多个草稿按钮，无法确定唯一入口。');
  if(s.profile==='英文资讯')z.push('使用当前资讯页，按用户或表格核实单位与栏目，区分大小写。');
  if(!actionsForDraft(s).length)z.push('没有明确的草稿按钮，本工具禁止自动保存。');
  if(s.fields.some(f=>f.via==='placeholder'||f.via==='name'))z.push('有弱标签提示，请人工指定列或保持留空。');
  return z
 }
 const actionsForDraft=s=>s.actions.filter(a=>['保存草稿','存为草稿','暂存草稿','保存为草稿'].includes(a));
 const imageSlot=f=>f.type==='file'&&/^(正文图片|正文插图|插图上传|内容图片|文中图片|文章插图|正文图片上传)$/.test(norm(f.label));
 function difference(a,b){
  const old=snapshot(a),now=snapshot(b),changes=[];
  for(const [k,n] of Object.entries({site:'站点',route:'页面路径',module:'模块',profile:'表单类型',page:'页面模式',heading:'页标题',partial:'完整性',actions:'操作按钮'}))if(JSON.stringify(old[k])!==JSON.stringify(now[k]))changes.push(n+'变化');
  for(let i=0;i<Math.max(old.fields.length,now.fields.length);i++){
   const l=old.fields[i],r=now.fields[i];
   if(!l||!r){changes.push(l?l.label+' 已移除':r.label+' 新增');continue}
   const ks={label:'标签或顺序',type:'类型',section:'分区',anchor:'定位',widget:'组件',via:'标签依据',required:'必填',readOnly:'只读',maxLength:'长度',options:'选项文字或顺序',unavailable:'选项禁用状态',optionCount:'选项数',accept:'允许格式',multiple:'多文件',min:'下限',max:'上限',step:'步长'};
   const diff=Object.keys(ks).filter(k=>JSON.stringify(l[k])!==JSON.stringify(r[k])).map(k=>ks[k]);
   if(diff.length)changes.push(l.id+' '+l.label+' 的'+diff.join('、')+'变化')
  }
  return changes
 }
 function invalidSite(s){return s.partial||s.page!=='add'||['多个模块特征'].includes(s.profile)||s.module==='未命名模块'||(['资讯管理','英文资讯','内容推送'].includes(s.profile)&&norm(s.profile)!==norm(s.module))}
 function sourceColumns(b){
   const c=new Set();
   function add(s){if(typeof s==='string'&&s.trim()&&!sensitive.test(s)&&!blocked.test(s)&&!excluded.test(s)&&s.length<=64&&!/[\u0000-\u001f<>]|https?:\/\//i.test(s))c.add(s.trim())}
   if(Array.isArray(b.columns))b.columns.forEach(add);
   let article=false;
   for(const j of b.jobs){
    for(const [k] of j.fields)add(k);
    if(j.files.length)add(colFile);
    if(j.url)add(colURL);
    if(j.kind==='article'&&(j.url||j.review))article=true
   }
   if(article&&![...c].some(s=>match(s,bodyNames)))add(colBody);
   if(c.size>300)throw Error('列过多，请只核对本模块使用的字段');
   return [...c].sort()
 }
 function compatible(f,c){
  if(imageSlot(f))return false;
  if(f.type==='file')return match(c,fileNames);
  if(match(c,fileNames))return false;
  if(match(c,urlNames))return match(f.label,urlNames);
  if(match(f.label,urlNames))return match(c,urlNames);
  if(match(c,bodyNames)||match(f.label,bodyNames))return (match(c,bodyNames)&&match(f.label,bodyNames))||(match(c,bodyNames)&&['richtext','textarea'].includes(f.type)&&!match(f.label,['消息来源','所在单位','发布到','抄送','摘要','回复内容','答复意见']));
  const guard=[['所在单位','填报单位','报送单位'],['消息来源','文章来源','信息来源','来源单位','来源机构','发文机构','发布机构'],['发布到','发布栏目','目标栏目','所属栏目','栏目名称']];
  for(const g of guard)if(match(f.label,g)||match(c,g))return match(c,g)&&match(f.label,g);
  return true
 }
 function plan(s,columns,manual={}){
  const seen=new Map(),rules=[],identity=f=>norm(f.section)+'|'+norm(f.label);
  for(const f of s.fields)seen.set(identity(f),(seen.get(identity(f))||0)+1);
  const allowed=new Set(s.fields.map(f=>f.id));
  if(!manual||typeof manual!=='object'||Array.isArray(manual)||!Object.keys(manual).every(a=>allowed.has(a)&&typeof manual[a]==='string'))throw Error('人工指定项无效，请重新选择');
  for(const f of s.fields){
   const fixed=f.readOnly||blocked.test(f.label)||seen.get(identity(f))>1;
   const choices=fixed?[]:columns.filter(c=>compatible(f,c));
   const scoped=choices.filter(c=>f.section&&norm(c).replace(/[./]/g,'')===norm(f.section+f.label));
   const exact=scoped.length?scoped:choices.filter(c=>norm(c)===norm(f.label));
   const named=choices.filter(c=>common.some(g=>match(f.label,g)&&match(c,g)));
   const pool=exact.length?exact:named;
   let source='',state='',why='';
   if(f.readOnly||blocked.test(f.label)){state='保留原值';why='只读、系统生成或影响发布的字段'}
   else if(imageSlot(f)){state='正文配图';why='按正文段号处理，独立于普通附件'}
   else if(seen.get(identity(f))>1){state='同名冲突';why='多个控件使用同一标签，请区分区域后重读'}
   else if(Object.hasOwn(manual,f.id)){
    source=manual[f.id];
    if(source&&!choices.includes(source))throw Error(f.label+' 的人工映射已失效');
    state=source?'人工指定':'暂不映射';why=source?'已手动选择来源列':'已手动留空'
   }else if(['placeholder','name'].includes(f.via)){state='标签待确认';why='只有弱标签，需人工指明来源'}else if(pool.length===1){
    source=pool[0];state=exact.length?'同名匹配':'别名建议';why=exact.length?'规范化标签相同':'按语义别名匹配，需人工确认'
   }else if(pool.length>1){state='多列冲突';why='候选列为 '+pool.join('、')}
   else{state=f.required?'必填缺列':'待匹配';why='没有唯一的对应列'}
   if((fixed||imageSlot(f))&&manual[f.id])throw Error('不能覆盖受保护或有冲突的控件');
   rules.push({id:f.id,label:f.label,type:f.type,required:f.required,source,state,why,choices})
  }
  const used=new Map();
  for(const r of rules)if(r.source)used.set(r.source,(used.get(r.source)||0)+1);
  for(const r of rules){
   if(r.source&&used.get(r.source)>1){r.why='来源列“'+r.source+'”被多个控件占用，需改判';r.source='';r.state='重复占用'}
   if(r.source){
    const hints={richtext:'核对设计区、边界及图表',select:'逐条核对下拉项',file:'核对格式与上传结果',multi:'多选需逐项核对',radio:'核实选项',checkbox:'核实勾选含义',unknown:'控件类型待确认',date:'核对日期含义',datetime:'核对具体时刻'};
    if(hints[r.type])r.why+='。'+hints[r.type]
   }
  }
  return rules
 }
 function bind(schema,batch,previous=null,manual=null){
  const s=snapshot(schema),columns=sourceColumns(batch);
  if(previous){
   if(previous.format!=='cms-map-3'||!previous.schema||!Array.isArray(previous.columns))throw Error('请选择本版生成的 mapping.json');
   const old=snapshot(previous.schema);
   if(invalidSite(s)||invalidSite(old))throw Error('当前模块、页面类型或控件尚未确认，不能复用旧配置。');
   if(old.site!==s.site||old.module!==s.module||old.profile!==s.profile)throw Error('站点或模块不一致，旧配置未套用。');
   const diff=difference(old,s);if(diff.length)throw Error('不能复用。'+diff.slice(0,8).join('。'));
   if(JSON.stringify(previous.columns)!==JSON.stringify(columns))throw Error('来源列发生变化，未套用旧配置，请重新匹配。')
  }
  const edits=manual??previous?.manual??{},rules=plan(s,columns,edits);
  const config={format:'cms-map-3',mode:'review-only',schema:s,columns,manual:edits,mappings:rules.map(({choices,...r})=>r)};
  return {config,rules,warnings:warnings(s),unmatched:columns.filter(c=>!rules.some(r=>r.source===c)),reused:!!previous}
 }
 function getValue(job,src){
  if(src===colURL)return job.url;
  if(src===colFile)return job.files.join('；');
  if(match(src,bodyNames)&&job.kind==='article'&&job.review)return job.review?.blocks.filter(x=>x.role==='body').map(x=>x.text).join('\n')||'';
  return job.fields.find(x=>x[0]===src)?.[1]||''
 }
 function assess(j,model){
  const {schema:s}=model.config;
  if(j.module&&norm(j.module)!==norm(s.module))return {skip:true,notes:['目标模块不符，保留在原清单']};
  if(/关联|图解|人工核对/.test(j.action)||j.existing)return {skip:true,notes:['关联、已有或用途待核，不套用新增表单']};
  const notes=[];
  if(!j.module)notes.push('清单未指定目标模块');
  for(const [i,r] of model.rules.entries()){
   const f=s.fields[i],v=r.source?getValue(j,r.source):'';
   if(!r.source){if(r.required&&r.state==='保留原值')notes.push(r.label+' 保留系统值，人工核对必填');else if(r.required||/冲突|重复/.test(r.state))notes.push(r.label+' 缺少唯一映射');continue}
   if(!v){if(r.required)notes.push(r.label+' 缺值');continue}
   if(f.maxLength&&v.length>f.maxLength)notes.push(r.label+' 超出长度限制');
   if(r.type==='number'&&!/^-?(?:\d+|\d*\.\d+)$/.test(v))notes.push(r.label+' 数值格式待核');
   if(r.type==='url'&&!/^https?:\/\/[^\s]+$/i.test(v))notes.push(r.label+' 网址无效');
   if(r.type==='date'||r.type==='datetime'){
    const a=v.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/);
    if(!a||new Date(Date.UTC(+a[1],+a[2]-1,+a[3])).toISOString().slice(0,10)!==a[0].slice(0,10)||(r.type==='datetime'&&v.length<16))notes.push(r.label+' 日期或时刻待核')
   }
   if(['multi','select','radio'].includes(r.type)&&f.options){
    const vals=r.type==='multi'?v.split(/[;；]/).map(x=>x.trim()):[v];
    if(vals.some(v=>f.options.filter((o,k)=>!f.unavailable[k]&&o===v).length!==1))notes.push(r.label+' 选项不存在、不可用或不唯一')
   }else if(['multi','select','radio','checkbox','unknown'].includes(r.type))notes.push(r.label+' 人工核对控件或选项');
   if(r.type==='file')notes.push(r.label+' 核对上传入口');
   if(r.type==='richtext'||r.source===colBody)notes.push(r.label+' 核对正文范围和媒体');
  }
  return {skip:false,notes}
 }
 function csv(m){return Batch.table([['序号','后台字段','控件','必填标记','来源列','匹配结果','复核说明'],...m.rules.map(r=>[r.id,r.label,names[r.type],r.required?'有':'未见',r.source,r.state,r.why])])}
 function coverage(b,m){return Batch.table([['任务号','表格行','原文行号','适用范围','映射检查','材料预检','全局提示'],...b.jobs.map(j=>{const a=assess(j,m);return [j.id,j.line,j.origin,a.skip?'不套用':'待复核',a.notes.join(' / ')||'未检出映射缺项',Batch.pending(j).join(' / '),m.warnings.join(' / ')]})])}
 return {norm,blocked,bodyNames,actionsForDraft,imageSlot,difference,bind,plan,snapshot,invalidSite,names,assess,sourceColumns,csv,coverage,getValue}
})();
module.exports = Mapping;
