import assert from "node:assert/strict";
import { MiniappMcp } from "../dist/index.js";

let eventListener;
const emit = (event) => eventListener?.(event);

const cdp = {
    closed: false,
    async send(method, params, sessionId) {
        switch (method) {
            case "Target.getTargets":
                return {
                    targetInfos: [
                        {
                            targetId: "t-page",
                            type: "page",
                            title: "AppIndex",
                            url: "https://servicewechat.com/wx123/1/page-frame.html",
                        },
                        {
                            targetId: "t-app",
                            type: "page",
                            title: "AppService",
                            url: "https://servicewechat.com/wx123/1/appservice.html",
                        },
                    ],
                };
            case "Target.attachToTarget":
                return { sessionId: "s-app" };
            case "Runtime.evaluate":
                return { result: { type: "number", value: 2 } };
            case "Network.enable":
                emit({
                    method: "Network.requestWillBeSent",
                    params: {
                        requestId: "r1",
                        request: { url: "https://api.example.com/x", method: "POST" },
                        type: "XHR",
                        initiator: { type: "script" },
                    },
                    sessionId,
                });
                return {};
            case "Network.getResponseBody":
                return { body: "ok", base64Encoded: false };
            case "Network.getRequestPostData":
                return { postData: "a=1" };
            case "Debugger.enable":
                emit({
                    method: "Debugger.scriptParsed",
                    params: {
                        scriptId: "s1",
                        url: "https://servicewechat.com/wx123/1/app-service.js",
                    },
                    sessionId,
                });
                return {};
            case "Debugger.getScriptSource":
                return { scriptSource: "var a = 1;" };
            default:
                return {};
        }
    },
    onEvent(listener) {
        eventListener = listener;
        return { dispose() {} };
    },
    onClose() {
        return { dispose() {} };
    },
    close() {},
};

const miniapp = {
    id: "m1",
    appId: "wx123",
    target: {
        targetId: "t-page",
        type: "page",
        title: "AppIndex",
        url: "https://servicewechat.com/wx123/1/page-frame.html",
    },
    closed: false,
    async connect() {
        return cdp;
    },
    onClose() {
        return { dispose() {} };
    },
};

const context = {
    version: "0.2.0",
    options: {},
    logger: { info() {}, error() {}, debug() {} },
    wmpf: { pid: 1, version: 26535 },
    miniapps: [miniapp],
};

const mcp = new MiniappMcp(context);
await mcp.addMiniApp(miniapp);

const miniApps = JSON.parse(await mcp.listMiniapps());
assert.equal(miniApps.length, 1);
assert.equal(miniApps[0].appId, "wx123");

const targets = JSON.parse(await mcp.listTargets());
assert.equal(targets[0].targets.length, 2);

await mcp.switchTarget("t-app");
const evaluated = JSON.parse(await mcp.evaluateScript("1 + 1"));
assert.equal(evaluated.result.value, 2);

const requests = JSON.parse(await mcp.listNetworkRequests(undefined, 0));
assert.equal(requests.length, 1);
assert.equal(requests[0].url, "https://api.example.com/x");
const initiator = JSON.parse(await mcp.getRequestInitiator("r1"));
assert.equal(initiator.type, "script");

const scripts = JSON.parse(await mcp.listScripts(undefined));
assert.equal(scripts.length, 1);
assert.equal(scripts[0].scriptId, "s1");

console.log("core-smoke: PASS");
