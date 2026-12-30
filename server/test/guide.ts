// What the plugin says it can do: the what_can_i_do tool, the dashboard page and the note about what Mercura does, checked against
// the tools the shipped server really has. Usage: guide.ts [1.115|1.116]; both without one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error: plain JavaScript, shipped as is
import { BY_MERCURA, CONTACT, GROUPS, IN_CONFIG_PANEL } from "../../plugins/mercura-config-panel/server/dashboard.mjs";
import type { AdminVersion } from "./mock-admin.ts";
import { MOCK_USER, startMockTenant } from "./mock-tenant.ts";
import { connect, fixture, type Env } from "./plugin-client.ts";

let passed = 0;

async function run(version: AdminVersion) {
  const check = (label: string, fn: () => void) => {
    fn();
    passed++;
    console.log(`  ✓ [${version}] ${label}`);
  };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-guide-"));
  const seen: Array<{ close: () => Promise<void> }> = [];
  const open = async (level: string, edits: boolean) => {
    const tenant = await startMockTenant(fixture, { level, version });
    const env: Env = { CONFIG_PANEL_HOST: tenant.origin, CONFIG_PANEL_DATA_DIR: dataDir, CONFIG_PANEL_USERNAME: MOCK_USER.email, CONFIG_PANEL_PASSWORD: MOCK_USER.password, CONFIG_PANEL_ALLOW_EDITS: String(edits) };
    const s = await connect(env);
    seen.push(s, tenant);
    return { ...s, tenant };
  };
  const needs = (r: any, what: string) => r.data.options.flatMap((g: any) => g.canDo).find((o: any) => o.what === what);

  try {
    const admin = await open("admin", true);
    const { tools } = await admin.client.listTools();
    check("every tool is an option the user is told about, and every option has its tools", () => {
      const listed = new Set(GROUPS.flatMap((g: any) => g.options.flatMap((o: any) => o[3])));
      assert.deepEqual(tools.map((t) => t.name).filter((n) => !listed.has(n)), []);
      assert.deepEqual([...listed].filter((n) => !tools.some((t) => t.name === n)), []);
    });
    check("Claude is told to send integrations and frontend work to Mercura", () => {
      const said = admin.client.getInstructions() ?? "";
      assert.match(said, /integrations/i);
      assert.match(said, /frontend work/i);
      assert.ok(said.includes(CONTACT.email));
    });

    const status = await admin.call("connection_status");
    check("after login it suggests what to ask, which this user can do", () => {
      assert.equal(status.data.suggestions.length, 4);
      assert.ok(status.data.suggestions.some((x: string) => /hide the colour question/.test(x)));
    });
    const can = await admin.call("what_can_i_do");
    check("an admin with edits on can do all but what takes a super admin", () => {
      assert.equal(can.data.options.length, GROUPS.length, can.text);
      assert.equal(needs(can, "Write a rule").needs, undefined);
      assert.equal(needs(can, "Set up a VAT rate").needs, "a super admin login");
      assert.ok(can.data.byMercura.contact.includes(CONTACT.email));
      assert.ok(can.data.doneInConfigPanel.every((x: any) => x.page.startsWith(`${admin.tenant.origin}/dashboard/`)));
    });
    const one = await admin.call("what_can_i_do", { topic: "rule-builder" });
    check("one topic is only that topic", () => assert.deepEqual(one.data.options.map((g: any) => g.topic), ["rule-builder"]));

    const customer = await open("customer", false);
    const limited = await customer.call("what_can_i_do");
    const hello = await customer.call("connection_status");
    check("a customer is told what a change still needs, and gets no suggestion for one", () => {
      assert.equal(needs(limited, "Write a rule").needs, "an admin login and edits switched on at login");
      assert.equal(needs(limited, "Have the rules explained").needs, "an admin login");
      assert.equal(needs(limited, "Configure a product and see the live price").needs, undefined);
      assert.equal(hello.data.suggestions.length, 2, hello.text);
    });

    // Turning edits on: the link comes at once, and nobody waits minutes for a link the user has not seen.
    const since = Date.now();
    const again = await customer.call("connection_status", { newLogin: true, waitSeconds: 150 });
    const gaveLink = Date.now() - since;
    const waited = await customer.call("connection_status", { waitSeconds: 150 });
    const gaveUp = Date.now() - since;
    check("a new login gives its link at once, and waiting stops soon when nobody opens it", () => {
      assert.ok(gaveLink < 3000 && /^http:\/\/127/.test(again.data.loginUrl), `${gaveLink} ms: ${again.text}`);
      assert.ok(gaveUp < 25000 && waited.data.loginUrl === again.data.loginUrl, `${gaveUp} ms`);
      assert.match(waited.data.tellTheUser, /end your turn/);
    });
    await fetch(again.data.loginUrl);
    const opened = await customer.call("connection_status", { waitSeconds: 1 });
    check("and goes on once the user has the page open", () => assert.match(opened.data.tellTheUser, /has the login page open/));

    const dash = await admin.call("build_customer_dashboard", { companyName: "Acme <Doors> & \"Co\"" });
    const html: string = dash.data.html;
    check("the dashboard shows every option, the pages of config-panel and who to contact", () => {
      assert.equal(dash.error, false, dash.text);
      for (const g of GROUPS as any[]) for (const [what] of g.options) assert.ok(html.includes(`<b>${what.replaceAll("'", "&#39;")}</b>`), what);
      for (const [what, page] of IN_CONFIG_PANEL as any[]) assert.ok(html.includes(what.replaceAll("'", "&#39;")) && (version === "1.115" || html.includes(`/dashboard/${page}"`)), what);
      for (const w of BY_MERCURA.work) for (const x of w.covers) assert.ok(html.includes(`<li>${x}</li>`), x);
      for (const name of ["Form builder", "Rule builder", "BoM builder", "Document templates"]) assert.ok(html.includes(`<h3>${name}</h3>`), name);
      assert.ok(html.includes(CONTACT.email));
      assert.ok(!html.includes("{form}") && !html.includes("undefined"));
    });
    check("the dashboard holds no customer, and no name can break out of its HTML", () => {
      assert.ok(!/\b(grace|hopper|harbour)\b/i.test(html));
      assert.ok(html.includes("Acme &lt;Doors&gt; &amp; &quot;Co&quot;") && !html.includes("<Doors>"));
      assert.ok(!html.includes(MOCK_USER.email));
    });
    check("it links to config-panel's pages only where they are known to be", () => assert.equal(html.includes("/dashboard/request/4001/show"), version === "1.116"));
    check("the script in the page is valid", () => void new Function(/<script>([\s\S]*)<\/script>/.exec(html)![1]));
    if (process.env.DASHBOARD_OUT) fs.writeFileSync(process.env.DASHBOARD_OUT, html);
  } finally {
    for (const x of seen) await x.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

for (const version of process.argv[2] ? [process.argv[2] as AdminVersion] : (["1.115", "1.116"] as const)) {
  console.log(`\n== what the user can do, config-panel ${version} ==`);
  await run(version);
}
console.log(`\n${passed} checks passed.`);
