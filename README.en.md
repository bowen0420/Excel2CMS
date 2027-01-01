# Excel2CMS

**[Try the live demo](https://bowen0420.github.io/Excel2CMS/) · [Download the offline app](https://github.com/bowen0420/Excel2CMS/releases/download/v1.2.0/Excel2CMS.html) · [Chrome extension](https://github.com/bowen0420/Excel2CMS/releases/download/v1.2.0/Excel2CMS-Chrome-1.2.0.zip) · [Get the source bundle](https://github.com/bowen0420/Excel2CMS/releases/download/v1.2.0/Excel2CMS-1.2.0.zip) · [Release notes](https://github.com/bowen0420/Excel2CMS/releases/tag/v1.2.0)**

[中文说明](README.md) · [Developer guide](docs/developers.md) · [Security](SECURITY.md) · [MIT](LICENSE)

Excel2CMS turns mixed spreadsheet rows into reviewable article and form records. It preserves separate editorial uses of a shared URL, identifies ambiguous article boundaries, checks local file names and previews attachments at the end of the manuscript.

## Review before integrating with a CMS

Unzip the Chrome package and load the directory containing manifest.json as an unpacked extension. Use **CMS 表单** on an authorized, blank creation page to inspect labels, sections and constraints. The extension does not fill or submit forms. Import the exported schema into the workbench. **比对新表单** compares a newer snapshot without replacing the existing mapping.

After reviewing a single task, **草稿核对单** exports a private JSON packet. The extension compares field identities locally. To implement a trusted driver, run `npm run adapter` and follow [the working example](examples/adapter.cjs). The adapter defaults to a single prefill. Draft saving requires an explicit mode, a ledger and a saveDraft callback. The demo uses only in-memory data.

## Extract a web article

Select row 8 and click **试读示例网页** to inspect the detected sections, attachment and excluded recommendations before applying. Use **补充原文** to preview a saved UTF-8 HTML file (absolute HTTPS canonical or og:url required) or an extension source JSON. The source URL must match the current task. The CLI accepts a single S0005.html, S0005.json or S0005.txt per source under `--pages`. Extraction runs locally. Check dynamic content and additional pages by hand. [Example page](examples/workshop.html)

## Try the offline demo

Open [dist/index.html](dist/index.html) from the extracted archive in a modern desktop Chrome browser. The interface and most field aliases are in Chinese. All fixtures are fictional. The workbench operates offline with no model key, account or back end.

1. Select row 2, include the appendix using **计入正文**, and inspect **稿件预览**.
2. Approve with **确认复核**, acknowledge the warning and try **模拟存草稿** twice. The in-memory draft adapter returns one receipt and skips the repeat.
3. Under **来源查重**, filter to duplicate URLs. Rows 3, 4 and 9 still have distinct purposes.
4. Save **导出结果 → 全部复核进度** before closing the page. Reload the saved JSON to resume. Mappings are exported separately.

## Run the CLI

Use Node.js 16.20+ and Python 3.9+ for the complete suite. No package installation is required.

```sh
node bin/excel2cms.cjs examples/library.xlsx --list
node bin/excel2cms.cjs examples/library.xlsx --sheet 采编清单 --files examples/attachments --pages examples/pages --form examples/form.json --out out-demo
npm test
```

Use a new output directory each time. The resulting `review.html` is an interactive local review copy containing the input data. Keep it private. Deploy only the clean `dist/index.html` for a public demo. The app never fetches source URLs. A separate, optional Chromium extension exports text blocks or a structural description of an authorized page on demand.

## Extend

Import `require('.')` from the project root. [Custom rules and exporters](examples/extend.cjs) receive a job copy or a reviewed dataset. [The draft adapter](examples/draft.cjs) demonstrates a server-free round trip. A production integration needs its own authorization, material verification, concurrency controls and persistent ledger. No production connector or public publishing action is bundled.

Run `npm run build` after editing the source. `npm start` optionally serves only the compiled page on loopback. See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and [SECURITY.md](SECURITY.md) for privacy boundaries.
