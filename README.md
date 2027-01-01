# Excel2CMS

**[打开在线演示](https://bowen0420.github.io/Excel2CMS/) · [下载离线应用](https://github.com/bowen0420/Excel2CMS/releases/download/v1.2.0/Excel2CMS.html) · [下载 Chrome 扩展](https://github.com/bowen0420/Excel2CMS/releases/download/v1.2.0/Excel2CMS-Chrome-1.2.0.zip) · [获取完整源码](https://github.com/bowen0420/Excel2CMS/releases/download/v1.2.0/Excel2CMS-1.2.0.zip) · [版本说明](https://github.com/bowen0420/Excel2CMS/releases/tag/v1.2.0)**

[English](README.en.md) · [演示与迁移](docs/demo.md) · [开发者指南](docs/developers.md) · [贡献](CONTRIBUTING.md) · [发行指南](docs/release.md) · [安全与隐私](SECURITY.md)

**把 Excel 里的文章、链接和附件整理成可逐条复核的 CMS 稿件。** 编辑能看见每行使用哪个来源、哪些段落还需要判断、附件最终落在哪里。开发者可以复用同一套解析、映射和草稿回执检查。

## 从表格核对到 CMS 草稿

1. 在演示清单第 2 行把附录计入正文，确认复核后点 **草稿核对单**。检查字段、分区及文末附件，再下载单条 JSON。
2. 解压 Chrome 扩展压缩包，在扩展管理页选择“加载已解压的扩展程序”。打开经授权的空白新增页，进入 **CMS 表单**，填写模块名后读取结构。核对单只在弹窗中比对，不会发送给页面。
3. 把扩展导出的表单 JSON 载入工作台。以后可点 **字段映射 → 比对新表单**，查看路径、字段、选项和按钮变化，保留原映射。

示例配置使用虚构站点，无法直接匹配真实页面。先用自己的配置做好映射，再生成对应核对单。开发者可用 `npm run adapter` 体验单条草稿的预填、回读和重复拦截。详见 [Chrome 与通用 CMS 适配指南](docs/adapter.md)。

## 从网页提取正文

试用时选第 8 行《古籍修复体验课报名通知》，点击 **试读示例网页**。在预览中核对正文、附录、文末的入馆指引和排除的相关阅读，点击 **采用提取结果** 后再判定附录。也可以导入 [示例网页](examples/workshop.html)。

自己的文章可通过 **补充原文** 导入保存的 HTML 或扩展导出的来源 JSON。只接受和清单同址的单篇素材。网页需有绝对 HTTPS 的 canonical 或 og:url 标记。没有来源标记或依赖动态渲染时，可用扩展读取已打开的网页。应用不会自行访问清单链接。[识别规则和命令行用法](docs/extraction.md)

## 先试一篇

下载源码包并解压，用新版桌面 Chrome 打开 [dist/index.html](dist/index.html)。也可以直接打开单文件发行版。页面内置虚构的星屿图书馆清单，支持断网操作。无需注册、安装依赖、启动服务、配置模型或打开真实后台。

1. 选择第 2 行《春日阅读节活动安排》，将落款后的第 7 段“附录”**计入正文**。
2. 切到 **稿件预览**，检查附录保留、标题只出现一次、“相关阅读”已排除。点击 **确认复核** 并确认提示。
3. 点击 **模拟存草稿** 查看字段和模拟编号。关闭后再点一次，相同内容会跳过。模拟器只写入本页内存。
4. 进入 **来源查重**，勾选“仅看重复”。同一篇通知被第 3、4、9 行引用，三项用途都保留。
5. 选择 **导出结果 → 全部复核进度** 保存 JSON。导入这份文件可以接着复核。

进入 **导入清单 → 试读示例 Excel**，可以实际解压并选择工作表。演示初始页有两条预设的复核记录。重新导入工作簿后，所有记录从未复核开始。

## 解决哪些采编问题

| 场景 | 工作台怎么处理 |
| --- | --- |
| 文章和普通表单混在一张表 | 自动逐行识别，也能指定表头、标题列和缺省模块 |
| 一行多个链接或多行同一链接 | 按来源归组，保留每行编号、用途和链接序位 |
| 落款之后有附文 | 把需判断的段落单独列出，允许改判，修改内容会撤销复核 |
| 本地附件缺失、重名或空文件 | 按相对路径、文件名和大小提示问题，预览与文本导出将附件名称放在文末 |
| 多个相似的字段 | 对照表单结构，保留未决冲突，支持手工选列和导出配置 |
| 草稿回执异常或连接中断 | 开发者接口记录执行阶段，结果不明时暂停，避免直接重试 |

“已复核”表示用户确认了内容。它与字段映射、站点授权和真实发布状态相互独立。工作台没有发布按钮，示例适配器只在内存中工作。

## 使用自己的表格

推荐从 [示例工作簿](examples/library.xlsx) 或 [UTF-8 CSV](examples/library.csv) 复制表头。示例网址使用保留的演示域名，无需访问。

| 列名 | 写法 |
| --- | --- |
| 标题 | 文章标题或记录名称。可自选其他名称列 |
| 录入场景、操作类型 | 例如“文章、新增文章”或“表单、新增”。关联行指定事项编号 |
| 目标模块 | 与目标表单的模块名一致 |
| 原文链接、正文 | 可直接写多段正文。只有链接时需手工补文或导入采集文件 |
| 附件 | 相对所选目录的路径，多个文件用中文分号分隔。保留文件扩展名 |
| 事项编号、已有记录编号、备注 | 编号按文本保存以保留前导零。暂缓类备注会拦截复核 |

表格支持普通 XLSX、UTF-8 CSV 和 TSV，也可读取分行网址指令 TXT。单份表格上限 24 MB，每表最多 2 万行、256 列。请事先将公式转为值。旧版 XLS、带宏或加密的文件需另存为普通 XLSX。**页面不会自动保存**，关闭前请导出进度和字段映射。附件匹配结果仅为快照，交接后要重新核对实际文件。

## 命令行批量预检

使用 Node.js 16.20 或更高版本，推荐使用受维护的 LTS。命令行读取 XLSX、比对快照及运行全部测试还需要 Python 3.9+。只用标准库，无需 npm install 或 pip install。

```sh
node bin/excel2cms.cjs examples/library.xlsx --list
node bin/excel2cms.cjs examples/library.xlsx --sheet 采编清单 --files examples/attachments --pages examples/pages --form examples/form.json --out out-demo
```

打开生成的 `out-demo/review.html`，可见 12 条任务、7 个来源，匹配附件并补入本地原文后有 2 条需处理、10 条待复核。终端输出中的 `review.hold` 表示需处理的任务数。`withHints` 统计带预检提示的行，其中包含重复引用等供人工确认的情况。命令行要求一个**尚不存在**的输出目录。

| 文件 | 所含内容 |
| --- | --- |
| `batch.json` 与 `review.html` | 全部进度与可交互的离线工作副本，可能含原始数据 |
| `reviewed.json` | 只导出已复核记录。第一次预检没有已确认项，记录数组为空 |
| `tasks.csv`、`sources.csv`、`review-status.csv` | 任务明细、来源引用、状态和阻塞原因 |
| `review.txt` | 逐段判定和起止位置 |
| `form.json`、`mapping.json`、`mapping.csv` | 传入表单时生成的规范化结构与映射 |
| `coverage.csv`、`execution-check.csv`、`mapping-summary.txt` | 传入表单时生成的逐行检查与概览 |

用 `node bin/excel2cms.cjs --help` 查看所有参数。`--limit` 限制原表行数，同一行拆出的多项一起保留。CSV 的行号从实际文本行计，含换行的单元格会跨行。网页导出的进度可用下面的命令继续处理。

```sh
node bin/excel2cms.cjs out-demo/batch.json --form examples/form.json --mapping out-demo/mapping.json --out out-resume
```

## 扩展与开发

| 入口 | 用途 |
| --- | --- |
| [src/index.cjs](src/index.cjs) | CommonJS 公共 API，校验规则、复核、导出与草稿计划 |
| [examples/extend.cjs](examples/extend.cjs) | 增加标题检查并导出自己的卡片 JSON |
| [examples/draft.cjs](examples/draft.cjs) | 模拟新增、回读、回执和重复请求 |
| [extension](extension) | 可选的 Chromium 只读扩展，手动提取获准使用的文章或表单标签 |
| [bin/article.py](bin/article.py) | 排版本地的纯文本快照，比较原文、预览和正式页快照 |
| [web](web) 与 [tools/build.cjs](tools/build.cjs) | 修改界面后重新打包单文件应用 |

```sh
npm test
npm run example
npm run draft
npm run build
npm start
```

最后一条仅用于开发预览，默认绑定 `127.0.0.1:4173`，只提供打包页。直接打开文件也可使用。发布静态演示只需部署干净构建的 `dist/index.html`。**不要发布由真实清单生成的复核页、配置或输出目录。**

## 从 Excel 采编助手 V3.1.3 迁移

Excel2CMS 1.2.0 是独立发行的开源分支，沿用了表格解析、文章边界、任务、字段映射和草稿检查逻辑。已移除客户站点配置与生产写入流程。原有私有部署可继续保留。旧进度和映射的兼容范围见 [迁移说明](docs/demo.md)。

按 [MIT 许可](LICENSE) 分发。演示数据均为虚构。使用者需自行确认所处理文章、图片和附件的使用权限。
