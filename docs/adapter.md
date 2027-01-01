# Chrome 与通用 CMS 适配指南

[首页](../README.md) · [示例驱动](../examples/adapter.cjs) · [测试](../test/adapter.cjs)

## 编辑如何核对

1. 将发行包内的 Chrome ZIP 解压到独立目录。在 Chrome 扩展管理页开启开发者模式，加载该目录。也可加载源码中的 extension 目录。扩展只使用 activeTab 和 scripting。
2. 在授权的单篇 HTTPS 网页选择“网页正文”。可筛选附件与媒体、链接与分页。导出和复制始终包含全部分段。工作台通过“补充原文”核对来源。
3. 在已确认空白且无记录参数的新增页面选择“CMS 表单”，填写目标模块，点“读取表单结构”。只支持一个可见的顶层表单。检查分区、标签、控件和草稿入口。不会采集输入值、隐藏字段或下拉选项文字。
4. 将 form.json 载入工作台“字段映射”。如果读到下拉、单选、自定义控件、内嵌框架或重复标签，结构可能标为不完整。请核实选项和标签后另备一份完整配置，不要简单删除 partial 标记。对比 [示例](../examples/form.json) 中的 options、required、readOnly 和 page。
5. 复核任务后点击“草稿核对单”。支持已复核且能通过新增预检的单条任务。确认内容并保存 JSON。可在扩展已读取的表单下方选择“与工作台草稿核对单比对”，检查站点、模块、路径、字段序号、标签、分区、控件类型和缺失必填项。只在弹窗本地检查，不读取实际值或更改页面。
6. 页面改版后，工作台使用“比对新表单”检查差异。此操作保留当前映射。核对后需自行决定是否切换。

核对单格式为 `excel2cms-draft-1`。它含实际字段、文章和附件名称，请勿公开。文件仅用于核查，不能作为写入凭证或直接执行。

## 开发者接入

在项目目录运行 `npm run adapter`。示例首次得到 LOCAL-001，重复操作返回 skip，记录总数为 1。完整源码见 [adapter.cjs](../examples/adapter.cjs)。

```js
const { createCMSAdapter, draftPacket } = require('.')
const packet = draftPacket(reviewedJob, binding)
const cms = createCMSAdapter({ schema, driver, ledger })
// 只在已授权、无自动保存的空白新增页执行
const result = await cms.run(reviewedJob, binding, 'prefill')
```

上面是宿主代码片段，需在异步函数中运行。schema 来自宿主审核的固定表单，binding 由 Mapping.bind 返回。驱动只能由可信代码提供。默认 prefill 已经会写入经授权的表单控件并回读，但不会请求保存。若需要存草稿，直接从空白页以 draft 模式运行一次，避免先预填同一页。

| 驱动接口 | 要求 |
| --- | --- |
| driver.snapshot() | 返回 {schema, blank}。每次从当前页面或 API 重新取得真实结构。写入前要求 blank 严格为 true |
| driver.fill(packet) | 按分区、标签和稳定字段 ID 填入。富文本 parts 包含结构化段落。不可发布或触发自动保存 |
| driver.readBack() | 从目标读取并规范化为与 packet.fields 同形、同序的数组。保留类型和只读限制，不把输入副本直接当成真实回读 |
| driver.saveDraft(packet, key) | 仅在显式 draft 模式调用。按 key 幂等保存，返回 {site, title, status: '草稿', number}。禁止用发布或通用提交代替 |
| ledger.read(key)、ledger.write(key, entry) | 草稿模式必需，负责持久保存操作阶段与回执。示例仅用内存 |

适配器每次只接收一条已复核任务。它会比对固定配置、当前结构和字段回读。结构不符或页面非空时停止，结果不明进入 uncertain，下一次同键操作会 hold。已保存且签名相同的任务会 skip。遇到任何异常先查询实际记录，避免重复写入。预填不会创建草稿日志。

通用驱动不上传附件或图片。需处理二进制素材时，使用 [底层 Flow 接口](developers.md) 并实现实际字节检查、授权、站内回执和文末附件校验。示例不包含实际 CMS 凭据、自动发布或远程服务。
