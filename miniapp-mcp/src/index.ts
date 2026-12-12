import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import type {
    CdpConnection,
    CdpEvent,
    MiniApp,
    Plugin,
    PluginContext,
} from "@wmpfdebugger/plugin-api";

type TargetInfo = {
    targetId: string;
    type: string;
    title: string;
    url: string;
};

type ScriptInfo = {
    scriptId: string;
    url: string;
    sourceMapURL?: string;
    sessionId?: string;
};

type RequestInfo = {
    requestId: string;
    url: string;
    method: string;
    resourceType?: string;
    status?: number;
    mimeType?: string;
    initiator?: unknown;
    sessionId?: string;
};

type AppRecord = {
    miniapp: MiniApp;
    cdp: CdpConnection;
    targets: Map<string, TargetInfo>;
    targetSessions: Map<string, string>;
    selectedTargetId?: string;
    selectedSessionId?: string;
    scripts: Map<string, ScriptInfo>;
    requests: Map<string, RequestInfo>;
    networkEnabled: Set<string>;
    debuggerEnabled: Set<string>;
};

type ToolResult = {
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
};

const delay = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));

const asRecord = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};

const pretty = (value: unknown): string =>
    typeof value === "string" ? value : JSON.stringify(value, null, 2);

const ok = (text: string): ToolResult => ({
    content: [{ type: "text", text }],
});

const fail = (error: unknown): ToolResult => ({
    isError: true,
    content: [
        {
            type: "text",
            text: error instanceof Error ? error.message : String(error),
        },
    ],
});

/**
 * One MCP server for all connected miniapps.
 *
 * WMPFDebugger's plugin API gives us one isolated CDP connection per miniapp.
 * We keep those connections open and select one target per miniapp at a time,
 * so a single MCP client can inspect multiple miniapps without the legacy
 * 127.0.0.1:62000 proxy.
 */
class MiniappMcp {
    private readonly context: PluginContext;
    private readonly apps = new Map<string, AppRecord>();
    private server: McpServer | undefined;

    constructor(context: PluginContext) {
        this.context = context;
    }

    async start(): Promise<void> {
        this.server = new McpServer({
            name: "@wmpfdebugger/miniapp-mcp",
            version: "0.1.0",
        });
        this.registerTools(this.server);

        for (const miniapp of this.context.miniapps) {
            await this.addMiniApp(miniapp);
        }

        await this.server.connect(new StdioServerTransport());
        this.context.logger.info("MCP server listening on stdio");
    }

    async stop(): Promise<void> {
        for (const app of this.apps.values()) {
            try {
                app.cdp.close();
            } catch {
                // the miniapp may already be gone
            }
        }
        this.apps.clear();
        await this.server?.close();
    }

    async addMiniApp(miniapp: MiniApp): Promise<void> {
        if (this.apps.has(miniapp.id)) return;

        const cdp = await miniapp.connect();
        const app: AppRecord = {
            miniapp,
            cdp,
            targets: new Map(),
            targetSessions: new Map(),
            scripts: new Map(),
            requests: new Map(),
            networkEnabled: new Set(),
            debuggerEnabled: new Set(),
        };

        cdp.onEvent((event) => this.onEvent(app, event));
        cdp.onClose(() => this.apps.delete(miniapp.id));
        miniapp.onClose(() => this.apps.delete(miniapp.id));
        this.apps.set(miniapp.id, app);
        this.context.logger.info(
            `miniapp connected: ${miniapp.appId ?? miniapp.id} (${miniapp.target.title})`,
        );
    }

    private async refreshApps(): Promise<void> {
        for (const miniapp of this.context.miniapps) {
            if (!this.apps.has(miniapp.id)) {
                await this.addMiniApp(miniapp);
            }
        }
    }

    private async allApps(): Promise<AppRecord[]> {
        await this.refreshApps();
        return [...this.apps.values()];
    }

