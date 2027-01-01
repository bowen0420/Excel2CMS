'use strict';
// Run: node examples/extend.cjs
const fs = require('node:fs');
const {createPipeline,fromText,check,status} = require('../src/index.cjs');
const pipeline = createPipeline({
  rules: [job => job.title.length > 12 ? '卡片标题最多 12 字' : null],
  exporters: {
    cards: data => data.records.map(row => ({name: row.title, paragraphs: row.body, files: row.attachments}))
  }
});
const batch = fromText(fs.readFileSync(__dirname+'/library.csv','utf8'));
pipeline.apply(batch);
// Simulate a human decision on one fictional record only.
if(status(batch.jobs[1])==='ready')check(batch.jobs[1]);
console.log(JSON.stringify(pipeline.export(batch,'cards'),null,2));
