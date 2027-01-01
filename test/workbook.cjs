'use strict';
// Exercise the browser XLSX reader on a real compressed workbook without a browser.
// The XML facade targets this controlled fixture only. The product uses native DOMParser.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {inflateRawSync}=require('node:zlib');
const {Blob}=require('node:buffer');
const api=require('..');
const book=path.join(__dirname,'../examples/library.xlsx');
const python=process.platform==='win32'?'python':'python3';
const xmlHelper=String.raw`import json,sys,zipfile
from xml.dom import minidom
def tree(n):
    element=[tree(c) for c in n.childNodes if c.nodeType==c.ELEMENT_NODE]
    text=''.join(c.data for c in n.childNodes if c.nodeType==c.TEXT_NODE)
    return [n.localName,dict(n.attributes.items()),element,text]
with zipfile.ZipFile(sys.argv[1]) as z:
    out={z.read(n).decode('utf8'):tree(minidom.parseString(z.read(n)).documentElement) for n in z.namelist()}
    print(json.dumps(out))`;
function py(args){
  const p=spawnSync(python,['-I','-B',...args],{encoding:'utf8'});
  if(p.error)throw p.error;
  assert.equal(p.status,0,p.stderr);
  return JSON.parse(p.stdout);
}
const docs=py(['-c',xmlHelper,book]);
function node([localName,attrs,children,text],parentNode=null){
  const obj={localName,parentNode,textContent:text,getAttribute:key=>attrs[key]??null,
    getElementsByTagNameNS(namespace,tag){
      return nodes.flatMap(n=>[...(n.localName===tag?[n]:[]),...n.getElementsByTagNameNS(namespace,tag)]);
    }};
  const nodes=children.map(n=>node(n,obj));
  return obj;
}
globalThis.DOMParser=class{
  parseFromString(xml){
    assert.ok(Object.hasOwn(docs,xml));
    return node(['document',{},[docs[xml]],'']);
  }
};
// Older Node releases have no raw DEFLATE stream. Use zlib as a local test double.
try{
  new DecompressionStream('deflate-raw');
  if(!globalThis.Blob)globalThis.Blob=Blob;
}catch{
  globalThis.DecompressionStream=class{constructor(type){assert.equal(type,'deflate-raw');}};
  globalThis.Blob=class{
    constructor([input]){this.input=input;}
    stream(){
      const value=inflateRawSync(this.input);
      let done=false;
      return {pipeThrough:()=>({getReader:()=>({read(){const result={done,value};done=true;return result;}})})};
    }
  };
}
(async()=>{
  const bytes=Uint8Array.from(fs.readFileSync(book));
  const sheets=await api.SheetReader.xlsx(bytes.buffer);
  const reference=py([path.join(__dirname,'../bin/xlsx_reader.py'),book]);
  assert.equal(sheets.length,2);
  for(const [i,sheet] of sheets.entries()){
    assert.deepEqual(api.fromSheet(sheet),api.fromSheet(reference[i]));
  }
  const idx=Buffer.from(bytes).indexOf(Buffer.from('xl/workbook.xml'));
  assert.ok(idx>0);
  bytes[idx+'xl/workbook.xml'.length+4]^=1;
  await assert.rejects(api.SheetReader.xlsx(bytes.buffer));
  console.log('通过 · 同一 XLSX 的两种解析路径结果一致，损坏数据被拒绝（XML 接口替身）');
})().catch(err=>{console.error(err);process.exitCode=1;});
