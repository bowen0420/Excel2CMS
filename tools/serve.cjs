'use strict';
const fs = require('node:fs');
const path = require('node:path');
const port = Number(process.env.PORT || 4173);
const page=path.join(__dirname,'../dist/index.html');
const server=require('node:http').createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)||!['/','/index.html'].includes(req.url.split('?')[0])) {
    res.writeHead(404);return res.end();
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
  res.end(fs.readFileSync(page));
});
server.on('error',err=>{
  console.error('Unable to start local server ('+err.code+'). Open dist/index.html directly or set PORT.');
  process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>console.log('Excel2CMS · http://127.0.0.1:'+server.address().port));
