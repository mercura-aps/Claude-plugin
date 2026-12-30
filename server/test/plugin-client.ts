// Launches the shipped plugin server over MCP stdio, as Claude Code does.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverFile = path.join(here, "../../plugins/mercura-config-panel/server/index.mjs");
export const fixture = path.join(here, "fixtures/demo-form");

export type Env = Record<string, string>;
export async function connect(env: Env) {
  // Never the real backup folder of whoever runs the tests.
  if (!env.CONFIG_PANEL_DATA_DIR) throw new Error("Give the tests a data folder of their own.");
  const own = { CONFIG_PANEL_BACKUP_DIR: path.join(env.CONFIG_PANEL_DATA_DIR, "backups") };
  const client = new Client({ name: "smoke", version: "0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [serverFile], env: { PATH: process.env.PATH ?? "", ...own, ...env }, stderr: "pipe" });
  await client.connect(transport);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r: any = await client.callTool({ name, arguments: args });
    const text = r.content?.[0]?.text ?? "";
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {
      // text
    }
    return { error: Boolean(r.isError), data, text };
  };
  return { client, call, close: () => client.close() };
}