    private async app(appId?: string): Promise<AppRecord> {
        const apps = await this.allApps();
        if (apps.length === 0) {
            throw new Error("No miniapp is connected. Open a mini program first.");
        }
        if (appId !== undefined) {
            const found = apps.find(
                (candidate) =>
                    candidate.miniapp.id === appId ||
                    candidate.miniapp.appId === appId,
            );
            if (!found) {
                throw new Error(
                    `Miniapp not found: ${appId}. Connected: ${apps
                        .map((candidate) => candidate.miniapp.appId ?? candidate.miniapp.id)
                        .join(", ")}`,
                );
            }
            return found;
        }
        if (apps.length === 1) {
            return apps[0]!;
        }
        throw new Error(
            `Several miniapps are connected; pass appId. Connected: ${apps
                .map((candidate) => candidate.miniapp.appId ?? candidate.miniapp.id)
                .join(", ")}`,
        );
    }

    private onEvent(app: AppRecord, event: CdpEvent): void {
        const params = asRecord(event.params);
        switch (event.method) {
            case "Debugger.scriptParsed": {
                const scriptId = String(params.scriptId ?? "");
                if (!scriptId) return;
                app.scripts.set(scriptId, {
                    scriptId,
                    url: String(params.url ?? ""),
                    sourceMapURL: params.sourceMapURL
                        ? String(params.sourceMapURL)
                        : undefined,
                    sessionId: event.sessionId,
                });
                return;
            }
            case "Network.requestWillBeSent": {
                const requestId = String(params.requestId ?? "");
                const request = asRecord(params.request);
                if (!requestId) return;
                app.requests.set(requestId, {
                    requestId,
                    url: String(request.url ?? ""),
                    method: String(request.method ?? ""),
                    resourceType: params.type ? String(params.type) : undefined,
                    initiator: params.initiator,
                    sessionId: event.sessionId,
                });
                return;
            }
            case "Network.responseReceived": {
                const requestId = String(params.requestId ?? "");
                const response = asRecord(params.response);
                const existing = app.requests.get(requestId);
                if (!existing) return;
                existing.status =
                    typeof response.status === "number"
                        ? response.status
                        : existing.status;
                existing.mimeType = response.mimeType
                    ? String(response.mimeType)
                    : existing.mimeType;
                return;
            }
            default:
                return;
        }
    }

    private async loadTargets(app: AppRecord): Promise<TargetInfo[]> {
        const result = asRecord(
            await app.cdp.send("Target.getTargets"),
        );
        const targetInfos = Array.isArray(result.targetInfos)
            ? result.targetInfos
            : [];
        const targets: TargetInfo[] = [];
        for (const item of targetInfos) {
            const target = asRecord(item);
            const targetId = String(target.targetId ?? "");
            if (!targetId) continue;
            const info: TargetInfo = {
                targetId,
                type: String(target.type ?? ""),
                title: String(target.title ?? ""),
                url: String(target.url ?? ""),
            };
            targets.push(info);
            app.targets.set(targetId, info);
        }
        return targets;
    }

    private async attachTarget(app: AppRecord, targetId: string): Promise<string | undefined> {
        const targets = await this.loadTargets(app);
        const target = targets.find((candidate) => candidate.targetId === targetId);
        if (!target) {
            throw new Error(`Target not found: ${targetId}`);
        }

        if (targetId === app.miniapp.target.targetId) {
            app.selectedTargetId = targetId;
            app.selectedSessionId = undefined;
            return undefined;
        }

        let sessionId = app.targetSessions.get(targetId);
        if (sessionId === undefined) {
            const attached = asRecord(
                await app.cdp.send("Target.attachToTarget", {
                    targetId,
                    flatten: true,
                }),
            );
            sessionId = String(attached.sessionId ?? "");
            if (!sessionId) {
                throw new Error(`Target.attachToTarget returned no sessionId for ${targetId}`);
            }
            app.targetSessions.set(targetId, sessionId);
        }
        app.selectedTargetId = targetId;
        app.selectedSessionId = sessionId;
        return sessionId;
    }

