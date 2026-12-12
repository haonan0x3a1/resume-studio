# 开发与交付

## 代码结构

- `app/main.ts` 管理 macOS 窗口、原生文件选择器、应用菜单和 PDF 导出。`app/preload.ts` 暴露有限的操作接口，渲染进程没有 Node 文件访问权限。
- `app/vault.ts` 负责原子写入、附件校验、历史库恢复和备份。`src/model.ts` 定义应用数据结构和运行时校验。`src/legacy.ts` 只读转换早期 JSON。
- `src/Paper.tsx` 与 `src/paper.css` 共用编辑、测量、预览和打印版面。`src/pagination.ts` 计算分页。`app/pdf.ts` 校正部分中文字体的 Unicode 映射，方便复制和检索。
- `src/App.tsx` 持有工作区和自动保存。`Home`、`Collections`、`Editor` 与 `Controls` 实现简历库、可复用内容、画布和属性编辑。
- `scripts/build.mjs` 使用 esbuild 生成主进程、preload 和前端。`scripts/package.mjs` 在独立临时目录里按文件清单打包，生成图标和只读 DMG，执行签名和校验。

## 界面外观

`app/preferences.ts` 将外观偏好和窗口位置保存在用户数据目录的 `appearance.json` 与 `window.json`。它们与 `Library/` 分离，备份恢复和跨设备导入都不会改变当前 Mac 的外观。首次打开默认跟随系统，偏好缺失或损坏时回退到系统外观。

主进程管理 `nativeTheme`，同时更新菜单单选项和窗口材质。`src/base.css` 使用 `light-dark()` 定义界面色彩。`src/paper.css` 独立控制纸面、缩略图和打印的白底。修改样式后检查深浅界面下同一文档的分页、字体和链接。

## 本地数据

资料库只由一个主窗口写入。`library.json` 保存可读结构化数据，`library.previous.json` 保留上次写入，`assets/` 按 SHA-256 保存去重后的图片和 PDF。`backups/` 存放每日备份及恢复前的保护副本。macOS 上普通关窗会先等待当前修改保存成功，再隐藏原窗口。点击 Dock 图标或再次启动应用会恢复该窗口。主动退出时会同步提交最后一次尚未落盘的修改。JSON 主文件损坏时尝试读取上一个有效文件，无法读取时允许从备份恢复。

单份文档和备份使用 `RS1` 文件头、gzip 数据及 SHA-256 校验值。校验值用于发现文件损坏，不能证明文件来源。导入旧格式时不访问外部 URL，也不跟随 JSON 中的本地路径。

首版限制包括照片输入 12 MiB、单个附件 32 MiB、资料库 JSON 60 MiB、完整备份附件总量 250 MiB。图片导入后最长边至多 1600 像素。纸面文字支持基础行内格式，复杂的嵌套编辑和超长单段自动拆分尚未支持。单页高度上限 4800 mm。

## 测试与复现

```sh
npm ci
npm run verify
npm run test:desktop
npm run dist
cd release
shasum -a 256 -c *.dmg.sha256
codesign --verify --deep --strict "Resume Studio.app"
for image in *.dmg; do hdiutil verify "$image"; done
```

GitHub Actions 在 Linux 上运行类型检查、单元测试和构建，不接触本机资料库，也不会自动发布新版本。

桌面回归需要已登录的 Mac 图形会话，测试会打开多个窗口。Playwright 为每次测试创建独立目录并模拟文件选择器，真实调用打印和本地读写接口。测试只使用虚构资料，不要把真实简历当作公开测试夹具。桌面截图和临时文件位于 `output/playwright/`，默认不进入 Git。

## 版本发布

1. 在干净的工作区运行检查和测试。公开提交前核对提交身份与历史、截图、文件和安装包，确认未包含私人数据或本机路径。
2. 当前构建使用 ad hoc 签名，无需个人开发者描述文件。发布说明中应列出实测平台、架构和未公证状态。
3. 使用 Developer ID 签名时，重新检查所需的最小权限，并完成 Apple 公证和干净设备测试。不要把证书或凭据写入仓库。
4. 软件版本和 Git 历史独立于个人资料库。让发行标签指向通过测试的提交。发布资产仅选安装镜像及校验文件，切勿上传个人备份。发布后核对远端 SHA-256。
