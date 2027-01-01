'use strict';

const SheetReader = (() => {
  const fail=m=>{throw Error(m)}, dec=new TextDecoder('utf-8',{fatal:true});
  const mib=1024*1024;
  const tags=(n,t)=>Array.from(n.getElementsByTagNameNS('*',t));
  const one=(n,t)=>tags(n,t)[0];
  const attr=(n,k)=>n?.getAttribute(k)||'';
  const chars=n=>tags(n,'t').filter(x=>x.parentNode.localName!=='rPh').map(x=>x.textContent).join('');
  function indexCol(s) {
    const a=/^[A-Z]{1,3}/.exec(s||'');if(!a)fail('无效的列坐标');
    return Array.from(a[0]).reduce((n,c)=>26*n+c.charCodeAt(0)-64,0)-1;
  }
  function rel(base,to) {
    if(!to||/[\\?#:]/.test(to))return '';
    const p=to.startsWith('/')?[]:base.split('/').slice(0,-1);
    for(const u of to.split('/')){if(!u||u==='.')continue;if(u==='..'){if(!p.length)return '';p.pop()}else p.push(u)}
    return p.join('/');
  }
  const table=Array.from({length:256},(_,b)=>{for(let i=0;i<8;i++)b=b&1?(b>>>1)^0xedb88320:b>>>1;return b>>>0});
  function crc(bytes){let n=0xffffffff;for(let c of bytes)n=(n>>>8)^table[(n^c)&255];return (n^0xffffffff)>>>0}
  function zip(buffer){
    const a=new Uint8Array(buffer), v=new DataView(buffer), u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    let p=a.length-22;
    while(p>=Math.max(0,a.length-65557)&&u32(p)!==0x06054b50)p--;
    if(p<0||p<a.length-65557||u32(p)!==0x06054b50)fail('无法识别工作簿。旧版 .xls 或加密文件请另存为普通 .xlsx。');
    const n=u16(p+10),files=new Map(); let off=u32(p+16),size=0;
    if(n>3000||u16(p+4)||u16(p+6))fail('工作簿过大或已分卷，请拆分。');
    for(let i=0;i<n;i++){
      if(u32(off)!==0x02014b50)fail('文件目录不完整');
      const len=u16(off+28), name=dec.decode(a.subarray(off+46,off+46+len));
      const meta={method:u16(off+10),crc:u32(off+16),packed:u32(off+20),raw:u32(off+24),loc:u32(off+42)};
      size+=meta.raw;
      if(size>90*mib||meta.raw>24*mib||u16(off+8)&1||files.has(name))fail('文件超限、加密或有同名条目。请拆分后重试。');
      files.set(name,meta);off+=46+len+u16(off+30)+u16(off+32);
    }
    if([...files.keys()].some(n=>/vbaProject\.bin$/i.test(n)))fail('不读取含宏的文件');
    return async name=>{
      const m=files.get(name);if(!m)return null;
      if(u32(m.loc)!==0x04034b50)fail('文件头损坏');
      const start=m.loc+30+u16(m.loc+26)+u16(m.loc+28);
      let chunk=a.subarray(start,start+m.packed);
      if(m.method===8){
        const recv=new Uint8Array(m.raw);let used=0;
        const rd=new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        for(;;){const part=await rd.read();if(part.done)break;
          if(used+part.value.length>m.raw){await rd.cancel();fail('文件大小校验失败')}
          recv.set(part.value,used);used+=part.value.length}
        if(used!==m.raw)fail('文件截断');chunk=recv;
      }else if(m.method!==0)fail('不支持此压缩格式');
      if(chunk.length!==m.raw||crc(chunk)!==m.crc)fail('工作簿完整性校验失败');
      const raw=dec.decode(chunk);
      if(/<!DOCTYPE|<!ENTITY/i.test(raw))fail('XML 含外部声明');
      const doc=new DOMParser().parseFromString(raw,'application/xml');
      if(one(doc,'parsererror'))fail('XML 结构错误');
      return doc;
    }
  }
  function csv(s,sep){
    const rows=[];let field='',arr=[],quote=false,line=1,start=1;
    s=s.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');
    for(let i=0;i<=s.length;i++){
      let c=s[i]??'\n';
      if(c==='"'&&quote&&s[i+1]==='"'){field+='"';i++;continue}
      if(c==='"'&&(quote||field==='')){quote=!quote;continue}
      if(c==='\n')line++;
      if(!quote&&(c===sep||c==='\n')){
        arr.push(field);field='';
        if(arr.length>256)fail('表格列数过多');
        if(c==='\n'){
          if(arr.some(v=>v.trim()))rows.push({line:start,cells:arr,flags:[],notes:[],links:{}});
          arr=[];start=line;if(rows.length>20000)fail('每张表限 2 万行');
        }
      }else field+=c;
    }
    if(quote)fail('文本引号不成对');
    return [{name:'清单',rows,epoch:false}];
  }
  async function xlsx(buf){
    const xml=zip(buf);
    async function rels(path){
      const f=await xml(path.replace(/([^/]+)$/, '_rels/$1.rels')),m=new Map();
      if(f)for(const r of tags(f,'Relationship')){
        const dest=attr(r,'Target'),external=attr(r,'TargetMode')==='External';
        m.set(attr(r,'Id'),{target:external?dest:rel(path,dest),external,type:attr(r,'Type').split('/').pop()});
      }return m;
    }
    const wb=await xml('xl/workbook.xml');if(!wb)fail('找不到 Excel 工作簿。请另存为 .xlsx。');
    const sheets=tags(wb,'sheet'),rr=await rels('xl/workbook.xml'),out=[];
    const ss=await xml('xl/sharedStrings.xml'),strings=ss?tags(ss,'si').map(chars):[];
    const epoch=/^(true|1)$/i.test(attr(one(wb,'workbookPr'),'date1904'));
    let count=0;
    for(const sh of sheets){
      if(['hidden','veryHidden'].includes(attr(sh,'state')))continue;
      const item=rr.get(attr(sh,'r:id'));if(!item||item.external||item.type!=='worksheet')continue;
      const path=item.target,doc=await xml(path);if(!doc)fail('找不到工作表');
      const rs=await rels(path),links=new Map(),comments=new Map(),merges=[],rows=[],map=new Map();
      const threaded=[...rs.values()].some(x=>/threadedcomment/i.test(x.type));
      for(const r of rs.values())if(!r.external&&r.type==='comments'){
        const cm=await xml(r.target);if(cm)for(const c of tags(cm,'comment'))comments.set(attr(c,'ref'),chars(c).trim());
      }
      for(const x of tags(doc,'hyperlink')){
        const link=rs.get(attr(x,'r:id'));if(link?.external)links.set(attr(x,'ref'),link.target);
      }
      for(const row of tags(doc,'row')){
        const line=Number(attr(row,'r'))||rows.length+1,cells=[],flags=[],notes=[],targets={};
        if(attr(row,'hidden')==='1'||attr(row,'hidden')==='true')flags.push('隐藏行');
        if(threaded)flags.push('本表含线程批注，请用 Excel 逐条复核');
        for(const c of tags(row,'c')){
          if(++count>280000)fail('单元格过多，请按业务拆分');
          const ref=attr(c,'r'),col=ref?indexCol(ref):cells.length;
          const val=one(c,'v')?.textContent||'',kind=attr(c,'t');
          let x=kind==='s'?strings[Number(val)]??'':kind==='inlineStr'?chars(c):kind==='b'?(val==='1'?'是':'否'):(!kind||kind==='n')&&val!==''?Number(val):val;
          if(one(c,'f')){flags.push(ref+' 为公式，请先转成值');x=''}
          if(kind==='e')flags.push(ref+' 是错误值');
          if(col>255){if(x!=='')fail('数据列超过 256 列，请精简工作表');continue}
          cells[col]=x;
          if(comments.get(ref))notes.push(ref+' '+comments.get(ref));
          if(links.has(ref))targets[col]=links.get(ref);
        }
        if(cells.some(c=>String(c??'').trim())||notes.length||Object.keys(targets).length||flags.some(s=>s.includes('公式'))){
          const obj={line,cells,notes,flags,links:targets};rows.push(obj);map.set(line,obj);
        }
        if(rows.length>20000)fail('单表超过 2 万行，请拆分');
      }
      let mergeRows=0;
      for(const m of tags(doc,'mergeCell')){
        const a=/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(attr(m,'ref'));
        if(!a||a[1]!==a[3])continue;
        const col=indexCol(a[1]),from=+a[2],to=+a[4],value=map.get(from)?.cells[col];
        if(!value||to<=from||col>255)continue;
        if((mergeRows+=to-from)>100000)fail('合并范围太大');
        for(let n=from+1;n<=to;n++){
          const row=map.get(n);if(!row)continue;
          (row.inherited??={})[col]=String(value).split(/[\r\n]/)[0].trim();
        }
      }
      out.push({name:attr(sh,'name'),rows,epoch});
    }
    if(!out.length)fail('没有能读取的可见工作表');return out;
  }
  async function load(file){
    if(file.size>24*mib)fail('文件上限 24 MB，请按批次拆分');
    if(/\.xlsx$/i.test(file.name))return xlsx(await file.arrayBuffer());
    if(!/\.(tsv|csv)$/i.test(file.name))fail('请另存为 .xlsx 或 UTF-8 CSV / TSV。');
    const str=dec.decode(await file.arrayBuffer());
    return csv(str,/\.tsv$/i.test(file.name)||str.split('\n')[0].includes('\t')?'\t':',');
  }
  return {load,csv,xlsx};
})();
module.exports = SheetReader;