    private async ensureSelectedTarget(app: AppRecord): Promise<void> {
        if (app.selectedTargetId !== undefined) return;
        const targets = await this.loadTargets(app);
        const preferred =
            targets.find(
                (target) =>
                    target.url.includes("appservice.html") &&
                    !target.url.includes("preload-"),
            ) ??
            targets.find(
                (target) =>
                    target.url.includes("page-frame.html") &&
                    target.title === "AppIndex" &&
                    !target.url.includes("preload-"),
            ) ??
            targets.find((target) => target.targetId === app.miniapp.target.targetId) ??
            targets[0];
        if (preferred !== undefined) {
            await this.attachTarget(app, preferred.targetId);
        }
    }

    private sessionOf(app: AppRecord, sessionId?: string): string | undefined {
        return sessionId !== undefined ? sessionId : app.selectedSessionId;
    }

    private async ensureNetwork(app: AppRecord): Promise<void> {
        const sessionId = app.selectedSessionId;
        const key = sessionId ?? "root";
        if (app.networkEnabled.has(key)) return;
        await app.cdp.send("Network.enable", {}, sessionId);
        app.networkEnabled.add(key);
    }

    private async ensureDebugger(app: AppRecord): Promise<void> {
        const sessionId = app.selectedSessionId;
        const key = sessionId ?? "root";
        if (app.debuggerEnabled.has(key)) return;
        await app.cdp.send("Debugger.enable", {}, sessionId);
        app.debuggerEnabled.add(key);
    }

    private async listMiniapps(): Promise<string> {
        await this.refreshApps();
        return pretty(
            [...this.apps.values()].map((app) => ({
                id: app.miniapp.id,
                appId: app.miniapp.appId,
                target: app.miniapp.target,
                closed: app.miniapp.closed,
            })),
        );
    }

    private async listTargets(appId?: string): Promise<string> {
        const apps = appId === undefined ? await this.allApps() : [await this.app(appId)];
        const result: Array<{
            appId: string | undefined;
            id: string;
            targets: TargetInfo[];
            selectedTargetId?: string;
        }> = [];
        for (const app of apps) {
            result.push({
                appId: app.miniapp.appId,
                id: app.miniapp.id,
                targets: await this.loadTargets(app),
                selectedTargetId: app.selectedTargetId,
            });
        }
        return pretty(result);
    }

    private async switchTarget(targetId: string, appId?: string): Promise<string> {
        const app = await this.app(appId);
        await this.attachTarget(app, targetId);
        const target = app.targets.get(targetId);
        return pretty({
            appId: app.miniapp.appId,
            targetId,
            title: target?.title,
            sessionId: app.selectedSessionId,
        });
    }

    private async evaluateScript(
        expression: string,
        appId?: string,
        awaitPromise = true,
        returnByValue = true,
        contextId?: number,
    ): Promise<string> {
        const app = await this.app(appId);
        await this.ensureSelectedTarget(app);
        const params: Record<string, unknown> = {
            expression,
            awaitPromise,
            returnByValue,
        };
        if (contextId !== undefined) params.contextId = contextId;
        const result = await app.cdp.send(
            "Runtime.evaluate",
            params,
            app.selectedSessionId,
        );
        return pretty(result);
    }

    private async listNetworkRequests(
        appId?: string,
        waitMs = 500,
        limit = 20,
        urlFilter?: string,
        resourceTypes?: string[],
    ): Promise<string> {
        const app = await this.app(appId);
        await this.ensureSelectedTarget(app);
        await this.ensureNetwork(app);
        if (waitMs > 0) await delay(waitMs);

        const selectedKey = app.selectedSessionId;
        const types = resourceTypes?.map((value) => value.toLowerCase());
        const requests = [...app.requests.values()]
            .filter((request) =>
                selectedKey === undefined
                    ? request.sessionId === undefined
                    : request.sessionId === selectedKey,
            )
            .filter(
                (request) =>
                    urlFilter === undefined ||
                    request.url.toLowerCase().includes(urlFilter.toLowerCase()),
            )
            .filter(
                (request) =>
                    types === undefined ||
                    types.length === 0 ||
                    types.includes((request.resourceType ?? "").toLowerCase()),
            )
            .slice(-Math.max(1, limit));

        return pretty(
            requests.map((request) => ({
                requestId: request.requestId,
                url: request.url,
                method: request.method,
                status: request.status,
                mimeType: request.mimeType,
                resourceType: request.resourceType,
            })),
        );
    }

