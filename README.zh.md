# WMPFDebugger-Plugins

[English](README.md) | [中文](README.zh.md)

[WMPFDebugger](https://github.com/evi0s/WMPFDebugger) 的官方插件，以及社区插件列表。

插件的工作方式以及如何编写插件：参见 [PLUGIN.zh.md](https://github.com/evi0s/WMPFDebugger/blob/main/PLUGIN.zh.md)

## 官方插件

本仓库的每个文件夹是一个插件，以 `@wmpfdebugger/<文件夹名>` 发布。

| 插件 | |
|---|---|
| [`@wmpfdebugger/init-script`](init-script) | 在每个小程序中执行一段脚本 |

```bash
npm install --prefix ~/.wmpfdebugger/plugins @wmpfdebugger/init-script
```

## 社区插件

由其作者自行维护和发布的插件。如果希望收录你的插件，请提交 PR 在此列表中加一行，`README.md` 和 `README.zh.md` 都需要添加。

**这些插件未经本项目审计，被收录不代表背书。插件拥有与调试器相同的权限：你在这台机器上能做的事情，它都能做。请只安装你信任的插件！**

| 插件 | 作者 | |
|---|---|---|
| [`wmpfdebugger-plugin-miniapp-mcp`](https://github.com/tom613951/wmpfdebugger-plugin-miniapp-mcp) | tom613951 | 将已连接小程序暴露为 stdio MCP Server |

## 开发

```bash
npm install
npm run build

# 在 WMPFDebugger 的源码目录中
npx tsx src/index.ts --plugin ../WMPFDebugger-Plugins/init-script --init-script hello.js
```

欢迎对官方插件提交修复和改进的 PR。新的插件建议保留在你自己的仓库中，并添加到上面的列表。

## 许可证

GPL-2.0-only
