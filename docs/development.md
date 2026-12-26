# 开发与交付

## 本地启动

准备 Node.js 22.16 或更新版本，以及带 macOS 26 或更新 SDK 的 Xcode 或命令行工具。使用 `xcrun --sdk macosx --show-sdk-version` 检查当前 SDK。正式版使用系统自带的 AppKit、WebKit、JavaScriptCore、Core Graphics、Image I/O 和 zlib。

```sh
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
npm run verify
npm start
```

`npm start` 创建独立的 `Resume Studio Dev.app` 和开发资料库。`npm run dist` 针对当前 Node.js 进程的架构编译正式版。发布 Apple 芯片版本时，请确认 `node -p process.arch` 返回 `arm64`。

## 代码结构

- `mac/Desktop.swift`、`Window.swift`、`Menu.swift` 管理应用生命周期、窗口和菜单。`Toolbar.swift` 使用 AppKit 工具栏。`Sidebar.swift` 用 `NSGlassEffectView` 承载导航和 `Outline.swift` 的原生结构列表。macOS 26 以下，或用户开启减少透明度、增强对比度时，侧栏改用实色。
- `mac/bridge.ts` 与 `Actions.swift` 传递编辑指令和文件操作请求。编辑器只载入包内资源，桥接只接受该页面主框架的请求。文件选择与写入由本机代码处理。`Vault.swift` 在串行后台队列上管理资料库。`Schema.swift` 用 JavaScriptCore 执行打包的 `src/schema.ts` 校验逻辑。
- `src/App.tsx` 管理工作区和自动保存。`Home`、`Collections`、`Editor` 和 `Controls` 实现简历库、可复用内容、画布和属性编辑。滚动时按需载入远处的简历缩略图。输入法组合期间推迟整页重排，预览、导出前完成排版。
- `src/Paper.tsx` 与 `src/paper.css` 供编辑、测量、预览和导出共用。`src/pagination.ts` 计算分页。`mac/Print.swift` 在不含桌面桥接的临时 WebKit 视图中排版，生成实际尺寸的 PDF 并保留链接。`mac/SearchablePDF.swift` 与 `app/cmap.ts` 只对新生成的 PDF 校正部分中文字体映射。
- `scripts/mac.mjs` 只将编译后的 Swift 程序、前端资源、校验代码、图标和许可证放进应用。`scripts/package.mjs` 负责图标的可选无损压缩、镜像和校验文件。`app/` 下的旧版 Electron 主进程和 Node 存储实现保留用于对照测试，不随安装包分发。

## 外观与本地数据

`appearance.json` 和 `window.json` 位于本机应用支持目录，与 `Library/` 分离。恢复备份不会改变这台 Mac 的外观和窗口位置。首次启动默认跟随系统。手动选择的深色、浅色会同时反映在 AppKit 及网页界面。白色纸面、缩略图和 PDF 使用独立样式。

同一资料库只允许一个实例写入。`library.json` 保存文档结构，`library.previous.json` 保留上次写入，`assets/` 按 SHA-256 保存去重的图片和 PDF。`backups/` 存放每日备份及恢复前的保护副本。关窗和退出时等待当前修改保存成功。写入失败时保留窗口，允许重试。主文件损坏时优先保留异常文件并读取上一份有效记录。两者都无法读取时可从完整备份恢复。

单份文档和备份使用 `RS1` 文件头、gzip 数据及 SHA-256 校验值。校验用于发现文件损坏，不能证明文件来源。导入旧 JSON 时不访问外部 URL，也不跟随其中的本地路径。

照片输入上限为 12 MiB，导入后最长边至多 1600 像素。单个附件上限为 32 MiB，资料库 JSON 为 60 MiB，完整备份附件总量为 250 MiB。纸面支持基础行内格式，复杂嵌套格式和超长单段自动拆分尚未支持。单页高度上限为 4800 mm。

## 测试与复现

```sh
npm run verify
npm run test:mac
npm run bench:mac
npm run dist
cd release
shasum -a 256 -c Resume-Studio-1.2.0-arm64.dmg.sha256
codesign --verify --deep --strict "Resume Studio.app"
hdiutil verify Resume-Studio-1.2.0-arm64.dmg
```

- GitHub Actions 在 Linux 运行类型检查、单元测试和构建，在 macOS 编译原生开发版并校验签名。工作流不读取正式资料库，也不会自动发布版本。
- 原生界面测试需要已登录的 Mac 图形会话。`tests/mac/Runner.swift` 只编译进测试应用，用独立的临时目录和虚构文档测试原生按钮、主题、拖动、连续编辑、归档、备份格式互读、写入失败、关窗、退出和重开。文件选择和确认框使用测试替身。`STUDIO_SHOTS=1 npm run test:mac` 额外截取测试窗口，保存到被 Git 忽略的 `output/playwright/`。截图需要 macOS 14.4 或更新版本。
- `npm run bench:mac` 使用单页和多页虚构简历。每次先预热，再进行三轮各 120 次输入事件测试。测量包括 React 状态提交和同步布局，不含键盘、合成显示或延后写盘耗时，不能用来估算帧率。
- 需要额外跑旧版桌面回归时，使用普通的 `npm ci` 安装含 Electron 的开发依赖，再运行 `npm run test:desktop`。Playwright 会打开隔离窗口以验证共享编辑器功能。

## 发布检查

1. 核对提交身份、Git 历史、截图和应用内容，确认仅有源码、虚构示例及必要资源。
2. 在目标平台验证镜像、签名和从镜像复制的应用。当前使用 ad hoc 签名。若改用 Developer ID，重新检查所需权限并完成公证与干净设备测试。
3. 让发行标签指向通过测试的提交。发布资产仅选择安装镜像及校验文件，注明实测平台、架构和公证状态。发布后重新下载并核对 SHA-256。