    private async getResponseBody(requestId: string, appId?: string): Promise<string> {
        const app = await this.app(appId);
        const request = app.requests.get(requestId);
        if (!request) throw new Error(`Request not found: ${requestId}`);
        const result = await app.cdp.send(
            "Network.getResponseBody",
            { requestId },
            request.sessionId,
        );
        return pretty(result);
    }

    private async getRequestPostData(requestId: string, appId?: string): Promise<string> {
        const app = await this.app(appId);
        const request = app.requests.get(requestId);
        if (!request) throw new Error(`Request not found: ${requestId}`);
        const result = await app.cdp.send(
            "Network.getRequestPostData",
            { requestId },
            request.sessionId,
        );
        return pretty(result);
    }

    private async getRequestInitiator(requestId: string, appId?: string): Promise<string> {
        const app = await this.app(appId);
        const request = app.requests.get(requestId);
        if (!request) throw new Error(`Request not found: ${requestId}`);
        return pretty(request.initiator ?? null);
    }

    private async listScripts(appId?: string, urlFilter?: string): Promise<string> {
        const app = await this.app(appId);
        await this.ensureSelectedTarget(app);
        await this.ensureDebugger(app);
        await delay(300);

        const selectedKey = app.selectedSessionId;
        const scripts = [...app.scripts.values()].filter((script) =>
            selectedKey === undefined
                ? script.sessionId === undefined
                : script.sessionId === selectedKey,
        );
        return pretty(
            scripts
                .filter(
                    (script) =>
                        urlFilter === undefined ||
                        script.url.toLowerCase().includes(urlFilter.toLowerCase()),
                )
                .map((script) => ({
                    scriptId: script.scriptId,
                    url: script.url,
                    sourceMapURL: script.sourceMapURL,
                })),
        );
    }

    private async getScriptSource(
        appId?: string,
        scriptId?: string,
        url?: string,
    ): Promise<string> {
        const app = await this.app(appId);
        await this.ensureSelectedTarget(app);
        let targetScriptId = scriptId;
        let targetSessionId = app.selectedSessionId;
        if (targetScriptId === undefined) {
            if (!url) throw new Error("Pass scriptId or url");
            const script = [...app.scripts.values()].find(
                (candidate) => candidate.url === url || candidate.url.endsWith(url),
            );
            if (!script) throw new Error(`Script not found: ${url}`);
            targetScriptId = script.scriptId;
            targetSessionId = script.sessionId;
        }
        const result = await app.cdp.send(
            "Debugger.getScriptSource",
            { scriptId: targetScriptId },
            targetSessionId,
        );
        return pretty(result);
    }

    private async sendCdpCommand(
        method: string,
        params?: Record<string, unknown>,
        appId?: string,
        sessionId?: string,
    ): Promise<string> {
        const app = await this.app(appId);
        await this.ensureSelectedTarget(app);
        const result = await app.cdp.send(
            method,
            params ?? {},
            this.sessionOf(app, sessionId),
        );
        return pretty(result);
    }

