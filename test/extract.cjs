'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {spawnSync}=require('node:child_process');
const api=require('..');
const url=require('../examples/source.json').url;
const base='<link rel="canonical" href="'+url+'">';
function tree(input) {
  const p=spawnSync(process.platform==='win32'?'python':'python3',['-I','-B','bin/html_tree.py'],{input,encoding:'utf8'});
  if(p.status!==0)throw Error('HTML rejected');
  return JSON.parse(p.stdout);
}
const read=body=>api.extractArticle(tree(base+body),url);
const sample=fs.readFileSync('examples/workshop.html','utf8');
const doc=api.extractArticle(tree(sample),url);
assert.equal(doc.extraction.method,'正文标记');
const b=api.fromText(fs.readFileSync('examples/library.csv','utf8')), job=b.jobs[6];
api.setArticle(job,doc);
assert.match(job.review.method,/离线网页/);
assert.equal(job.review.blocks.filter(p=>p.role==='review').length,1);
assert.equal(job.review.blocks.at(-1).role,'drop');
assert.equal(api.status(job),'hold');
assert.match(api.manuscript(job).body.join(' '),/时间.*修复室/);
assert.doesNotMatch(JSON.stringify(api.manuscript(job)),/相关阅读|首页|入馆指引.*入馆指引/);
assert.deepEqual(api.manuscript(job).attachments,['入馆指引.pdf']);
const safe=read('<h1>通知</h1><div><p>各位读者：</p><p>请下载<a href="item.pdf?token=secret">手册</a>再登记。</p>'+
  '<img src="secret" alt="位置图"><script>secret</script><div aria-hidden="true">secret</div>'+
  '<p style="display:none">secret</p><a href="/more" rel="next">下页</a></div>');
assert.equal(safe.extraction.method,'段落密度');
assert.doesNotMatch(JSON.stringify(safe),/secret/);
assert.ok(safe.blocks.some(b=>b.kind==='text'&&b.text==='再登记。'));
assert.ok(safe.blocks.some(b=>b.kind==='file'&&b.text==='手册'));
assert.ok(safe.blocks.some(b=>b.kind==='media'&&b.text.includes('位置图')));
assert.equal(safe.blocks.at(-1).kind,'pagination');
const wrapped=read('<article><h1>通知</h1><div id="js_content"><p>公告</p><p>正文</p></div><p><a href="/a.ofd">文件</a></p></article>');
assert.equal(wrapped.blocks.filter(b=>b.kind==='file').length,1);
assert.equal(wrapped.blocks.filter(b=>b.kind==='h1').length,1);
assert.equal(read('<div class="TRS_Editor"><p>公告</p></div>').blocks[0].text,'公告');
assert.throws(()=>read('<main><article>甲</article><article>乙</article></main>'),/多篇/);
assert.throws(()=>read('<main><a href="/">单篇入口</a></main>'),/足够/);
assert.throws(()=>read('<article>新闻<textarea>非公开</textarea></article>'),/可编辑/);
assert.throws(()=>read('<input type="password"><article>新闻</article>'));
assert.throws(()=>api.extractArticle(tree(sample),url+'/other'),/不匹配/);
assert.throws(()=>read('<meta property="og:url" content="https://example.org/"><main>错配</main>'),/不匹配/);
assert.throws(()=>api.extractArticle(tree('<article>正文</article>'),url),/缺少/);
assert.throws(()=>api.extractArticle(tree(sample),url+'?sid=1'),/公开/);
assert.throws(()=>read('<article>'+'<div>'.repeat(102)+'正文</article>'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'e2c-extract-'));
try {
  function cli(dir){
    const out=path.join(tmp,dir);
    const p=spawnSync(process.execPath,['bin/excel2cms.cjs','examples/library.csv','--pages',tmp,'--out',out],{encoding:'utf8'});
    assert.equal(p.status,0,p.stderr);
    return api.restore(JSON.parse(fs.readFileSync(path.join(out,'batch.json'),'utf8'))).jobs[6];
  }
  fs.writeFileSync(path.join(tmp,'S0005.html'),sample);
  assert.deepEqual(api.manuscript(cli('html')),api.manuscript(job));
  fs.writeFileSync(path.join(tmp,'S0005.json'),JSON.stringify(doc));
  assert.ok(!cli('dup').review);
  fs.unlinkSync(path.join(tmp,'S0005.html'));
  assert.deepEqual(api.manuscript(cli('json')),api.manuscript(job));
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
console.log('通过 · 静态网页、容器评分、独立候选冲突、表格和图像、文末附件、分页、来源校验、CLI 导入');
