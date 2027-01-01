# 网页正文提取

[首页](../README.md) · [采集扩展](demo.md) · [开发者指南](developers.md)

## 三种入口

| 已有材料 | 用法 |
| --- | --- |
| 浏览器中打开的单篇公开文章 | 点击扩展的“读取当前文章”，核对后导出来源 JSON |
| 已保存的 UTF-8 静态网页 | 工作台选一条文章任务，点“补充原文”或“更换原文”，选择 HTML 或 HTM 文件 |
| 离线采集目录 | 跑一次命令行，按 sources.csv 中的来源编号放入单篇文件，然后另选新目录重新预检 |

预览页的数字表示分段数量。网页和扩展 JSON 在“采用提取结果”后才替换当前行。其他行即使指向同一链接，也不改变其复核结论。请逐段核实标题、落款、附文、表格与图片，手工处理分页。文末附件仅保留文字或占位，需核对实际文件。

## 命令行示例

从仓库根目录运行，需要 Node.js 和 Python 3。文件夹名可自定。

```sh
mkdir workshop-pages
cp examples/workshop.html workshop-pages/S0005.html
node bin/excel2cms.cjs examples/library.csv --pages workshop-pages --out workshop-check
```

打开输出目录的 review.html 核对第 8 行。一个来源只放一份 .html、.htm、.json 或 .txt。TXT 首行须为来源网址。JSON 使用 excel2cms-source-1。只补齐缺原文的文章任务，跳过已有内容、列表页和关联任务。若文件重复、地址不一致或没有可靠正文，请查阅该行提示。

## 识别范围

- 识别 articleBody、article、main、常用编辑器容器或连续段落。评分考虑非链接文本长度、段落数和链接占比。多个独立文章候选接近时停止，避免从列表默认取第一条。
- 附件下载链接单独分段，保留周围文字。媒体保留位置提示，表格转成文字，复杂结构应对照原件。导航、侧栏和推荐区域可能被排除或标记供复核。
- 导入 HTML 需含绝对 HTTPS canonical 或 og:url，所有声明须和清单地址一致。只核对地址，不证明文件真伪。只解析有权使用且已检查的材料。无来源标记时使用扩展或粘贴纯文字。
- 单篇上限 2 MB，至多 3,500 段、35 万字。浏览器通过未挂载的模板读取，命令行使用 Python 标准库。静态文件没有脚本渲染与外部样式，动态加载、CSS 隐藏内容和不规范 HTML 的结果可能不同。
- 扩展、工作台和 CLI 复用 [同一个提取器](../extension/inspect.js)。SDK 可调用 `extractArticle(fragment, url)` 生成来源对象，再用 `setArticle(job, source)` 应用。提取错误会抛出异常。禁止把来源 HTML 直接挂载到网站。

[示例 HTML](../examples/workshop.html) · [自动测试](../test/extract.cjs)
