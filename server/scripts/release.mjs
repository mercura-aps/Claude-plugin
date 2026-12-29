// Makes what Mercura sends to a customer: the plugin as a zip, a set-up guide and an e-mail to go with them.
//
//   npm run release                             for any customer
//   npm run release -- acme.config.mercura.io   the same, with that customer's address filled in on the login page
//
// It runs every check first, and then starts the plugin from the finished zip. Nothing is sent or published.
import { execFile, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const server = path.join(root, "server");
const NAME = "mercura-config-panel";
const plugin = path.join(root, "plugins", NAME);
const run = promisify(execFile);
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const stop = (message) => {
  console.error(`\nNo zip was made. ${message}`);
  process.exit(1);
};

const given = process.argv[2];
let address;
if (given) {
  try {
    const url = new URL(/^https?:\/\//i.test(given) ? given : `https://${given}`);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) throw new Error();
    address = url.host;
  } catch {
    stop(`"${given}" is not a config-panel address. Give one like acme.config.mercura.io.`);
  }
}

// ---- checks ----
const manifest = readJson(path.join(plugin, ".claude-plugin/plugin.json"));
const { version } = manifest;
const listed = readJson(path.join(root, ".claude-plugin/marketplace.json")).plugins.find((p) => p.name === NAME)?.version;
const inCode = /var VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(plugin, "server/index.mjs"), "utf8"))?.[1];
if (new Set([version, listed, inCode]).size > 1) stop(`The versions differ: plugin.json ${version}, marketplace.json ${listed}, server/index.mjs ${inCode}.`);

const large = fs.readdirSync(path.join(plugin, "server")).filter((f) => f !== "vendor.min.mjs" && fs.statSync(path.join(plugin, "server", f)).size > 256 * 1024);
if (large.length) stop(`Larger than 256 KiB, which the plugin directory holds for a reviewer: ${large.join(", ")}. Split it.`);

console.log(`Checking ${NAME} ${version} ...`);
const node = (file) => [process.execPath, ["--experimental-strip-types", `test/${file}.ts`]];
const checks = [
  ["types", process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit"]],
  ...["guide", "admin-api", "changes", "smoke"].map((t) => [`tests: ${t}`, ...node(t)]),
];
const results = await Promise.all(checks.map(([what, cmd, args]) => run(cmd, args, { cwd: server, maxBuffer: 1e8 }).then(({ stdout }) => ({ what, said: /(\d+) checks passed/.exec(stdout)?.[0] }), (error) => ({ what, error: `${error.stdout ?? ""}${error.stderr ?? error.message}`.slice(-1500) }))));
for (const r of results) console.log(`  ${r.error ? "✗" : "✓"} ${r.what}${r.said ? `: ${r.said}` : ""}`);
const failed = results.filter((r) => r.error);
if (failed.length) stop(`These checks failed:\n${failed.map((r) => `\n--- ${r.what}\n${r.error}`).join("\n")}`);
try {
  execFileSync("claude", ["plugin", "validate", plugin], { stdio: "pipe" });
  console.log("  ✓ claude plugin validate");
} catch (error) {
  if (error.code !== "ENOENT") stop(`claude plugin validate: ${error.stdout}${error.stderr}`);
  console.log("  - claude plugin validate was skipped: Claude Code is not installed here");
}

// ---- the zip: only the plugin folder, or Claude refuses the upload ----
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mercura-release-"));
try {
  const copy = path.join(temp, NAME);
  const leftOut = /^(\.DS_Store|Thumbs\.db|node_modules|.*\.(zip|plugin|log))$/;
  fs.cpSync(plugin, copy, { recursive: true, filter: (file) => !leftOut.test(path.basename(file)) });
  if (address) {
    const own = readJson(path.join(copy, ".claude-plugin/plugin.json"));
    own.mcpServers["config-panel"].env.CONFIG_PANEL_ADDRESS = address;
    fs.writeFileSync(path.join(copy, ".claude-plugin/plugin.json"), `${JSON.stringify(own, null, 2)}\n`);
  }
  const zipName = `${NAME}-${version}.zip`;
  execFileSync("zip", ["-q", "-r", "-X", zipName, NAME], { cwd: temp });

  // ---- try what the customer gets ----
  const unpacked = path.join(temp, "unpacked");
  execFileSync("unzip", ["-q", path.join(temp, zipName), "-d", unpacked]);
  const { env } = readJson(path.join(unpacked, NAME, ".claude-plugin/plugin.json")).mcpServers["config-panel"];
  const answer = await login(path.join(unpacked, NAME, "server/index.mjs"), { ...env, CONFIG_PANEL_DATA_DIR: path.join(temp, "data"), CONFIG_PANEL_BACKUP_DIR: path.join(temp, "backups") });
  if (address && !answer.page.includes(`value="${address}"`)) stop("The login page of the finished zip does not have the customer's address.");
  console.log(`  ✓ the plugin in the zip starts and shows its login page${address ? ` with ${address} filled in` : ""}`);

  // ---- the folder to send ----
  const out = path.join(root, "release", `${version}${address ? ` for ${address.replace(/[^\w.-]/g, "_")}` : ""}`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const fill = (file) => fs.readFileSync(path.join(root, "docs", file), "utf8").replaceAll("{{zip}}", zipName).replaceAll("{{version}}", version).replaceAll("{{address}}", address ?? "the address you log in to config-panel at");
  fs.copyFileSync(path.join(temp, zipName), path.join(out, zipName));
  fs.writeFileSync(path.join(out, "Set up Mercura in Claude.html"), fill("setup-guide.html"));
  fs.writeFileSync(path.join(out, "E-mail to the customer.txt"), fill("customer-email.txt"));
  console.log(`\nReady to send, in ${out}:`);
  for (const f of fs.readdirSync(out)) console.log(`  ${f}  (${Math.ceil(fs.statSync(path.join(out, f)).size / 1024)} KB)`);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

/** Starts the server as Claude does, asks for the login link and opens it. */
async function login(file, env) {
  const child = spawn(process.execPath, [file], { env: { PATH: process.env.PATH, HOME: temp, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map();
  let rest = "";
  let said = "";
  child.stderr.on("data", (d) => (said += d));
  child.stdout.on("data", (d) => {
    const lines = (rest + d).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      const message = JSON.parse(line);
      waiting.get(message.id)?.(message.result);
    }
  });
  const ask = (id, method, params) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The server in the zip did not answer ${method}. ${said}`)), 15000);
    waiting.set(id, (result) => { clearTimeout(timer); resolve(result); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
  try {
    await ask(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "release", version: "1" } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    const status = JSON.parse((await ask(2, "tools/call", { name: "connection_status", arguments: {} })).content[0].text);
    return { page: await (await fetch(status.loginUrl)).text() };
  } finally {
    child.kill();
  }
}
