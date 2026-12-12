// evaluate a script in every JavaScript context of every miniapp, the ones
// that exist when the miniapp connects and the ones that are created later
//
// the idea is from https://github.com/evi0s/WMPFDebugger/pull/222 by
// @laurenthuang

import { readFileSync } from "node:fs";

import type { Plugin, PluginContext } from "@wmpfdebugger/plugin-api";

let context: PluginContext;
let script: string | undefined;

const plugin: Plugin = {
    name: "init-script",
    apiVersion: 1,
    options: {
        "init-script": {
            type: "string",
            description: "Script to evaluate in every miniapp",
        },
    },

    setup(pluginContext) {
        context = pluginContext;
        const file = context.options["init-script"];
        if (typeof file !== "string") {
            context.logger.info("no --init-script <file>, nothing to do");
            return;
        }
        script = readFileSync(file, "utf8");
    },

    async onMiniAppConnected(miniapp) {
        if (script === undefined) return;

        // a CDP session of our own: DevTools and other plugins are not
        // affected by what we enable here
        const cdp = await miniapp.connect();
        cdp.onEvent((event) => {
            if (event.method !== "Runtime.executionContextCreated") return;
            const { id } = (event.params as any).context;
            cdp.send("Runtime.evaluate", { expression: script, contextId: id }).then(
                () => context.logger.info(`${miniapp.appId}: injected into context ${id}`),
                (error) => context.logger.error(`${miniapp.appId}: ${error}`),
            );
        });
        // reports the existing contexts first, then every new one
        await cdp.send("Runtime.enable");
    },
};

export default plugin;
