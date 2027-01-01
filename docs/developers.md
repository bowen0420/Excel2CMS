# 开发者指南

[返回首页](../README.md) · [贡献指南](../CONTRIBUTING.md)

## 数据从哪里来

浏览器和命令行使用 `src/index.cjs` 的同一组 CommonJS 模块。浏览器的 XLSX 路径使用 DOMParser 和 DecompressionStream。命令行用 `bin/xlsx_reader.py` 解压并转成同一工作表结构。两端都将 XML、CSV、链接、备注和表单配置视为数据。`tools/build.cjs` 只打包明确列出的模块和虚构样例。

| 模块 | 工作 |
| --- | --- |
| `SheetReader.cjs` | 解析 XLSX、CSV、TSV，保留行号、链接及警告 |
| `Boundary.cjs` | 网址清理、指令拆分、正文段落分类和理由 |
| `Batch.cjs` | 表头识别、一行多任务、重复引用、附件索引、CSV 和进度验证 |
| `Mapping.cjs` | 表单规范化、别名、冲突、必填项、受保护字段与差异检查 |
| `Flow.cjs` | 草稿计划、阶段记录、回执验证及重复拦截 |
| `index.cjs` | 统一的状态检查、复核、导出、自定义规则和草稿入口 |

### 从一个字符串开始

以下代码从仓库根目录运行。SDK 操作的是当前批次中的任务对象，修改原文或段落角色会清除该条复核结果。

```js
const cms = require('.')
const b = cms.fromText('标题,录入场景,操作类型,目标模块,正文\n书展,文章,新增文章,公告,"书展\n各位读者：\n周六开放。\n相关阅读"')
const j = b.jobs[0]
console.log(cms.stats(b), cms.blockers(j))
console.log(j.review.blocks.map(p => [p.no, p.role, p.why]))
// This short example models an explicit review of the fictional article.
cms.check(j)
console.log(cms.reviewed(b).records[0])
```

| 调用 | 约定 |
| --- | --- |
| `fromText(text, options)` | 自动识别 CSV 或 TSV，`delimiter: 'txt'` 解析分行网址指令。可传 `mode`、`identity`、`header`、`module` |
| `fromSheet(sheet, options, files)` | 传入 `{name, rows, epoch}`。每行带数字 `line`、数组 `cells`，可选 `flags`、`notes`、按零起列号索引的 `links` |
| `references(batch)` | 按清理后的完整 URL 返回来源及其所有任务引用 |
| `setArticle(job, input)` | 输入逐段纯文本或匹配任务 URL 的 `excel2cms-source-1` 对象 |
| `setRole(job, no, role)` | 段号从 1 开始。可选 `title / meta / body / file / media / drop / review` |
| `matchFiles(batch, [{path,size}])` | 用新目录重新匹配，文件路径相对于目录根。清除涉及附件的已复核状态 |
| `status(job)`、`check(job, true)` | `hold` 表示有阻塞项，`ready` 可复核，`done` 已复核。传 false 撤销 |
| `manuscript(job)`、`reviewed(batch)` | 前者可预览候选文字，后者只导出已复核内容，保留附件名称。表单和关联行仍需按 kind 与 action 分流 |
| `restore(data)` | 校验解析后的完整进度 JSON。恢复的数据仍需确认来源，不能作为外部授权 |
| `prepareDraft(job, binding)` | 在已复核状态上再执行字段及内容检查，返回计划或抛出问题，不会连接 CMS |

## 新增校验规则与导出格式

```js
const {createPipeline} = require('.')
const pipeline = createPipeline({
  rules: [
    job => !job.module ? '请指定目标模块' : null,
    job => job.title.length > 40 ? '标题过长' : []
  ],
  exporters: {
    cards: ({records}) => records.map(r => ({name: r.title, paragraphs: r.body}))
  }
})
// pipeline.apply(batch)
// const cards = pipeline.export(batch, 'cards')
```

规则同步运行，返回字符串、字符串数组或空值。每条任务使用一个副本，规则应保持纯函数。每次 apply 重算全部自定义问题，结果变化会撤销对应复核。业务字段变化后及交付前请重跑规则。export 在批次副本中重算，只把仍为 done 的记录交给导出器。规则代码与当前进程权限相同，只加载自己审核过的模块。数据文件无法指定脚本路径。