    private registerTools(server: McpServer): void {
        const run = async (action: () => Promise<string>): Promise<ToolResult> => {
            try {
                return ok(await action());
            } catch (error) {
                return fail(error);
            }
        };

        server.registerTool(
            "list_miniapps",
            { description: "List the miniapps currently connected to WMPFDebugger." },
            async () => run(() => this.listMiniapps()),
        );

        server.registerTool(
            "list_targets",
            {
                description:
                    "List CDP targets of one miniapp or all connected miniapps.",
                inputSchema: { appId: z.string().optional() },
            },
            async ({ appId }) => run(() => this.listTargets(appId)),
        );

        server.registerTool(
            "switch_target",
            {
                description:
                    "Select an AppService or WebView target of a miniapp for the following calls.",
                inputSchema: {
                    targetId: z.string(),
                    appId: z.string().optional(),
                },
            },
            async ({ targetId, appId }) =>
                run(() => this.switchTarget(targetId, appId)),
        );

        server.registerTool(
            "evaluate_script",
            {
                description: "Evaluate JavaScript in the selected miniapp target.",
                inputSchema: {
                    expression: z.string(),
                    appId: z.string().optional(),
                    awaitPromise: z.boolean().optional(),
                    returnByValue: z.boolean().optional(),
                    contextId: z.number().optional(),
                },
            },
            async ({ expression, appId, awaitPromise, returnByValue, contextId }) =>
                run(() =>
                    this.evaluateScript(
                        expression,
                        appId,
                        awaitPromise,
                        returnByValue,
                        contextId,
                    ),
                ),
        );

        server.registerTool(
            "list_network_requests",
            {
                description:
                    "Enable Network on the selected target, wait briefly, and list XHR/Fetch requests.",
                inputSchema: {
                    appId: z.string().optional(),
                    waitMs: z.number().optional(),
                    limit: z.number().optional(),
                    urlFilter: z.string().optional(),
                    resourceTypes: z.array(z.string()).optional(),
                },
            },
            async ({ appId, waitMs, limit, urlFilter, resourceTypes }) =>
                run(() =>
                    this.listNetworkRequests(
                        appId,
                        waitMs,
                        limit,
                        urlFilter,
                        resourceTypes,
                    ),
                ),
        );

        server.registerTool(
            "get_response_body",
            {
                description: "Read the response body of a captured request.",
                inputSchema: {
                    requestId: z.string(),
                    appId: z.string().optional(),
                },
            },
            async ({ requestId, appId }) =>
                run(() => this.getResponseBody(requestId, appId)),
        );

        server.registerTool(
            "get_request_post_data",
            {
                description: "Read the POST body of a captured request.",
                inputSchema: {
                    requestId: z.string(),
                    appId: z.string().optional(),
                },
            },
            async ({ requestId, appId }) =>
                run(() => this.getRequestPostData(requestId, appId)),
        );

        server.registerTool(
            "get_request_initiator",
            {
                description: "Read the initiator call stack of a captured request.",
                inputSchema: {
                    requestId: z.string(),
                    appId: z.string().optional(),
                },
            },
            async ({ requestId, appId }) =>
                run(() => this.getRequestInitiator(requestId, appId)),
        );

        server.registerTool(
            "list_scripts",
            {
                description: "List scripts parsed by the selected miniapp target.",
                inputSchema: {
                    appId: z.string().optional(),
                    urlFilter: z.string().optional(),
                },
            },
            async ({ appId, urlFilter }) =>
                run(() => this.listScripts(appId, urlFilter)),
        );

        server.registerTool(
            "get_script_source",
            {
                description: "Read a script's source by scriptId or URL.",
                inputSchema: {
                    appId: z.string().optional(),
                    scriptId: z.string().optional(),
                    url: z.string().optional(),
                },
            },
            async ({ appId, scriptId, url }) =>
                run(() => this.getScriptSource(appId, scriptId, url)),
        );

        server.registerTool(
            "send_cdp_command",
            {
                description:
                    "Send an arbitrary CDP command to the selected miniapp target.",
                inputSchema: {
                    method: z.string(),
                    params: z.record(z.string(), z.unknown()).optional(),
                    appId: z.string().optional(),
                    sessionId: z.string().optional(),
                },
            },
            async ({ method, params, appId, sessionId }) =>
                run(() => this.sendCdpCommand(method, params, appId, sessionId)),
        );
    }
}

let mcp: MiniappMcp | undefined;
let context: PluginContext | undefined;

const plugin: Plugin = {
    name: "miniapp-mcp",
    apiVersion: 1,

    async setup(pluginContext) {
        context = pluginContext;
        mcp = new MiniappMcp(pluginContext);
        await mcp.start();
    },

    async onMiniAppConnected(miniapp) {
        try {
            await mcp?.addMiniApp(miniapp);
        } catch (error) {
            context?.logger.error("failed to open miniapp CDP connection:", error);
        }
    },

    async teardown() {
        await mcp?.stop();
    },
};

export default plugin;
export { MiniappMcp };
