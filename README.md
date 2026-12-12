# WMPFDebugger-Plugins

[English](README.md) | [中文](README.zh.md)

Official plugins of [WMPFDebugger](https://github.com/evi0s/WMPFDebugger), and the list of community plugins.

How plugins work, and how to write one: [PLUGIN.md](https://github.com/evi0s/WMPFDebugger/blob/main/PLUGIN.md)

## Official plugins

Every folder of this repository is one plugin, published as `@wmpfdebugger/<folder>`.

| Plugin | |
|---|---|
| [`@wmpfdebugger/init-script`](init-script) | Evaluate a script in every miniapp |

```bash
npm install --prefix ~/.wmpfdebugger/plugins @wmpfdebugger/init-script
```

## Community plugins

Plugins that are maintained and published by their authors. To add yours, open a pull request that adds a line to this list, in both `README.md` and `README.zh.md`.

**These plugins are not reviewed by this project, being listed is not an endorsement. A plugin has the same privileges as the debugger itself: it can do everything you can do on your machine. Only install plugins you trust!**

| Plugin | Author | |
|---|---|---|
| [`wmpfdebugger-plugin-miniapp-mcp`](https://github.com/tom613951/wmpfdebugger-plugin-miniapp-mcp) | tom613951 | MCP server over stdio for all connected miniapps |

## Development

```bash
npm install
npm run build

# in a checkout of WMPFDebugger
npx tsx src/index.ts --plugin ../WMPFDebugger-Plugins/init-script --init-script hello.js
```

Pull requests with fixes and improvements to the official plugins are welcome. New plugins are better kept in a repository of your own and added to the list above.

## License

GPL-2.0-only
