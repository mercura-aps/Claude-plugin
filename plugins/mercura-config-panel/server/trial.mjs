// Trial mode: runs a previewed change in the storefront's own form engine on this computer, next to the live configurator,
// with the same answers, and says what differs. Nothing is saved.
import { cleanTree } from "./builders.mjs";

function trialActive(v) {
  return v === false || v === 0 || v === "0" ? 0 : 1;
}
function trialPublicForm(structure, live, ctx) {
  const now = ctx.now;
  const liveRoot = live && typeof live === "object" && live.data && live.data.groups ? live.data : live;
  const liveEls = new Map();
  const liveOpts = new Map();
  const liveGroups = new Map();
  for (const g of liveRoot?.groups ?? []) {
    liveGroups.set(Number(g.id), g);
    for (const e of g.elements ?? []) { liveEls.set(Number(e.id), e); for (const o of e.options ?? []) liveOpts.set(Number(o.id), o); }
  }
  for (const e of liveRoot?.elements ?? []) { liveEls.set(Number(e.id), e); for (const o of e.options ?? []) liveOpts.set(Number(o.id), o); }
  const anyCurrency = [...liveOpts.values()].find((o) => o.currency)?.currency ?? ctx.currency ?? null;
  const formId = ctx.formId;
  const option = (o, elId) => {
    const known = liveOpts.get(Number(o.id));
    const base = known ?? { image: null, model_3d: null, products: [], images: [], models_3d: [], documentations: [], prices: [], price: 0, base_price: 0, vat: 0, created_at: now, updated_at: now };
    const rowOf = (list) => (list ?? []).find((p) => Number(p.country_id) === ctx.countryId && (p.type ?? "sales") === "sales");
    const row = rowOf(o.prices);
    const oldRow = rowOf(base.prices);
    let price = base.price, basePrice = base.base_price, vat = base.vat;
    if (!known || Number(row?.price ?? 0) !== Number(oldRow?.price ?? 0)) {
      const p = Number(row?.price ?? 0);
      const ratio = Number(base.base_price) > 0 ? Number(base.price) / Number(base.base_price) : 1;
      basePrice = p;
      price = Math.round(p * ratio * 100) / 100;
      vat = Math.round((price - basePrice) * 100) / 100;
    }
    return {
      ...base, id: Number(o.id), active: trialActive(o.active), label: o.label ?? "", order: Number(o.order ?? 0), sub_text: o.sub_text ?? null,
      is_default: Boolean(o.is_default), allow_quantity: Boolean(o.allow_quantity), min_quantity: o.min_quantity ?? null, max_quantity: o.max_quantity ?? null,
      allow_dynamic_pricing: Boolean(o.allow_dynamic_pricing), extra_fields: o.extra_fields ?? null, translation: o.translation ?? null, form_element_id: elId,
      prices: (o.prices ?? []).map((p, i) => ({ id: p.id ?? -(Number(Math.abs(o.id)) * 10 + i), priceable_id: Number(o.id), priceable_type: "App\\Models\\FormOption", type: p.type ?? "sales", price: Number(p.price ?? 0), vat_id: p.vat_id ?? null, country_id: p.country_id, created_at: now, updated_at: now })),
      currency: base.currency ?? anyCurrency, price, base_price: basePrice, vat
    };
  };
  const element = (e, groupId) => {
    const base = liveEls.get(Number(e.id)) ?? { image: null, model_3d: null, is_attribute_element: false, attributes: [], created_at: now, updated_at: now };
    return {
      ...base, id: Number(e.id), label: e.label ?? "", active: trialActive(e.active), placeholder: e.placeholder ?? null, state: e.state ?? "open",
      min: e.min ?? null, max: e.max ?? null, step: e.step == null || e.step === "" ? null : Number(e.step), order: Number(e.order ?? 0), type: e.type,
      format: e.format ?? null, default_value: e.default_value ?? null, sub_text: e.sub_text ?? null, translation: e.translation ?? null,
      price_type: e.price_type ?? "none", dynamic_product_operator: e.dynamic_product_operator ?? null, multiplier: e.multiplier ?? null,
      extra_fields: e.extra_fields ?? null, form_id: formId, form_group_id: groupId, options: (e.options ?? []).map((o) => option(o, Number(e.id)))
    };
  };
  const group = (g) => {
    const base = liveGroups.get(Number(g.id)) ?? { image: null, images: [], created_at: now, updated_at: now };
    return {
      ...base, id: Number(g.id), active: trialActive(g.active), label: g.label ?? "", translation: g.translation ?? null, order: Number(g.order ?? 0),
      type: g.type ?? "default", is_repeatable: Boolean(g.is_repeatable), min_instances: g.min_instances ?? 0, max_instances: g.max_instances ?? null,
      description: g.description ?? null, data: g.data ?? null, extra_fields: g.extra_fields ?? null, form_id: formId,
      elements: (g.elements ?? []).map((e) => element(e, Number(g.id)))
    };
  };
  const form = liveRoot?.form ?? ctx.formMeta ?? {
    id: formId, active: 1, order: 0, created_by: 1, name: ctx.newFormName ?? "New configurator", description: null, translation: null, layout_type: "default",
    price_calculation_strategy: "Standard", url: null, extra_fields: null, form_category_id: null, thumbnail: null, created_at: now, updated_at: now, deleted_at: null,
    images: [], formCategories: [], documentations: []
  };
  const body = { form, elements: (structure.elements ?? []).map((e) => element(e, null)), groups: (structure.groups ?? []).map(group) };
  return live && live.data && live.data.groups ? { ...live, data: body } : body;
}
function trialExpr(node, ctx, order = 0) {
  const v = node.formula_value;
  const constant = !v ? null : v.constant == null ? null : v.type === "number" ? Number(v.constant) : v.type === "boolean" ? v.constant === true || v.constant === "true" || v.constant === "1" : String(v.constant);
  return {
    id: ctx.next(), name: null, description: null, operation: node.operation ?? null, form_group_id: node.form_group_id ?? null, form_id: ctx.formId, order, created_at: ctx.now, updated_at: ctx.now,
    formula_value: v ? { id: ctx.next(), type: v.type, constant, form_element_id: v.form_element_id ?? null, form_option_id: v.form_option_id ?? null, user_id: v.user_id ?? null, country_id: v.country_id ?? null, product_property_id: v.product_property_id ?? null, product_queryable: null, created_at: ctx.now, updated_at: ctx.now } : null,
    children: (node.children ?? []).map((c, i) => trialExpr(c, ctx, i))
  };
}
function trialRule(rule, ctx) {
  const expr = rule.condition ? trialExpr(rule.condition, ctx) : null;
  return {
    id: ctx.next(), active: rule.active === false ? 0 : 1, name: rule.name, description: rule.description ?? null, order: Number(rule.order ?? 0), form_id: ctx.formId,
    formula_expression_id: expr?.id ?? null, created_at: ctx.now, updated_at: ctx.now, formula_expression: expr,
    formula_effects: rule.effects.map((e, i) => {
      const ex = e.expression ? trialExpr(e.expression, ctx) : null;
      return { id: ctx.next(), type: e.type, name: null, description: null, formula_expression_id: ex?.id ?? null, form_group_id: e.form_group_id ?? null, form_element_id: e.form_element_id ?? null, form_option_id: e.form_option_id ?? null, created_at: ctx.now, updated_at: ctx.now, order: i, product_queryable: null, formula_expression: ex };
    })
  };
}
function trialView(view) {
  const els = new Map();
  for (const s of view.sections ?? []) for (const e of s.elements ?? []) els.set(e.id, { ...e, group: s.label, hidden: Boolean(e.hidden || s.hidden) });
  return els;
}
function trialDiff(live, trial) {
  const out = [];
  const a = trialView(live), b = trialView(trial);
  const name = (e) => `"${e.label}" (${e.id})`;
  const val = (e) => (Array.isArray(e.value) ? e.value.map((v) => v.label + (v.quantity ? ` ×${v.quantity}` : "")).join(", ") || "nothing" : e.value ?? "empty");
  for (const [id, e] of b) {
    const o = a.get(id);
    if (!o) { out.push(`New question ${name(e)} in "${e.group}"${e.hidden ? " (hidden by the rules)" : ""}${e.required ? ", required" : ""}`); continue; }
    if (o.label !== e.label) out.push(`Question ${o.id}: label "${o.label}" → "${e.label}"`);
    if (Boolean(o.hidden) !== Boolean(e.hidden)) out.push(`${name(e)} is now ${e.hidden ? "hidden" : "shown"}`);
    if (Boolean(o.required) !== Boolean(e.required)) out.push(`${name(e)} is now ${e.required ? "required" : "optional"}`);
    if (Boolean(o.readonly) !== Boolean(e.readonly)) out.push(`${name(e)} is now ${e.readonly ? "read-only (set by the rules)" : "editable"}`);
    if (val(o) !== val(e)) out.push(`${name(e)} value: ${val(o)} → ${val(e)}`);
    const ao = new Map((o.options ?? []).map((x) => [x.id, x]));
    for (const x of e.options ?? []) {
      const y = ao.get(x.id);
      if (!y) { out.push(`New option "${x.label}" on ${name(e)}${x.price ? `, price ${x.price}` : ""}`); continue; }
      if (y.label !== x.label) out.push(`Option ${x.id} of ${name(e)}: "${y.label}" → "${x.label}"`);
      if (Boolean(y.hidden) !== Boolean(x.hidden)) out.push(`Option "${x.label}" of ${name(e)} is now ${x.hidden ? "hidden" : "shown"}`);
      if ((y.price ?? 0) !== (x.price ?? 0)) out.push(`Option "${x.label}" price: ${y.price ?? 0} → ${x.price ?? 0}`);
    }
    for (const y of o.options ?? []) if (!(e.options ?? []).some((x) => x.id === y.id)) out.push(`Option "${y.label}" of ${name(e)} is gone`);
  }
  for (const [id, o] of a) if (!b.has(id)) out.push(`Question ${name(o)} is gone`);
  const t = (v) => v.total?.formatted ?? "n/a";
  if (t(live) !== t(trial)) out.push(`Total: ${t(live)} → ${t(trial)}`);
  const mr = (v) => (v.missingRequired ?? []).map((m) => m.label).join(", ") || "none";
  if (mr(live) !== mr(trial)) out.push(`Still to answer: ${mr(live)} → ${mr(trial)}`);
  const msgs = (v) => new Set((v.messages ?? []).map((m) => `${m.type}: ${m.message}`));
  const ma = msgs(live), mb = msgs(trial);
  for (const m of mb) if (!ma.has(m)) out.push(`New message ${m}`);
  for (const m of ma) if (!mb.has(m)) out.push(`Message gone: ${m}`);
  return out;
}
function trialCompact(view) {
  return {
    total: view.total?.formatted ?? null,
    stillToAnswer: (view.missingRequired ?? []).map((m) => m.label),
    messages: view.messages,
    questions: (view.sections ?? []).flatMap((s) => (s.elements ?? []).filter((e) => !e.hidden && !s.hidden).map((e) => ({
      id: e.id, group: s.label, label: e.label, ...(e.required ? { required: true } : {}), ...(e.readonly ? { readonly: true } : {}),
      value: Array.isArray(e.value) ? e.value.map((v) => v.label) : e.value, ...(e.options ? { options: e.options.filter((o) => !o.hidden).map((o) => o.label + (o.price ? ` (${o.price})` : "")) } : {})
    })))
  };
}
async function runTrialSide(q, formId, answers, opts) {
  try {
    await q.start({ country: opts.country, language: opts.language });
    const configId = await q.addConfiguration(formId);
    const notes = [];
    for (const ans of answers ?? []) {
      try { for (const n of await q.setAnswers(configId, [ans])) if (n !== "Nothing changed.") notes.push(n); }
      catch (error) { notes.push(`Answer for "${ans.element}" not applied: ${error.message}`); }
    }
    return { view: q.describe(configId, { includeHidden: true, maxOptions: 300 }), notes };
  } finally {
    await q.discard().catch(() => {});
  }
}
var trialSeq = 0;
/** `engine`: what the server shares: newQuote (a quote in the form engine), overrides (answers given instead of config-panel's), toPostableForm, emptyBom. */
export async function runTrial(sessions, admin, a, { newQuote, overrides: gatewayOverrides, toPostableForm, emptyBom }) {
  const p = admin.peek(a.confirmationToken);
  if (!p) throw new Error("Unknown or expired confirmation token. Preview the change again.");
  if (!p.trial) throw new Error("This kind of change cannot be tried locally. Trial mode covers configurator structure (questions, options, prices, visibility, required) and rules; for the rest, use a sandbox config-panel.");
  const t = p.trial;
  const isNew = Boolean(t.newForm);
  const realId = isNew ? null : t.formId;
  const countriesRaw = await sessions.json("GET", "/api/localization/countries").catch(() => null);
  const countries = Array.isArray(countriesRaw) ? countriesRaw : countriesRaw?.data ?? [];
  let seq = -1000000;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  trialSeq += 1;
  const stamp = (Date.now() % 1e5) * 10 + (trialSeq % 10);
  const liveId = 910000000 + stamp;
  const trialId = 920000000 + stamp;
  const ctxFor = (url, formId) => {
    const slug = (url.searchParams.get("country") ?? a.country ?? countries[0]?.slug ?? "").toLowerCase();
    const c = countries.find((x) => String(x.slug).toLowerCase() === slug) ?? countries[0];
    return { formId, now, next: () => --seq, countryId: Number(c?.id), currency: c?.currency ?? null, newFormName: t.newForm?.name };
  };
  const real = async (suffix, url) => (realId == null ? null : sessions.json("GET", `/api/form/${realId}${suffix}${url.search}`).catch(() => null));
  // An inactive configurator is not served by the storefront: build its storefront data from the stored one instead.
  let stored = null;
  let usedStored = false;
  const storedAsPublic = async (url, id) => {
    stored ??= await sessions.json("GET", `/dashboard/api/form/${realId}`);
    usedStored = true;
    const meta = stored?.form ?? {};
    const formMeta = {
      ...meta, id, active: 1, created_by: Number(meta.created_by ?? 1), name: String(meta.name ?? ""), layout_type: meta.layout_type ?? "default",
      price_calculation_strategy: meta.price_calculation_strategy ?? "Standard", url: meta.url ?? null, thumbnail: meta.thumbnail ?? null,
      images: [], formCategories: [], documentations: [], deleted_at: null
    };
    return trialPublicForm(toPostableForm(stored), null, { ...ctxFor(url, id), formMeta });
  };
  const liveOrStored = async (url, id) => (await real("", url)) ?? (realId != null ? await storedAsPublic(url, id) : null);
  const unwrapRules = (got) => (Array.isArray(got) ? got : Array.isArray(got?.data) ? got.data : []);
  const withFormId = (body, id) => {
    if (!body) return body;
    const root = body.data && body.data.groups ? body.data : body;
    root.form = { ...(root.form ?? {}), id };
    for (const g of root.groups ?? []) { g.form_id = id; for (const e of g.elements ?? []) e.form_id = id; }
    for (const e of root.elements ?? []) e.form_id = id;
    return body;
  };
  let switchedOn = null;
  if (t.switchRule?.active) {
    const body = await sessions.json("GET", `/dashboard/api/formula-constraints/${t.switchRule.id}`);
    switchedOn = { ...(body?.data ?? body), active: 1 };
  }
  /** The storefront gets a saved expression as the tree it stands for. */
  const expand = async (node) => {
    if (!node) return null;
    if (!node.used_formula_saved_expression_id) return { ...node, children: await Promise.all((node.children ?? []).map(expand)) };
    const r = await sessions.json("GET", `/dashboard/api/formula-saved-expressions/${node.used_formula_saved_expression_id}`);
    const tree = (r?.data ?? r)?.root_expression;
    if (!tree) throw new Error(`Saved expression ${node.used_formula_saved_expression_id} could not be read, so the rule cannot be tried.`);
    return expand(cleanTree(tree));
  };
  const effectsFor = (list) => Promise.all(list.map(async (e) => ({ ...e, expression: await expand(e.expression) })));
  let ruleAfter = t.addRule ? { ...t.addRule, condition: await expand(t.addRule.condition), effects: await effectsFor(t.addRule.effects) } : null;
  if (t.changeRule) {
    // The rule as it will be: what is not changed is what is stored.
    const c = t.changeRule;
    const body = await sessions.json("GET", `/dashboard/api/formula-constraints/${c.id}`);
    const stored = body?.data ?? body;
    const kept = [...(stored.formula_effects ?? [])].sort((x, y) => Number(x.order ?? 0) - Number(y.order ?? 0)).filter((e) => !c.removed.includes(Number(e.id))).map((e) => ({ type: e.type, form_group_id: e.form_group_id, form_element_id: e.form_element_id, form_option_id: e.form_option_id, expression: cleanTree(e.formula_expression) }));
    ruleAfter = { ...c, condition: await expand(c.condition === undefined ? cleanTree(stored.formula_expression) : c.condition), effects: await effectsFor([...kept, ...c.add]) };
  }
  /** Rules of an inactive configurator, which the storefront does not serve either: read from config-panel and built like a previewed one. */
  let storedRules = null;
  const notRead = [];
  const readRules = async () => {
    const on = (await admin.listRules(realId)).filter((r) => trialActive(r.active));
    const out = [];
    for (let i = 0; i < on.length; i += 8) {
      out.push(...await Promise.all(on.slice(i, i + 8).map(async ({ id, name }) => {
        try {
          const body = await sessions.json("GET", `/dashboard/api/formula-constraints/${id}`);
          const rule = body?.data ?? body;
          const effects = [...(rule.formula_effects ?? [])].sort((x, y) => Number(x.order ?? 0) - Number(y.order ?? 0));
          // What only config-panel's rule builder can make cannot be built here.
          if (effects.some((e) => e.product_queryable || e.product_queryable_id)) throw new Error("product query");
          return { ...rule, condition: await expand(cleanTree(rule.formula_expression)), effects: await effectsFor(effects.map((e) => ({ ...e, expression: cleanTree(e.formula_expression) }))) };
        } catch {
          notRead.push(name ?? `rule ${id}`);
          return null;
        }
      })));
    }
    return out.filter(Boolean);
  };
  const rulesOf = async (url, id) => {
    const served = await real("/formula-constraints", url);
    if (served || isNew) return unwrapRules(served);
    storedRules ??= readRules().catch(() => (notRead.push("all of its rules"), []));
    return (await storedRules).map((rule) => ({ ...trialRule(rule, ctxFor(url, id)), id: Number(rule.id) }));
  };
  const changeRules = (rules, url, id) => {
    let out = rules.map((r) => ({ ...r, form_id: id }));
    if (t.removeRuleIds) out = out.filter((r) => !t.removeRuleIds.includes(Number(r.id)));
    if (t.switchRule) {
      out = out.filter((r) => Number(r.id) !== t.switchRule.id);
      if (switchedOn) out.push({ ...switchedOn, form_id: id });
    }
    if (t.changeRule) out = out.filter((r) => Number(r.id) !== t.changeRule.id);
    if (ruleAfter && ruleAfter.active !== false) out.push(trialRule(ruleAfter, ctxFor(url, id)));
    return out.sort((x, y) => Number(x.order ?? 0) - Number(y.order ?? 0));
  };
  const overrides = new Map();
  const side = (id, changed) => {
    overrides.set(`/api/form/${id}`, async (url) => {
      const live = await liveOrStored(url, id);
      if (!changed || !t.structure) return withFormId(live ?? { form: null, elements: [], groups: [] }, id);
      return withFormId(trialPublicForm(structuredClone(t.structure), live, ctxFor(url, id)), id);
    });
    overrides.set(`/api/form/${id}/formula-constraints`, async (url) => {
      const rules = await rulesOf(url, id);
      return changed ? changeRules(rules, url, id) : rules.map((r) => ({ ...r, form_id: id }));
    });
    overrides.set(`/api/form/${id}/queries`, async (url) => (await real("/queries", url)) ?? { formula_values: [], formula_effects: [] });
    overrides.set(`/api/form/${id}/product-properties/usage`, async (url) => (await real("/product-properties/usage", url)) ?? { properties: [] });
    overrides.set(`/api/form/${id}/bom`, async (url) => (await real("/bom", url)) ?? { data: emptyBom });
  };
  if (!isNew) side(liveId, false);
  side(trialId, true);
  const opts = { country: a.country, language: a.language };
  for (const [k, v] of overrides) gatewayOverrides.set(k, v);
  let live = null;
  let trial;
  try {
    if (!isNew) live = await runTrialSide(newQuote(), liveId, a.answers, opts);
    trial = await runTrialSide(newQuote(), trialId, a.answers, opts);
  } finally {
    for (const k of overrides.keys()) gatewayOverrides.delete(k);
  }
  for (const v of [live?.view, trial.view]) if (v?.form) v.form.id = realId;
  return {
    tried: p.summary,
    savedNothing: true,
    answers: a.answers ?? [],
    differences: live ? trialDiff(live.view, trial.view) : ["(a new configurator: there is no live version to compare with)"],
    withChange: trialCompact(trial.view),
    notes: [
      ...(usedStored ? ["The configurator is inactive, so the storefront does not serve it: both runs were built from config-panel's stored version, with the rules that are on."] : []),
      ...(notRead.length ? [`Not included, because they could not be read or use a product query: ${notRead.join(", ")}.`] : []),
      ...(live?.notes ?? []).map((n) => `Live: ${n}`), ...trial.notes.map((n) => `With the change: ${n}`)
    ],
    caveats: [
      "Run in the storefront's own form engine on this computer, with the same answers on the live configurator and on the changed one.",
      "Not covered: config-panel's own checks when a quote is submitted, and products, catalogue, VAT or appearance changes.",
      ...(t.structure ? ["Changed option prices are shown with the configurator's VAT ratio; the exact VAT is set by config-panel."] : [])
    ],
    next: "Show the differences to the user. If they are happy, apply with apply_form_change and the same token."
  };
}
