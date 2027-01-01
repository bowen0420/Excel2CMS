'use strict';
// Fixed list: a build never bundles working files or scans a user's folders.
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(base,p),'utf8');
const inline = obj => JSON.stringify(obj).replace(/</g, '\\u003c');
const ids = ['SheetReader','Boundary','Batch','Mapping','Flow','Adapter','index'];
const bundle = ids.map(name=>{
  const js=read('src/'+name+'.cjs');
  return 'modules["./'+name+'.cjs"]=(function(module,require){\n'+js+'\nreturn module.exports;\n})({},load);';
}).join('\n');
const inspector = 'modules["../extension/inspect.js"]=(function(module){\n'+
  read('extension/inspect.js')+'\nreturn module.exports;\n})({});';
const fixtures = {
  webpage:read('examples/workshop.html'),
  csv:read('examples/library.csv'), sample:fs.readFileSync(path.join(base,'examples/library.xlsx')).toString('base64'),
  form:JSON.parse(read('examples/form.json')), events:JSON.parse(read('examples/event-form.json')),
  text:read('examples/article.txt'), attachment:read('examples/attachments/报名表.csv')
};
const script = [
  "(()=>{'use strict';const modules=Object.create(null);function load(n){if(!Object.hasOwn(modules,n))throw Error('Unknown module '+n);return modules[n]}",
  inspector,bundle,"const api=load('./index.cjs');", 'const fixtures='+inline(fixtures)+';',
  read('web/icons.js'), read('web/mock.js'), read('web/app.js'), '})();'
].join('\n');
if (/<\/script/i.test(script)) throw Error('Unexpected script terminator');
const page=read('web/index.html').replace('/*STYLE*/',()=>read('web/style.css')).replace('/*BUNDLE*/',()=>script);
const dist=path.join(base,'dist');
fs.mkdirSync(dist,{recursive:true});
fs.writeFileSync(path.join(dist,'index.html'),page);
console.log('dist/index.html · '+Buffer.byteLength(page)+' bytes');
