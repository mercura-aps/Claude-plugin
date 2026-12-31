// Every kind of change the plugin can make, against a config-panel that keeps what is saved: the preview writes nothing, how
// it was is on this computer before the first write, the change is what was asked, and putting the backup back gives what was
// there before. A preview tool that is not used here fails the run. Usage: changes.ts [1.115|1.116]; both without one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AdminVersion } from "./mock-admin.ts";
import { MOCK_USER, startMockTenant } from "./mock-tenant.ts";
import { connect, fixture } from "./plugin-client.ts";

let passed = 0;

/** Without ids, times and what only says where a thing belongs: a thing that was deleted comes back under another id. */
const bare = (v: any): any => {
  if (Array.isArray(v)) return v.map(bare);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => !/^(id|parent_id|formula_\w+_id|bom_id|bom_\w+_id|form_id|created_at|updated_at)$/.test(k) && x !== null && x !== undefined && x !== "").sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, bare(x)]));
};

async function run(version: AdminVersion) {
  const isNew = version === "1.116";
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-changes-"));
  const tenant = await startMockTenant(fixture, { level: "super_admin", version });
  const { admin, formId, adminForm: form, appearance } = tenant;
  const { store, state, bom, media } = admin;
  const s = await connect({ CONFIG_PANEL_HOST: tenant.origin, CONFIG_PANEL_DATA_DIR: dataDir, CONFIG_PANEL_USERNAME: MOCK_USER.email, CONFIG_PANEL_PASSWORD: MOCK_USER.password, CONFIG_PANEL_ALLOW_EDITS: "true" });
  const check = (label: string, fn: () => void) => {
    fn();
    passed++;
    console.log(`  ✓ [${version}] ${label}`);
  };
  const folder = path.join(dataDir, "backups", new URL(tenant.origin).host);
  const backupsOnDisk = () => (fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).filter((f) => String(f).endsWith(".json")).length : 0);
  const usedTools = new Set<string>();

  /** Previews and applies, and looks at the disk at the moment of the first write. */
  const make = async (tool: string, args: Record<string, unknown>) => {
    usedTools.add(tool);
    const had = backupsOnDisk();
    let atFirstWrite: number | null = null;
    state.onWrite = () => void (atFirstWrite ??= backupsOnDisk());
    const preview = await s.call(tool, args);
    assert.equal(preview.error, false, `${tool}: ${preview.text}`);
    assert.equal(atFirstWrite, null, `${tool} wrote during the preview`);
    const applied = await s.call("apply_form_change", { confirmationToken: preview.data.confirmationToken });
    state.onWrite = null;
    if (atFirstWrite !== null) assert.equal(atFirstWrite, had + 1, `${tool}: the backup was not on disk before the first write`);
    return { preview, applied };
  };
  const done = async (tool: string, args: Record<string, unknown>) => {
    const r = await make(tool, args);
    assert.equal(r.applied.error, false, `${tool}: ${r.applied.text}`);
    assert.notEqual(r.applied.data.verified, false, `${tool}: ${r.applied.text}`);
    assert.ok(fs.existsSync(path.join(folder, `${r.applied.data.backupId}.json`)), `${tool} gave no backup: ${r.applied.text}`);
    return r;
  };
  /** Makes a change, checks it, undoes it and compares `view` with how it was. */
  const roundTrip = async (label: string, tool: string, args: Record<string, unknown>, view: () => unknown, changed?: (r: any) => void) => {
    const before = JSON.stringify(bare(view()));
    const r = await done(tool, args);
    assert.notEqual(JSON.stringify(bare(view())), before, `${label}: nothing changed`);
    changed?.(r);
    await done("preview_restore", { backupId: r.applied.data.backupId });
    check(`${label}, and undoes it`, () => {
      const after = JSON.stringify(bare(view()));
      const at = [...after].findIndex((c, i) => c !== before[i]);
      assert.ok(after === before, `${label}: ${before.slice(Math.max(0, at - 150), at + 80)}\n   is now ${after.slice(Math.max(0, at - 150), at + 80)}`);
    });
    return r;
  };
  const refused = async (tool: string, args: Record<string, unknown>, says: RegExp) => {
    usedTools.add(tool);
    const r = await s.call(tool, args);
    assert.equal(r.error, true, r.text);
    assert.match(r.text, says);
  };

  try {
    const { tools } = await s.client.listTools();
    const [size, second] = form.groups;
    // What a save of the form builder takes; the admin API also gives fields it works out itself.
    const on = (v: any) => v === true || v === 1;
    const ids = (list: any[]) => (list ?? []).map((x) => `#${x.id ?? x}`);
    const sorted = (list: any[]) => list.toSorted((a, b) => a.order - b.order);
    const structure = () => sorted(form.groups).map((g: any) => ({
      label: g.label, active: on(g.active), description: g.description, translation: g.translation, repeat: [on(g.is_repeatable), g.min_instances, g.max_instances], images: ids(g.images), extra: g.extra_fields,
      elements: sorted(g.elements).map((e: any) => ({
        label: e.label, type: e.type, state: e.state, active: on(e.active), help: e.sub_text, limits: [e.min, e.max, e.step].map((n) => (n == null ? null : Number(n))), default: e.default_value == null ? null : String(e.default_value), price: e.price_type, translation: e.translation, extra: e.extra_fields, images: ids(e.images),
        options: sorted(e.options).map((o: any) => ({ label: o.label, active: on(o.active), help: o.sub_text, isDefault: on(o.is_default), quantity: [on(o.allow_quantity), o.min_quantity, o.max_quantity], prices: o.prices.map((x: any) => [x.country_id, Number(x.price), x.vat_id]), products: ids(o.products), images: ids(o.images), translation: o.translation, extra: o.extra_fields })),
      })),
    }));
    const radio = second.elements[0];
    const label = (list: any[]) => list.map((x) => x.label);

    // ---- form builder ----
    await roundTrip("edits labels and prices", "preview_form_edit", { formId, reason: "a new name", edits: [{ target: "option", id: radio.options[0].id, label: "Essential+", price: { countryId: 41, amount: 259 } }] }, structure);
    for (const [target, id, what] of [["group", second.id, "a step"], ["element", radio.id, "a question"], ["option", radio.options[1].id, "an option"]] as const) {
      const isOn = () => on([...form.groups, ...form.groups.flatMap((g: any) => g.elements), ...form.groups.flatMap((g: any) => g.elements).flatMap((e: any) => e.options)].find((n: any) => n.id === id && (target === "group" ? n.elements : target === "element" ? n.options : !n.options && !n.elements)).active);
      await roundTrip(`hides ${what}`, "preview_form_edit", { formId, reason: "not sold now", edits: [{ target, id, active: false }] }, structure, () => assert.equal(isOn(), false));
      assert.equal(isOn(), true);
    }
    // An option with a product: the storefront goes by the product's active, not by the option's.
    const boxed = radio.options[1];
    const linked = await done("preview_form_structure", { formId, reason: "sell the product", change: [{ target: "option", id: boxed.id, productIds: [1003] }] });
    await refused("preview_form_edit", { formId, reason: "not sold now", edits: [{ target: "option", id: boxed.id, active: false }] }, /linked to a product.*with a rule instead/);
    await done("preview_restore", { backupId: linked.applied.data.backupId });

    // Translations stay when the text changes, and the preview says so.
    const danish = await done("preview_form_edit", { formId, reason: "in Danish", edits: [{ target: "option", id: boxed.id, translation: { da_label: "Gammelt navn" } }] });
    const warned = async (tool: string, args: Record<string, unknown>) => (await s.call(tool, args)).data.warnings.join(" ");
    const renamed = await warned("preview_form_edit", { formId, reason: "a new name", edits: [{ target: "option", id: boxed.id, label: "New name" }] });
    const both = await warned("preview_form_edit", { formId, reason: "a new name", edits: [{ target: "option", id: boxed.id, label: "New name", translation: { da_label: "Nyt navn" } }] });
    const other = await warned("preview_form_edit", { formId, reason: "a new help text", edits: [{ target: "option", id: boxed.id, helpText: "More" }] });
    form.form.translation = { da_name: "Gammelt skur" };
    const settings = await warned("preview_form_settings", { formId, name: "New shed" });
    form.form.translation = null;
    check("says which translations stay behind when something is renamed", () => {
      assert.match(renamed, /da_label "Gammelt navn"/);
      assert.match(settings, /da_name "Gammelt skur"/);
      assert.doesNotMatch(both + other, /Gammelt/);
    });
    await done("preview_restore", { backupId: danish.applied.data.backupId });
    await roundTrip("adds a step", "preview_add_configurator_steps", { formId, steps: [{ label: "Delivery", questions: [{ label: "When", type: "text" }] }] }, structure);
    await roundTrip("adds a question first in a step", "preview_form_structure", { formId, reason: "ask for the wood", addQuestions: [{ groupId: size.id, after: 0, questions: [{ label: "Wood", type: "radio", required: true, options: [{ label: "Oak", prices: { dk: 100 } }, { label: "Pine" }] }] }] }, structure, (r) => {
      assert.equal(form.groups[0].elements[0].label, "Wood");
      assert.equal(r.applied.data.added[0].question, "Wood");
      assert.equal(r.applied.data.added[0].options.length, 2);
      assert.match(r.preview.data.warnings.join(" "), /without a price get 0/);
    });
    await roundTrip("adds an option after another", "preview_form_structure", { formId, reason: "a new option", addOptions: [{ elementId: radio.id, after: radio.options[0].id, options: [{ label: "Middle", prices: { dk: 5 } }] }] }, structure, () => assert.deepEqual(label(form.groups[1].elements[0].options).slice(0, 3), [radio.options[0].label, "Middle", radio.options[1].label]));
    await roundTrip("moves a question to another step", "preview_form_structure", { formId, reason: "a better order", move: [{ target: "element", id: radio.id, toGroupId: size.id, after: 0 }] }, structure, () => assert.equal(form.groups[0].elements[0].id, radio.id));
    await roundTrip("moves a step last", "preview_form_structure", { formId, reason: "a better order", move: [{ target: "group", id: size.id }] }, structure, () => assert.equal(form.groups.toSorted((a: any, b: any) => a.order - b.order).at(-1).id, size.id));
    await roundTrip("changes a question's type, lets a step repeat and sets pictures and products", "preview_form_structure", {
      formId, reason: "more freedom", change: [{ target: "element", id: radio.id, type: radio.type === "select" ? "radio" : "select" }, { target: "group", id: size.id, repeatable: { on: true, min: 1, max: 5 } }, { target: "option", id: radio.options[1].id, productIds: [1003], imageIds: [44] }],
    }, structure, () => assert.equal(form.groups[0].max_instances, 5));
    await roundTrip("removes an option", "preview_form_structure", { formId, reason: "no longer sold", remove: [{ target: "option", id: radio.options[2].id }] }, structure);
    await roundTrip("removes a question", "preview_form_structure", { formId, reason: "no longer asked", remove: [{ target: "element", id: size.elements[0].id }] }, structure);
    await refused("preview_form_structure", { formId, reason: "wrong ids", remove: [{ target: "option", id: 1 }] }, /no option 1/);
    await refused("preview_form_structure", { formId, reason: "a wrong type", change: [{ target: "element", id: radio.id, type: "number" }] }, /cannot become number/);

    // ---- what a shopper could not answer, or was not meant ----
    const saysNo = (args: unknown, says: RegExp) => refused("preview_form_edit", { formId, reason: "a check", edits: args }, says);
    const need = { label: "Weight", type: "radio", required: true, options: [{ label: "Light", prices: { dk: 0 } }, { label: "Heavy", prices: { dk: 0 } }] };
    const asks = await done("preview_add_configurator_steps", { formId, steps: [{ label: "Load", questions: [need, { ...need, label: "Usual", options: [{ label: "Yes", isDefault: true, prices: { dk: 0 } }] }, { label: "Height", type: "number", min: 10, max: 100, defaultValue: 50 }] }] });
    const load = form.groups.at(-1);
    const [weight, , height] = load.elements;
    const STUCK = /"Weight".*nobody could send a quote.*state "open"/;
    const hides = (edits: unknown[]) => warned("preview_form_edit", { formId, reason: "not sold now", edits });
    weight.options[0].is_default = true; // as older configurators have it: the storefront does not go by it here
    const hidden = await hides([{ target: "element", id: weight.id, active: false }]);
    const hiddenStep = await hides([{ target: "group", id: load.id, active: false }]);
    const opened = await hides([{ target: "group", id: load.id, active: false }, { target: "element", id: weight.id, state: "open" }]);
    const ruled = (effects: unknown[]) => warned("preview_create_rule", { formId, name: "No load", order: 1, condition: { value: { type: "boolean", constant: true } }, effects });
    const byRule = await ruled([{ type: "hide", groupId: load.id }]);
    const byGoodRule = await ruled([{ type: "hide", groupId: load.id }, { type: "optional", elementId: weight.id }]);
    check("warns when a required question goes out of sight, also with its step or by a rule", () => {
      assert.match(hidden, STUCK);
      assert.match(hiddenStep, STUCK);
      assert.match(byRule, /"Weight".*stuck/);
      assert.doesNotMatch(hiddenStep + byRule, /"Usual"/, "it has a default answer, so nobody gets stuck");
      assert.doesNotMatch(opened + byGoodRule, /Weight/);
    });
    const light = weight.options[0].id;
    await saysNo([{ target: "option", id: light, visible: false }], /visible/);
    await saysNo([{ target: "option", id: light, price: { countryId: 41, price: 5 } }], /price/);
    await saysNo([{ target: "option", id: light, label: "Light" }], /Nothing to change/);
    await refused("preview_create_configurator", { name: "T", steps: [{ label: "A", questions: [{ ...need, options: [{ label: "a", price: 5 }] }] }] }, /price/);
    await saysNo([{ target: "element", id: height.id, min: 200 }], /min 200 is above max 100/);
    await saysNo([{ target: "element", id: height.id, defaultValue: "much" }], /must be a number/);
    await saysNo([{ target: "element", id: height.id, defaultValue: "" }], /must be a number/);
    await saysNo([{ target: "element", id: height.id, defaultValue: 99999 }], /outside its limits \(10 to 100\)/);
    await saysNo([{ target: "element", id: height.id, max: 40 }], /default 50 is outside/);
    await saysNo([{ target: "option", id: light, price: { countryId: 9999, amount: 5 } }], /no country 9999/);
    const number = (q: object) => ({ name: "T", steps: [{ label: "A", questions: [{ label: "Width", type: "number", min: 1, max: 9, ...q }] }] });
    await refused("preview_create_configurator", number({ min: 600, max: 200 }), /min 600 is above max 200/);
    await refused("preview_create_configurator", number({ defaultValue: "much" }), /must be a number/);
    const limits = await s.call("preview_form_edit", { formId, reason: "wider", edits: [{ target: "element", id: height.id, min: 200 }, { target: "element", id: height.id, max: 400, defaultValue: 300 }] });
    const below = await hides([{ target: "option", id: light, price: { countryId: 41, amount: -5 } }]);
    const newBelow = await warned("preview_add_configurator_steps", { formId, steps: [{ label: "A", questions: [{ ...need, options: [{ label: "Rebate", prices: { dk: -5 } }] }] }] });
    check("takes new limits and a default together, and warns about a price below zero", () => {
      assert.equal(limits.error, false, limits.text);
      assert.match(below, /less than zero/);
      assert.match(newBelow, /"Rebate"/);
    });
    await done("preview_restore", { backupId: asks.applied.data.backupId });

    // ---- settings, categories ----
    await roundTrip("changes a configurator's settings", "preview_form_settings", { formId, name: "Renamed", active: false, categoryIds: [10], imageIds: [44], translation: { da_name: "Navn" } }, () => ({ ...form.form, active: on(form.form.active), formCategories: (form.form.formCategories ?? []).map((x: any) => `#${x.id}`), images: (form.form.images ?? []).map((x: any) => `#${x.id}`) }));
    const categories = () => store["form-categories"].map((c) => [c.name, c.description, c.active, c.order, ...(isNew ? [c.translation, c.media_upload_image_id] : [])]);
    await roundTrip("changes a category", "preview_form_category", { op: "update", id: 10, name: "Gates", ...(isNew ? { translation: { de_name: "Tore" } } : {}) }, categories);
    await roundTrip("adds a category", "preview_form_category", { op: "create", name: "Sheds" }, categories);

    // ---- rule builder ----
    // The order of the effects counts, not their numbers.
    const rules = () => store.rules.map(admin.ruleTree).map((r) => ({ ...r, formula_effects: r.formula_effects.map(({ order, ...e }: any) => e) }));
    // The question that was removed came back under a new id.
    const users = form.groups.flatMap((g: any) => g.elements).find((e: any) => e.label === size.elements[0].label);
    const two = (op: string, n: string) => ({ op, children: [{ value: { type: "value", elementId: users.id } }, { value: { type: "number", constant: n } }] });
    await roundTrip("writes a rule", "preview_create_rule", { formId, name: "Big order", order: 50, condition: two("gt", "3000"), effects: [{ type: "hide", optionId: radio.options[0].id }] }, rules);
    const made = await done("preview_create_rule", { formId, name: "Big order", description: "Free delivery", order: 50, condition: two("gt", "3000"), effects: [{ type: "hide", optionId: radio.options[0].id }, { type: "message", elementId: radio.id, expression: { value: { type: "string", constant: "Free" } } }] });
    const ruleId = made.applied.data.ruleId;
    // The way the plugin points to for an option with a product: a rule does hide it.
    const shown = tenant.publicForm.groups.flatMap((g: any) => g.elements).flatMap((e: any) => e.options ?? []).find((o: any) => o.id === radio.options[1].id);
    const plain = { ...shown };
    const hideIt = await s.call("preview_create_rule", { formId, name: "Not sold now", order: 60, condition: { value: { type: "boolean", constant: true } }, effects: [{ type: "hide", optionId: shown.id }] });
    shown.products = [{ id: 1003, active: true, name: "Boxed", description: null, sku: "P-3", image: null, model_3d: null, min_quantity: 1, max_quantity: 1, price: 10, base_price: 8, cost_price: null, allow_dynamic_pricing: false, vat: 2, productProperties: {}, documentations: [] }];
    const tried = await s.call("trial_change", { confirmationToken: hideIt.data.confirmationToken });
    check("a rule hides an option that is linked to a product", () => assert.match(tried.data.differences.join(), /"Boxed".*is now hidden/));
    Object.assign(shown, plain);
    const theRule = () => admin.ruleTree(store.rules.find((r) => r.id === ruleId)!);
    const [hide, message] = theRule().formula_effects;
    const trial = async (tool: string, args: Record<string, unknown>) => {
      const p = await s.call(tool, args);
      assert.equal(p.error, false, p.text);
      const t = await s.call("trial_change", { confirmationToken: p.data.confirmationToken });
      assert.equal(t.error, false, t.text);
      return t.data.differences.join("\n");
    };
    const inTrial = [
      await trial("preview_change_rule", { formId, ruleId, condition: { value: { type: "boolean", constant: true } } }),
      await trial("preview_change_rule", { formId, ruleId, condition: { value: { type: "boolean", constant: true } }, active: false }),
      await trial("preview_form_structure", { formId, reason: "ask for the wood", addQuestions: [{ groupId: size.id, questions: [{ label: "Wood", type: "radio", options: [{ label: "Oak", prices: { dk: 100 } }] }] }], change: [{ target: "group", id: second.id, repeatable: { on: false } }] }),
    ];
    check("trial mode shows what a changed rule and a new question do", () => {
      assert.match(inTrial[0], new RegExp(`Option "${radio.options[0].label}" of .* is now hidden`));
      assert.equal(inTrial[1], "");
      assert.match(inTrial[2], /New question "Wood"/);
    });
    await roundTrip("changes a rule's condition, effects and name", "preview_change_rule", { formId, ruleId, name: "Bigger order", condition: two("gte", "5000"), addEffects: [{ type: "hide", optionId: radio.options[1].id }], removeEffectIds: [hide.id] }, rules, (r) => {
      assert.equal(theRule().formula_expression.operation, "gte");
      assert.deepEqual(theRule().formula_effects.map((e: any) => [e.type, e.form_option_id ?? null]), [["message", null], ["hide", radio.options[1].id]]);
      assert.equal(theRule().active, true);
      assert.match(r.preview.text, /gt\(value element \d+, number 3000\) → gte\(value element \d+, number 5000\)/);
    });
    // Only the meta: no part of the rule is made again.
    const effectId = theRule().formula_effects.find((e: any) => e.type === "message").id;
    await roundTrip("changes only a rule's order", "preview_change_rule", { formId, ruleId, order: 60 }, rules, () => assert.ok(theRule().formula_effects.some((e: any) => e.id === effectId)));
    await roundTrip("switches a rule off", "preview_rule_switch", { formId, ruleId, active: false, reason: "a pause for the sale" }, rules);
    await refused("preview_form_structure", { formId, reason: "no longer sold", remove: [{ target: "option", id: radio.options[0].id }] }, /still uses[\s\S]*hide the option instead/);
    const inUse = await s.call("list_backups", { formId, limit: 200 });

    state.failPath = /POST .*formula-effects/;
    const half = await make("preview_change_rule", { formId, ruleId, addEffects: [{ type: "hide", optionId: radio.options[1].id }], condition: two("lt", "1") });
    state.failPath = null;
    check("a rule that is changed only half is off, and the error says how to put it back", () => {
      assert.equal(half.applied.error, true);
      assert.match(half.applied.text, /only partly changed/);
      assert.equal(theRule().active, false);
    });
    await done("preview_restore", { backupId: /backup (\S+)\.$/.exec(half.applied.text)![1] });
    check("and that backup puts the whole rule back", () => {
      assert.equal(theRule().active, true);
      assert.equal(theRule().formula_expression.operation, "gt");
      assert.equal(theRule().formula_effects.length, 2);
    });
    await roundTrip("deletes a rule", "preview_remove_rule", { formId, ruleId }, () => rules().map((r: any) => r.name).sort());
    void message;

    const saved = () => store.saved.toSorted((a, b) => (a.name < b.name ? -1 : 1)).map((x) => ({ ...x, tree: (admin.handle({ method: "GET", path: `/dashboard/api/formula-saved-expressions/${x.id}`, query: new URLSearchParams(), body: "", contentType: "" }).data as any).data.root_expression }));
    const big = await done("preview_saved_expression", { formId, op: "create", name: "Large", expression: two("gt", "10") });
    const savedExpressionId = big.applied.data.savedExpressionId;
    const always = await done("preview_saved_expression", { formId, op: "create", name: "Always", expression: { op: "or", children: [{ value: { type: "boolean", constant: true } }, { value: { type: "boolean", constant: false } }] } });
    const withSaved = await trial("preview_create_rule", { formId, name: "Uses it", order: 70, condition: { savedExpressionId: always.applied.data.savedExpressionId }, effects: [{ type: "hide", optionId: radio.options[0].id }] });
    check("trial mode runs a rule that uses a saved expression", () => assert.match(withSaved, /is now hidden/));
    await roundTrip("changes a saved expression", "preview_saved_expression", { formId, op: "update", id: savedExpressionId, name: "Larger", expression: two("gt", "20") }, saved);
    await roundTrip("deletes a saved expression", "preview_saved_expression", { formId, op: "remove", id: savedExpressionId }, saved);

    // ---- BoM builder ----
    /** As a tree, so that new ids do not matter. */
    const parts = () => ({
      hidden: bom.bom.map((b) => [b.hide_on_pdf, b.hide_on_excel, b.hide_on_checkout, b.hide_on_email]), summary: bom.summary.map((x) => ({ ...x, rows: bom.summaryRows })),
      tables: bom.tables.map((t) => ({ ...t, columns: bom.columns.filter((c) => c.bom_table_id === t.id), groups: bom.groups.filter((g) => g.bom_table_id === t.id).map((g) => ({ ...g, rows: bom.elements.filter((e) => e.bom_group_id === g.id) })) })),
    });
    const inOrder = () => JSON.parse(JSON.stringify(parts(), (_k, v) => (Array.isArray(v) && v[0]?.order !== undefined ? v.toSorted((a, b) => a.order - b.order) : v)));
    await done("preview_bom", {
      formId, channels: { pdf: true, excel: false, checkout: false, email: false }, summaryLabel: "Total",
      addTables: [{ label: "Parts", columns: [{ field: "label", label: "Part" }, { field: "sales_price", label: "Price" }], groups: [{ label: "All", rows: [{ elementId: radio.id }, { text: "Screws" }, { subtotal: "Sum" }] }] }],
      changes: [{ op: "add", what: "summaryRow", label: "Total price", field: "sales_price" }],
    });
    const list = (await s.call("get_bom", { formId })).data;
    const table = list.tables[0];
    check("builds a parts list", () => {
      assert.deepEqual(table.groups[0].rows.map((r: any) => r.type), ["form_element", "text", "subtotal"]);
      assert.deepEqual(list.hiddenOn, ["excel", "checkout", "email"]);
      assert.equal(list.summary.rows[0].field, "sales_price");
      assert.equal(table.columns[1].multiplyByQuantity, true);
    });
    await roundTrip("changes single parts of the parts list", "preview_bom", {
      formId, channels: { pdf: true, excel: true, checkout: false, email: false },
      changes: [
        { op: "update", what: "column", id: table.columns[1].id, label: "Unit price", multiplyByQuantity: true, width: 30 },
        { op: "update", what: "row", id: table.groups[0].rows[1].id, text: "Long screws" },
        { op: "remove", what: "row", id: table.groups[0].rows[2].id },
        { op: "add", what: "column", parentId: table.id, field: "sku", label: "Item", width: 10 },
        { op: "add", what: "group", parentId: table.id, label: "Extras" },
        { op: "update", what: "summaryRow", id: list.summary.rows[0].id, label: "In total" },
      ],
    }, inOrder, () => assert.ok(bom.columns.some((c) => c.label === "Unit price" && c.field === "sales_price")));
    const now = (await s.call("get_bom", { formId })).data;
    await roundTrip("deletes a table", "preview_bom", { formId, removeTableIds: [now.tables[0].id] }, inOrder);
    await refused("preview_bom", { formId, changes: [{ op: "remove", what: "column", id: 1 }] }, /no column 1/);

    // ---- document templates ----
    const templates = () => store["document-templates"].map(({ media_upload_document_id, ...t }) => t);
    const offer = path.join(dataDir, "offer.html");
    fs.writeFileSync(offer, "<p>New offer</p>");
    await roundTrip("replaces a template's file", "preview_document_template", { op: "replace_file", id: 9, filePath: offer }, templates, () => assert.equal(store["document-templates"][0].file, "<p>New offer</p>"));
    if (isNew) {
      await roundTrip("changes a template's settings", "preview_document_template", { op: "update", id: 9, name: "Long offer", outputFormat: "docx", selectionMode: "locked", excludedFormIds: [formId], userIds: [8] }, templates, () => assert.deepEqual(store["document-templates"][0].forms, [formId]));
      await roundTrip("deletes a template with its file", "preview_document_template", { op: "remove", id: 9 }, templates);
    } else {
      await refused("preview_document_template", { op: "update", id: 9, name: "Long offer" }, /needs config-panel 1\.116\.0/);
      const gone = await done("preview_document_template", { op: "remove", id: 9 });
      const b = JSON.parse(fs.readFileSync(path.join(folder, `${gone.applied.data.backupId}.json`), "utf8"));
      check("keeps a copy of a deleted template's file, and says what it cannot put back", () => assert.equal(fs.readFileSync(b.before.file, "utf8"), "<p>Old offer</p>"));
      await refused("preview_restore", { backupId: gone.applied.data.backupId }, /cannot be put back by itself\. The backup itself is on this computer/);
    }
    if (isNew) await roundTrip("adds a template", "preview_document_template", { op: "create", name: "Offer", outputFormat: "pdf", filePath: offer, language: "en" }, templates);

    // ---- catalogue ----
    const products = () => store["admin/products"];
    if (isNew) {
      await roundTrip("changes products", "preview_sync_products", { products: [{ sku: "P-3", name: "Hinge", active: false, prices: { dk: 120 }, attributeIds: [902] }, { sku: "P-4", name: "Part 4" }] }, products);
      state.failSku = "P-6";
      const stopped = await make("preview_sync_products", { products: ["P-5", "P-6"].map((sku) => ({ sku, name: "Changed" })) });
      state.failSku = null;
      await done("preview_restore", { backupId: /backup (products\/\S+)\.$/.exec(stopped.applied.text)![1] });
      check("a run of products that stopped half way can be undone", () => assert.equal(products().find((p) => p.sku === "P-5")!.name, "Part 5"));
    } else {
      const sent = await make("preview_sync_products", { products: [{ sku: "P-3", name: "Hinge" }] });
      await refused("preview_restore", { backupId: sent.applied.data.backupId }, /older than 1\.116\.0/);
    }
    const property = await done("preview_create_property", { name: "Outdoor", slug: "outdoor", type: "boolean", values: ["true"] });
    await refused("preview_restore", { backupId: property.applied.data.backupId }, /Delete it in config-panel/);
    await roundTrip("changes a VAT rate", "preview_vat_rate", { op: "update", id: 5, name: "Moms", country: "dk", rate: 20 }, () => store.vats.map((v) => [v.name, Number(v.vat), v.country_id]));
    await roundTrip("deletes a VAT rate", "preview_vat_rate", { op: "remove", id: 5 }, () => store.vats.map((v) => [v.name, Number(v.vat), v.country_id]));
    await roundTrip("changes a discount group", "preview_discount_group", { op: "update", id: 6, name: "Resellers", priceChange: "-12%" }, () => store["discount-groups"].map((g) => [g.name, g.price_change, g.active]));
    await roundTrip("deletes a discount group", "preview_discount_group", { op: "remove", id: 6 }, () => store["discount-groups"].map((g) => [g.name, g.price_change, g.active]));

    // ---- users, pictures, appearance ----
    const people = () => store.users.map((u) => [u.name, u.username, u.email, u.level, u.active, ...(isNew ? [u.price_access] : [])]);
    await roundTrip("changes a user", "preview_user", { op: "update", id: 8, name: "Cleo C.", active: false }, people);
    await roundTrip("deletes a user", "preview_user", { op: "remove", id: 8 }, people);
    await roundTrip("adds a user", "preview_user", { op: "create", name: "New Seller", username: "new", email: "new@example.com", level: "user" }, people);
    check("a backup of a user holds no password", () => {
      const all = fs.readdirSync(path.join(folder, "users")).map((f) => fs.readFileSync(path.join(folder, "users", f), "utf8")).join("");
      assert.ok(all.includes("cleo@example.com") && !/password"/.test(all));
    });
    await roundTrip("changes the appearance, also a logo", "preview_appearance", { changes: [{ field: "primary", value: "#00aa00" }, { field: "logo", mediaIds: [45] }, { field: "title", value: "Hello" }] }, () => [...appearance.values()].map((v) => [v.value, (v.images ?? []).map((i: any) => `#${i.id}`)]).filter(([v, i]) => v || i.length));

    admin.files["/storage/gone.png"] = "";
    media.push({ id: 46, filename: "gone.png", url: "/storage/gone.png", media_folder_id: null, user_level: null }, { id: 47, filename: "secret.png", url: "/storage/door.png", media_folder_id: null, user_level: "admin" });
    const lost = await make("preview_media_delete", { ids: [44, 46] });
    check("deletes no picture when one cannot be copied first", () => {
      assert.equal(lost.applied.error, true);
      assert.match(lost.applied.text, /Nothing was changed.*Media 46 could not be copied/);
      assert.ok(media.some((m) => m.id === 44));
    });
    const deleted = await done("preview_media_delete", { ids: [44, 46], withoutCopy: true });
    const kept = JSON.parse(fs.readFileSync(path.join(folder, `${deleted.applied.data.backupId}.json`), "utf8")).before;
    check("keeps a copy of a deleted picture", () => {
      assert.equal(fs.readFileSync(kept[0].file, "utf8"), "PNG-door");
      assert.ok(!media.some((m) => m.id === 44 || m.id === 46));
    });
    const secret = await done("preview_media_delete", { ids: [47] });
    await refused("preview_restore", { backupId: secret.applied.data.backupId }, /Not everyone may see secret\.png/);
    // The mock has no file storage, so the upload itself is refused; until then it is planned as any other.
    const upload = await make("preview_media_upload", { filePath: offer });
    assert.match(upload.applied.text, /unexpected storage address/);

    // ---- drafts ----
    await s.call("start_quote");
    await s.call("add_configuration", { formId });
    const first = await s.call("save_draft", { name: "First" });
    const again = await s.call("save_draft", { name: "Second" });
    check("keeps a draft as it was before saving over it", () => {
      assert.equal(first.error, false, first.text);
      assert.equal(first.data.backupId, undefined);
      assert.match(again.data.backupId ?? again.text, /^drafts\//);
      assert.ok(fs.readFileSync(path.join(folder, `${again.data.backupId}.json`), "utf8").includes("First"));
    });

    const created = await done("preview_create_configurator", { name: "Shed", steps: [{ label: "Size", questions: [{ label: "Colour", type: "radio", options: [{ label: "Red" }] }] }] });
    await refused("preview_restore", { backupId: created.applied.data.backupId }, /delete it in config-panel/);

    // ---- a new configurator, from nothing to its first rule ----
    const saves = () => [...tenant.adminSaves.map((x: any) => x.data), ...admin.writes.filter((w) => /\/api\/form\/\d+$/.test(w.path)).map((w) => w.json)];
    const questions = (f: any) => f.groups.flatMap((g: any) => g.elements);
    const choice = (type: string) => ({ label: `Colour ${type}`, type, options: [{ label: "Red" }, { label: "Blue", isDefault: true }, { label: "Green" }] });
    const fresh = await make("preview_create_configurator", { name: "Gate", steps: [{ label: "Look", questions: [choice("radio"), choice("select"), choice("checkbox"), { label: "Width", type: "number", min: -9, max: 9, defaultValue: -2 }] }, { label: "Again", questions: [choice("radio")] }] });
    const gate = store.forms.at(-1)!;
    const standard = (e: any) => e.options.filter((o: any) => (e.type === "checkbox" ? on(o.is_default) : String(o.id) === e.default_value)).map((o: any) => o.label);
    check("a new configurator keeps its default answers", () => {
      assert.equal(fresh.applied.data.verified, true, fresh.applied.text);
      const [radio, select, checkbox, width, twin] = questions(gate.structure);
      for (const e of [radio, select, checkbox, twin]) assert.deepEqual(standard(e), ["Blue"], e.label);
      assert.equal(String(width.default_value), "-2");
      assert.ok(radio.default_value !== twin.default_value);
      assert.ok(saves().flatMap(questions).every((e: any) => e.type === "number" || !(Number(e.default_value) < 0)), "a temporary id was sent as a default");
    });
    const live = await make("preview_form_settings", { formId: gate.id, active: true });
    const hiddenAgain = await done("preview_restore", { backupId: live.applied.data.backupId });
    const liveAtOnce = await s.call("preview_create_configurator", { name: "Now", active: true, steps: [{ label: "Look", questions: [choice("radio")] }] });
    check("says what to ask before a configurator goes live, and only then", () => {
      assert.equal(live.applied.data.verified, true, live.applied.text);
      const ASK = /not yet the yes.*still examples/;
      assert.match(live.preview.data.warnings.join(" "), ASK);
      assert.match(liveAtOnce.data.warnings.join(" "), ASK);
      assert.doesNotMatch([...fresh.preview.data.warnings, ...hiddenAgain.preview.data.warnings].join(" "), ASK);
    });
    const [paint] = questions(gate.structure);
    const firstRule = await done("preview_create_rule", { formId: gate.id, name: "No green", order: 1, condition: { value: { type: "option_selected", optionId: paint.options[0].id } }, effects: [{ type: "hide", optionId: paint.options[2].id }] });
    check("a rule can be added to it at once, and is its own", () => {
      const own = store.rules.filter((r) => r.form_id === gate.id);
      assert.deepEqual(own.map((r) => r.id), [firstRule.applied.data.ruleId]);
      assert.equal(admin.ruleTree(own[0]).formula_effects[0].form_option_id, paint.options[2].id);
    });
    // Shoppers cannot open it yet, so the storefront gives neither the configurator nor its rules.
    const premium = await s.call("preview_create_rule", { formId: gate.id, name: "Blue by the width", order: 2, condition: { value: { type: "boolean", constant: true } }, effects: [{ type: "set_price", optionId: paint.options[1].id, expression: { op: "mul", children: [{ value: { type: "value", elementId: questions(gate.structure)[3].id } }, { value: { type: "number", constant: "50" } }] } }] });
    const width = { element: questions(gate.structure)[3].id, value: 3 };
    const blue = await s.call("trial_change", { confirmationToken: premium.data.confirmationToken, answers: [width] });
    const red = await s.call("trial_change", { confirmationToken: premium.data.confirmationToken, answers: [width, { element: paint.id, value: paint.options[0].id }] });
    check("a rule is tried together with those already on a configurator shoppers cannot see", () => {
      assert.equal(blue.error, false, blue.text);
      assert.match(blue.data.withChange.total, /150/, blue.text);
      const colours = (r: any) => r.data.withChange.questions[0].options.join();
      assert.match(colours(blue), /Green/);
      assert.doesNotMatch(colours(red), /Green/);
      assert.match(red.data.notes.join(), /with the rules that are on/);
    });
    const ruleList = isNew ? new RegExp(`/forms/${gate.id}/formula-constraints$`) : new RegExp(`/${gate.id}/(formula-constraint/search|constraint-usage)$`);
    state.failRead = ruleList;
    const blind = await s.call("trial_change", { confirmationToken: premium.data.confirmationToken, answers: [width] });
    state.failRead = null;
    check("says so when the rules cannot be read, instead of waiting for them", () => assert.match(blind.data.notes?.join() ?? blind.text, /Not included.*all of its rules/));
    const stepOff = await s.call("preview_form_edit", { formId: gate.id, reason: "not now", edits: [{ target: "group", id: gate.structure.groups[1].id, active: false }] });
    const without = await s.call("trial_change", { confirmationToken: stepOff.data.confirmationToken });
    check("a trial shows that a step is hidden, with its questions", () => {
      assert.match(without.data.differences?.join() ?? without.text, /"Colour radio" \(\d+\) is now hidden/);
      assert.equal(without.data.withChange.questions.filter((q: any) => q.label === "Colour radio").length, 1);
    });
    await done("preview_restore", { backupId: firstRule.applied.data.backupId });
    check("and be undone", () => assert.equal(store.rules.filter((r) => r.form_id === gate.id).length, 0));
    await roundTrip("adds a step with a default answer", "preview_add_configurator_steps", { formId, steps: [{ label: "Paint", questions: [choice("radio")] }] }, structure, () => assert.deepEqual(standard(form.groups.at(-1).elements[0]), ["Blue"]));
    await roundTrip("adds a question with a default answer", "preview_form_structure", { formId, reason: "ask for the colour", addQuestions: [{ groupId: second.id, after: 0, questions: [choice("select")] }] }, structure, () => assert.deepEqual(standard(form.groups.find((g: any) => g.id === second.id).elements[0]), ["Blue"]));
    const plan = await s.call("preview_create_configurator", { name: "Fence", steps: [{ label: "Look", questions: [choice("radio"), { label: "Posts", type: "number", min: 1, max: 9, defaultValue: 4 }] }] });
    const seen = await s.call("trial_change", { confirmationToken: plan.data.confirmationToken });
    check("the default answer already shows when it is tried", () => assert.match(JSON.stringify(seen.data.withChange?.questions.map((q: any) => q.value) ?? seen.text), /Blue.*4/));
    const bothMarked = [{ label: "Red", isDefault: true }, { label: "Blue", isDefault: true }];
    await refused("preview_create_configurator", { name: "Fence", steps: [{ label: "Look", questions: [{ label: "Colour", type: "radio", options: bothMarked }] }] }, /takes one answer.*Red, Blue/);
    await refused("preview_create_configurator", { name: "Fence", steps: [{ label: "Look", questions: [{ label: "Colour", type: "radio", defaultValue: "Red", options: [{ label: "Red" }] }] }] }, /isDefault on that option/);
    let posts = 0;
    state.onWrite = () => void (state.failPath = ++posts > 2 ? /POST \/dashboard\/api\/form\/\d+$/ : null);
    const halfPlan = await s.call("preview_create_configurator", { name: "Half", steps: [{ label: "Look", questions: [choice("radio")] }] });
    const halfMade = await s.call("apply_form_change", { confirmationToken: halfPlan.data.confirmationToken });
    Object.assign(state, { onWrite: null, failPath: null });
    check("says so when the configurator is saved and its default answer is not", () => {
      assert.equal(halfMade.error, false, halfMade.text);
      assert.deepEqual([halfMade.data.verified, halfMade.data.defaultsNotSet], [false, ["Colour radio"]]);
    });

    // ---- the backups themselves ----
    const all = await s.call("list_backups", { limit: 200 });
    check("lists every backup, newest first, and those of one configurator", () => {
      assert.equal(all.data.total, backupsOnDisk());
      const times = all.data.backups.map((b: any) => b.takenAt);
      assert.deepEqual(times, times.toSorted().reverse());
      assert.ok(inUse.data.backups.every((b: any) => b.backupId.startsWith(`form-${formId}/`)));
    });
    await refused("preview_restore", { backupId: "../../etc/passwd" }, /not a backup id/);
    if (process.platform !== "win32") check("only this user can read the backups", () => assert.equal(fs.statSync(path.join(folder, `${created.applied.data.backupId}.json`)).mode & 0o077, 0));

    // ---- where they are ----
    const elsewhere = path.join(dataDir, "own folder");
    const old = path.join(folder, `form-${formId}`, "2026-01-02T03-04-05-006Z.json");
    fs.writeFileSync(old, JSON.stringify({ formId, note: "Edit: from 1.4.5", takenAt: "2026-01-02T03:04:05.006Z", admin: JSON.parse(JSON.stringify(form)) }));
    const later = await connect({ CONFIG_PANEL_HOST: tenant.origin, CONFIG_PANEL_DATA_DIR: dataDir, CONFIG_PANEL_BACKUP_DIR: elsewhere, CONFIG_PANEL_USERNAME: MOCK_USER.email, CONFIG_PANEL_PASSWORD: MOCK_USER.password, CONFIG_PANEL_ALLOW_EDITS: "true" });
    const carried = await later.call("list_backups", { formId, limit: 200 });
    const oldOne = await later.call("preview_restore", { backupId: `form-${formId}/2026-01-02T03-04-05-006Z` });
    await later.close();
    check("carries backups of older versions over to the user's own folder, and can still put them back", () => {
      assert.ok(carried.data.folder.startsWith(elsewhere), carried.text);
      assert.equal(carried.data.backups.at(-1).what, "Edit: from 1.4.5");
      assert.equal(oldOne.error, false, oldOne.text);
    });

    fs.rmSync(folder, { recursive: true });
    fs.writeFileSync(folder, "in the way");
    let wrote = false;
    state.onWrite = () => void (wrote = true);
    for (const [tool, args] of [["preview_vat_rate", { op: "create", name: "X", country: "dk", rate: 1 }], ["preview_form_structure", { formId, reason: "a better order", move: [{ target: "group", id: size.id, after: 0 }, { target: "group", id: second.id, after: 0 }] }]] as const) {
      const p = await s.call(tool, args);
      const r = await s.call("apply_form_change", { confirmationToken: p.data.confirmationToken });
      assert.match(r.text, /Nothing was changed, because the backup could not be saved/, tool);
    }
    check("changes nothing when the backup cannot be saved", () => assert.equal(wrote, false));

    check("every preview tool was used here", () => assert.deepEqual(tools.map((t) => t.name).filter((n) => n.startsWith("preview_") && !usedTools.has(n)), []));
  } finally {
    await s.close();
    await tenant.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

const only = process.argv[2] as AdminVersion | undefined;
await Promise.all((only ? [only] : (["1.115", "1.116"] as const)).map(run));
console.log(`\n${passed} checks passed.`);
