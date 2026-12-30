// The admin writes config-panel 1.116.0 moved from Backpack to its JSON admin API, each made through the shipped server
// against a config-panel from before (1.115) and since (1.116). Usage: admin-api.ts [1.115|1.116]; both without one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AdminVersion } from "./mock-admin.ts";
import { MOCK_USER, startMockTenant } from "./mock-tenant.ts";
import { connect, fixture } from "./plugin-client.ts";

let passed = 0;

async function run(version: AdminVersion) {
  const isNew = version === "1.116";
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-admin-"));
  const tenant = await startMockTenant(fixture, { level: "admin", version });
  const { store, writes, lost, state } = tenant.admin;
  const s = await connect({ CONFIG_PANEL_HOST: tenant.origin, CONFIG_PANEL_DATA_DIR: dataDir, CONFIG_PANEL_USERNAME: MOCK_USER.email, CONFIG_PANEL_PASSWORD: MOCK_USER.password, CONFIG_PANEL_ALLOW_EDITS: "true" });
  const check = (label: string, fn: () => void) => {
    fn();
    passed++;
    console.log(`  ✓ [${version}] ${label}`);
  };
  /** Previews, checks that nothing was written, applies. */
  const make = async (tool: string, args: Record<string, unknown>) => {
    const before = writes.length;
    const preview = await s.call(tool, args);
    assert.equal(preview.error, false, `${tool}: ${preview.text}`);
    assert.equal(writes.length, before, `${tool} wrote during the preview`);
    const applied = await s.call("apply_form_change", { confirmationToken: preview.data.confirmationToken });
    return { preview, applied, sent: writes.slice(before) };
  };
  const refused = async (tool: string, args: Record<string, unknown>, says: RegExp) => {
    const before = writes.length;
    const r = await s.call(tool, args);
    assert.equal(r.error, true, r.text);
    assert.match(r.text, says);
    assert.equal(writes.length, before);
  };
  const formId = tenant.formId;
  const root = isNew ? "/dashboard/api" : "/dashboard";

  try {
    const rules = await s.call("list_rules", { formId });
    check("lists every rule, also those no question refers to, over several pages", () => assert.equal((rules.data.rules ?? rules.data).length, 12, rules.text));

    // ---- VAT, discount groups, users ----
    const vat = await make("preview_vat_rate", { op: "create", name: "Reduced", country: "dk", rate: 12.5 });
    check("creates a VAT rate", () => {
      assert.equal(vat.applied.error, false, vat.applied.text);
      assert.equal(vat.sent[0].path, `${root}/${isNew ? "vats" : "vat"}`);
      assert.equal(vat.sent[0].json[isNew ? "country_id" : "country"], isNew ? 41 : "41");
      assert.equal(store.vats.at(-1)!.name, "Reduced");
      assert.equal(vat.applied.data.id, store.vats.at(-1)!.id);
    });
    const group = await make("preview_discount_group", { op: "update", id: 6, name: "Resellers", priceChange: "-12%" });
    check("changes a discount group", () => {
      assert.equal(group.applied.error, false, group.applied.text);
      assert.equal(store["discount-groups"][0].name, "Resellers");
      if (isNew) assert.deepEqual(group.sent[0], { method: "PATCH", path: "/dashboard/api/discount-groups/6", json: { name: "Resellers", price_change: "-12%" } });
    });
    const gone = await make("preview_discount_group", { op: "remove", id: 6 });
    check("deletes a discount group", () => {
      assert.equal(gone.applied.error, false, gone.applied.text);
      assert.equal(store["discount-groups"].length, 0);
    });

    const user = await make("preview_user", { op: "create", name: "New Seller", username: "new", email: "new@example.com", level: "user" });
    check("creates a user", () => {
      assert.equal(user.applied.error, false, user.applied.text);
      assert.ok(!user.applied.text.includes(user.sent[0].json.password));
      if (isNew) {
        const { password, ...sent } = user.sent[0].json;
        assert.ok(password.length >= 8);
        assert.deepEqual(sent, { active: true, name: "New Seller", username: "new", email: "new@example.com", level: "user", price_access: "inherit", language_id: 1, discount_group_id: null });
      }
    });
    const rename = await make("preview_user", { op: "update", id: 8, name: "Cleo C." });
    check("changes only what was asked of a user", () => {
      assert.equal(rename.applied.error, false, rename.applied.text);
      const cleo = store.users.find((u) => u.id === 8)!;
      assert.equal(cleo.name, "Cleo C.");
      assert.equal(cleo.price_access, "cannot_see_prices");
      if (isNew) assert.deepEqual(rename.sent[0].json, { name: "Cleo C." });
    });

    // ---- categories ----
    const category = await make("preview_form_category", { op: "update", id: 10, name: "Gates", translation: { de_name: "Tore" } });
    check("changes a category and keeps its other translations, picture and order", () => {
      assert.equal(category.applied.error, false, category.applied.text);
      const row = store["form-categories"][0];
      assert.equal(row.name, "Gates");
      if (isNew) {
        assert.deepEqual(row.translation, { da_name: "Døre", de_name: "Tore" });
        assert.equal(row.media_upload_image_id, 44);
        assert.equal(row.order, 3);
        assert.deepEqual(Object.keys(category.sent[0].json).sort(), ["name", "translation"]);
      }
    });

    // ---- configurators and rules ----
    const created = await make("preview_create_configurator", { name: "Shed", steps: [{ label: "Size", questions: [{ label: "Colour", type: "radio", options: [{ label: "Red" }] }] }] });
    check("creates a configurator with its steps", () => {
      assert.equal(created.applied.error, false, created.applied.text);
      assert.equal(created.applied.data.verified, true, created.applied.text);
      assert.equal(created.applied.data.formId, store.forms[0].id);
      assert.equal(created.sent[0].path, `${root}/${isNew ? "forms" : "form"}`);
    });
    const rule = await make("preview_create_rule", { formId, name: "Hide it", order: 5, condition: { op: "eq", children: [{ value: { type: "number", constant: "1" } }, { value: { type: "number", constant: "1" } }] }, effects: [{ type: "hide", optionId: 172833 }] });
    check("creates a rule", () => {
      assert.equal(rule.applied.error, false, rule.applied.text);
      assert.ok(rule.applied.data.ruleId > 0);
      assert.equal(rule.sent[0].path, isNew ? `/dashboard/api/forms/${formId}/formula-constraints` : `/dashboard/form/${formId}/formula-constraint`);
    });

    const off = await make("preview_rule_switch", { formId, ruleId: 304, active: false, reason: "Pause it for the sale" });
    check("switches a rule off", () => {
      assert.equal(off.applied.error, false, off.applied.text);
      assert.equal(off.applied.data.verified, true);
      assert.equal(store.rules.find((r) => r.id === 304)!.active, false);
    });

    // ---- document templates ----
    const file = path.join(dataDir, "offer.html");
    fs.writeFileSync(file, "<p>Offer</p>");
    const template = await make("preview_document_template", { op: "create", name: "Offer", outputFormat: "pdf", filePath: file, language: "en", excludedFormIds: [3] });
    check("creates a document template", () => {
      assert.equal(template.applied.error, false, template.applied.text);
      assert.equal(template.applied.data.templateId, store["document-templates"].at(-1)!.id);
      if (isNew) assert.deepEqual(template.sent[0].json.forms, [3]);
    });
    const noTemplate = await make("preview_document_template", { op: "remove", id: 9 });
    check("deletes a document template, and it is gone", () => {
      assert.equal(noTemplate.applied.error, false, noTemplate.applied.text);
      assert.ok(!store["document-templates"].some((t) => t.id === 9));
    });

    // ---- properties and products ----
    const property = await make("preview_create_property", { name: "Outdoor", slug: "outdoor-use", type: "boolean", values: ["true", "false"] });
    check("creates a property with its values", () => {
      assert.equal(property.applied.error, false, property.applied.text);
      assert.equal(property.applied.data.values.length, 2);
      assert.ok(property.applied.data.values.every((v: any) => v.id > 0));
      if (isNew) assert.deepEqual(property.sent.map((w) => w.json.attributes), [[{ value: "true" }, { value: "false" }]]);
    });

    const listed = await s.call("list_products", isNew ? { search: "p-12", page: 1 } : { search: "P-12" });
    check(isNew ? "searches the whole catalogue, with prices" : "lists products from the old address", () => {
      assert.equal(listed.error, false, listed.text);
      assert.equal(listed.data.products[0].sku, "P-12");
      if (!isNew) return;
      assert.equal(listed.data.total, 11); // P-12 and P-120 to P-129, the last ones on the second page of 100
      assert.deepEqual(listed.data.products[0].prices[0], { type: "sales", countryId: 41, price: 100 });
    });

    if (!isNew) {
      const sync = await make("preview_sync_products", { products: [{ sku: "P-3", name: "Hinge", prices: { dk: 120 }, attributeIds: [902] }] });
      check("sends products through the import, with the values the SKU has", () => {
        assert.equal(sync.applied.error, false, sync.applied.text);
        assert.equal(sync.sent[0].path, "/dashboard/products/sync");
        assert.deepEqual(sync.sent[0].json.attributes.map((a: any) => a.product_property_attribute_id), [901, 902]);
      });
      // Asking for the new address first is how the plugin finds out; nothing is written there.
      check("writes nothing at an address this version does not have", () => assert.deepEqual(lost.filter((l) => !l.startsWith("GET ")), []));
      return;
    }

    const products = await make("preview_sync_products", {
      products: [
        { sku: "p-3", name: "Hinge", prices: { dk: 120 }, attributeIds: [902] },
        { sku: "P-4", name: "Part 4" },
        { sku: "NEW-1", name: "Handle", prices: { dk: 50 } },
      ],
    });
    check("saves products one by one, keeping other prices, the VAT rate and the values they have", () => {
      assert.equal(products.applied.error, false, products.applied.text);
      assert.match(products.preview.data.changes[0], /^Update product P-3 /);
      assert.match(products.preview.data.changes[2], /^New product NEW-1 /);
      assert.deepEqual(products.sent.map((w) => `${w.method} ${w.path}`), ["PATCH /dashboard/api/admin/products/1003", "POST /dashboard/api/admin/products"]);
      assert.deepEqual(products.sent[0].json, {
        name: "Hinge",
        sales_prices: [{ country_id: 41, price: 120, vat_id: 5 }, { country_id: 2, price: 80, vat_id: null }],
        product_property_attribute_ids: [901, 902],
      });
      assert.deepEqual(products.applied.data.updated, ["p-3"]);
      assert.deepEqual(products.applied.data.unchanged, ["P-4"]);
      assert.deepEqual(products.applied.data.created, ["NEW-1"]);
      assert.equal(products.applied.data.verified, true);
      const backup = JSON.parse(fs.readFileSync(path.join(dataDir, "backups", new URL(tenant.origin).host, `${products.applied.data.backupId}.json`), "utf8"));
      assert.deepEqual(backup.before.map((p: any) => [p.sku, p.name, p.sales_prices[0].price]), [["P-3", "Part 3", 100], ["P-4", "Part 4", 100]]);
    });
    // More SKUs than are looked up one by one, spread over both pages of the catalogue.
    const many = await make("preview_sync_products", { products: Array.from({ length: 30 }, (_, i) => ({ sku: `P-${i * 4 + 10}`, name: "Bulk" })) });
    check("finds many SKUs in the whole catalogue", () => {
      assert.equal(many.applied.data.updated.length, 30, many.applied.text);
      assert.deepEqual(many.applied.data.created, []);
    });

    state.failSku = "P-6";
    const half = await make("preview_sync_products", { products: ["P-5", "P-6", "P-7"].map((sku) => ({ sku, name: "Changed" })) });
    check("a refused product stops the run and says what was saved and what was not", () => {
      assert.equal(half.applied.error, true);
      assert.match(half.applied.text, /Stopped at SKU P-6: .*The name is not allowed/);
      assert.match(half.applied.text, /P-6 was not saved/);
      assert.match(half.applied.text, /Saved before that: P-5/);
      assert.match(half.applied.text, /Not tried: P-7/);
      assert.equal(store["admin/products"].find((p) => p.sku === "P-7")!.name, "Part 7");
    });
    await refused("preview_sync_products", { products: [{ sku: "P-1", name: "A", attributeIds: [999] }] }, /Property value 999 does not exist/);
    await refused("preview_sync_products", { products: [{ sku: "P-1", name: "A" }, { sku: "p-1", name: "B" }] }, /given twice/);
    await refused("preview_create_property", { name: "Bad", slug: "bad_slug", type: "string" }, /bad-slug/);
    await refused("preview_form_category", { op: "update", id: 77, name: "x" }, /No category category 77|No .*category 77/);
    check("refuses before the preview what config-panel would refuse", () => {});

    const taken = await make("preview_vat_rate", { op: "create", name: " ", country: "dk", rate: 5 });
    check("passes on config-panel's own refusal", () => {
      assert.equal(taken.applied.error, true);
      assert.match(taken.applied.text, /refused .*The name field is required/);
    });
    check("asks for nothing that 1.116.0 does not have", () => assert.deepEqual(lost, []));
  } finally {
    await s.close();
    await tenant.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

const only = process.argv[2] as AdminVersion | undefined;
await Promise.all((only ? [only] : (["1.115", "1.116"] as const)).map(run));
console.log(`\n${passed} checks passed.`);
