# @wmpfdebugger/miniapp-mcp

A [WMPFDebugger](https://github.com/evi0s/WMPFDebugger) plugin that exposes the connected WeChat Mini Programs as an MCP server over stdio.

The plugin is loaded inside WMPFDebugger and uses the plugin API directly, so it can see every connected miniapp — including several miniapps at the same time. It does not depend on the legacy `127.0.0.1:62000` CDP proxy.

## Usage

The MCP server is started by WMPFDebugger itself. Point your MCP client at WMPFDebugger, with this plugin loaded:

```bash
# from a WMPFDebugger source checkout
npx tsx src/index.ts --plugin ../WMPFDebugger-Plugins/miniapp-mcp
```

In DSH, configure a stdio MCP server whose command launches WMPFDebugger with `--plugin`. For example:

```text
command: npx
args: ["tsx", "D:\\sm\\WMPFDebugger\\src\\index.ts", "--plugin", "D:\\path\\to\\WMPFDebugger-Plugins\\miniapp-mcp"]
```

The MCP client starts WMPFDebugger, so do not launch a second WMPFDebugger instance on the same `9421` / `62000` ports.

## Tools

| Tool | Description |
|---|---|
| `list_miniapps` | List the connected miniapps |
| `list_targets` | List CDP targets for one or all miniapps |
| `switch_target` | Select an AppService / WebView target of a miniapp |
| `evaluate_script` | Evaluate JavaScript in a miniapp |
| `list_network_requests` | Capture and list XHR/Fetch requests |
| `get_response_body` | Read a response body |
| `get_request_post_data` | Read a request POST body |
| `get_request_initiator` | Read a request's initiator stack |
| `list_scripts` | List parsed scripts |
| `get_script_source` | Read a script's source |
| `send_cdp_command` | Send any CDP command as an escape hatch |

The first version is intentionally small; breakpoints, paused-call inspection, WebSocket frames and profiler tools can be added on top of the same per-miniapp CDP connections.

## Development

```bash
npm install
npm run build
```

The package is part of the `WMPFDebugger-Plugins` workspace.
