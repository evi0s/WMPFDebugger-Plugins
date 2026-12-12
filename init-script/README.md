# @wmpfdebugger/init-script

A [WMPFDebugger](https://github.com/evi0s/WMPFDebugger) plugin that evaluates a script in every miniapp: in every JavaScript context that exists when the miniapp connects to the debugger, and in every context that is created later. A miniapp that reloads gets the script again.

It is also the reference for writing a plugin: one file, [`src/index.ts`](src/index.ts).

## Usage

```bash
npm install --prefix ~/.wmpfdebugger/plugins @wmpfdebugger/init-script

wmpfdebugger --init-script hello.js
```

| | |
|---|---|
| `--init-script <file>` | The script to evaluate. Without it the plugin does nothing |

The script runs after the debugger has attached to the miniapp, which is after the miniapp has started: it cannot run before the code of the miniapp.

## Credits

The idea, and the first implementation, are from [@laurenthuang](https://github.com/laurenthuang) in [WMPFDebugger#222](https://github.com/evi0s/WMPFDebugger/pull/222).