运行 `node examples/extend.cjs` 可看完整示例。要在自建界面接入，在生成任务后调用 apply，在用户确认后调用 export。内置网页不动态加载任意脚本。

## 映射表单

参考 [文章表单](../examples/form.json) 和 [活动表单](../examples/event-form.json)。字段顺序决定 F001、F002 等编号，`manual` 的键为这些编号，值为来源列名，空字符串表示暂不映射。

```js
const fs = require('node:fs')
const {fromText, Mapping} = require('.')
const b = fromText(fs.readFileSync('examples/events.csv','utf8'))
const schema = require('./examples/event-form.json')
const m = Mapping.bind(schema, b, null, {F002:'联系电话'})
console.log(m.rules, m.unmatched)
console.log(Mapping.coverage(b, m))
```

`Mapping.bind(newSchema,batch,oldConfig)` 会检查站点、模块、页面、控件、选项和来源列。`Mapping.assess` 返回按行提示。`Flow.evaluate` 仅做低层预检，可用于报告。接入草稿请使用 `prepareDraft`，并独立检查来源数据、用户授权和实际目标。`reviewed.json` 不是执行计划。

## 草稿适配器

v1.2.0 增加 `draftPacket(job,binding)` 和 `createCMSAdapter({schema,driver,ledger})`。新集成推荐先看 [通用驱动约定](adapter.md)，用 `npm run adapter` 运行模拟回读。以下为底层接口。

先运行 `node examples/draft.cjs`。在一次模拟中初次返回 saved，再次返回 skip，写入计数为 1。网页对应的实现是 `web/mock.js`。开发者自带的适配器才决定如何读写数据，公开包没有生产连接器。

`Flow.run([plan], io, 'draft')` 串行处理计划。`'prefill'` 只接受一条无图片和附件的记录，执行填入与回读，不调用保存。调用前确认目标没有自动保存。接入时需要实现下列方法。

| io 方法 | 责任 |
| --- | --- |
| `read(key)` 和 `write(key, entry)` | 读取与持久保存阶段记录。按站点、模块、规范化标题确定键，内容签名变化时暂停。进程间互斥由适配器提供 |
| `before(plan)` 和 `next(plan)` | 核验事先授权的空白新增页，处理下一条前切换到新表单。异常抛错 |
| `image(plan, image)` 和 `attach(plan)` | 有素材时才调用。检查实际字节、路径、大小、媒体类型和权限，核实上传。图片需返回站内唯一 URL |
| `fill(plan, hosted)` 和 `verify(plan, hosted)` | 逐项填入，再从目标回读核对。任何差异抛错 |
| `save(plan, hosted)` | 仅保存草稿。返回 `{site,title,status:'草稿',number}`，编号需为 1 至 64 位字母、数字、下划线或连字符 |
| `stop()` 和 `notice(plan,stage,detail)` | 可选。同步请求暂停和通知，不在日志中记录原文或凭据 |

`saved` 表示本次已核实，`skip` 表示已有相同回执。`uncertain` 表示执行中断或回执不完整，后续同键会返回 `hold`。`halt` 表示准备阶段失败。任何结果不明都要人工查询目标，核实实际记录后再决定是否可继续。内存示例不提供跨刷新保护。若接入真实服务，使用持久日志、幂等写入及素材指纹，避免并发重复。名称匹配、内容复核和客户端哈希都不能代替服务端授权。

## 本地文本与数据格式

- `excel-cms-1` 是工作进度，含原始字段、段落、状态和备注。不要当作公开演示数据。
- `excel2cms-source-1` 是可导入单篇的原文段落。见 [source.json](../examples/source.json)。`--pages` 可读取同编号的 TXT、静态网页或来源 JSON，见 [网页正文提取](extraction.md)。
- `excel2cms-review-1` 交付已复核记录，正文为段落数组，附件单独放在末尾。媒体是文本占位，表格需对照原件。
- `cms-form-3` 为表单结构。`cms-map-3` 为复用配置，含表单快照、列名和人工选择。导出它们前检查是否涉及内部站点。
- `bin/article.py` 的校对快照是另一种格式。详见 [演示与迁移](demo.md)。
