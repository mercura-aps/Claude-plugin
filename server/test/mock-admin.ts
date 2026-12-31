// The admin half of the mock config-panel, in two versions: "1.116" (the JSON admin API; what Backpack had is gone) and
// "1.115" (Backpack; the new addresses are not there). Only the addresses the plugin uses. Every write is kept in `writes`,
// and every request to an address that version does not have in `lost`.
export type AdminVersion = "1.115" | "1.116";
type Rec = Record<string, any>;
export type Reply = { status: number; data: unknown; headers?: Record<string, string> };
export type AdminRequest = { method: string; path: string; query: URLSearchParams; body: string; contentType: string };

const PAGE = `<!DOCTYPE html><html><head><meta name="csrf-token" content="csrf-123"></head><body><div id="dashboard-app"></div></body></html>`;

/** resource → its rules, as config-panel's services check them; a field not named here is dropped, as Laravel does. */
const RESOURCES: Record<string, { entity: string; required: string[]; fields: string[]; check?: (r: Rec, all: Rec[]) => string | null }> = {
  vats: { entity: "vat", required: ["name", "vat", "country_id"], fields: ["name", "vat", "description", "country_id"] },
  "discount-groups": { entity: "discount-group", required: ["active", "name", "price_change"], fields: ["active", "name", "price_change", "description"] },
  users: {
    entity: "user", required: ["active", "name", "username", "email", "level", "price_access"],
    fields: ["active", "name", "username", "email", "password", "level", "price_access", "language_id", "discount_group_id", "user_group_id"],
    check: (r) => ("language_id" in r && !Number.isInteger(r.language_id) ? "The language id field is required." : null),
  },
  "document-templates": {
    entity: "document-template", required: ["name", "output_format", "selection_mode", "language_id", "media_upload_document_id"],
    fields: ["name", "output_format", "output_filename", "selection_mode", "language_id", "media_upload_document_id", "users", "forms"],
  },
  "form-categories": { entity: "form-category", required: ["name"], fields: ["active", "name", "description", "order", "form_super_category_id", "media_upload_image_id", "translation"] },
  forms: { entity: "form", required: ["name"], fields: ["active", "name", "description", "order"] },
  "admin/product-properties": {
    entity: "product-property", required: ["name", "slug", "type"], fields: ["active", "name", "slug", "type", "description", "attributes"],
    check: (r) => (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug) ? null : "The field 'slug' must be a valid slug."),
  },
  "admin/products": {
    entity: "product", required: ["name", "sku", "min_quantity", "max_quantity"],
    fields: ["active", "name", "description", "sku", "min_quantity", "max_quantity", "sales_prices", "cost_prices", "product_property_attribute_ids"],
    check: (r, all) =>
      all.some((x) => x.id !== r.id && x.sku.toLowerCase() === r.sku.toLowerCase()) ? "The sku has already been taken."
        : (r.sales_prices ?? []).some((p: Rec) => Math.abs(p.price) > 99999999.99) ? "The sales price must be between -99999999.99 and 99999999.99." : null,
  },
};
const ENTITIES = Object.fromEntries(Object.entries(RESOURCES).map(([resource, r]) => [r.entity, resource]));

const attributeIds = [901, 902, 903];
/** What config-panel gives for a configurator that was just made: every column, empty where nothing was sent. */
const FORM_COLUMNS: Rec = {
  description: null, translation: null, layout_type: "default", price_calculation_strategy: "Standard", url: null, extra_fields: null, form_category_id: null, thumbnail: null,
  created_by: 7, created_at: "2026-12-01T10:00:00.000000Z", updated_at: "2026-12-01T10:00:00.000000Z", deleted_at: null, images: [], formCategories: [], documentations: [],
};
const price = (country_id: number, p: number, vat_id: number | null) => ({ country_id, price: p, vat_id });

export function mockAdmin(version: AdminVersion, formId: number) {
  const store: Record<string, Rec[]> = {
    vats: [{ id: 5, name: "Moms", vat: 25, description: "Standard", country_id: 41 }],
    "discount-groups": [{ id: 6, active: true, name: "Dealers", price_change: "-10%", description: "All dealers" }],
    users: [
      { id: 7, active: true, name: "Sam Seller", username: "sam", email: "seller@example.com", level: "admin", price_access: "inherit", language_id: 1, discount_group_id: null },
      { id: 8, active: true, name: "Cleo Customer", username: "cleo", email: "cleo@example.com", level: "customer", price_access: "cannot_see_prices", language_id: 1, discount_group_id: 6 },
    ],
    "document-templates": [{ id: 9, name: "Old offer", output_format: "pdf", output_filename: null, selection_mode: "selected", language_id: 1, media_upload_document_id: 1, users: [], forms: [], file: "<p>Old offer</p>" }],
    "form-categories": [{ id: 10, active: true, name: "Doors", description: "All doors", order: 3, form_super_category_id: null, media_upload_image_id: 44, translation: { da_name: "Døre" } }],
    forms: [],
    saved: [],
    quotes: [{ id: 4001, status: 2, name: "Grace Hopper", email: "grace@example.com", project_name: "Harbour", conf_total: 1250, vat_total: 250, created_at: "2026-11-02T10:00:00Z" }],
    "admin/product-properties": [],
    // More than one page of 100, so that a list read in part shows.
    "admin/products": Array.from({ length: 130 }, (_, i) => ({
      id: 1000 + i, active: true, name: `Part ${i}`, description: null, sku: `P-${i}`, min_quantity: 1, max_quantity: 5,
      sales_prices: [price(41, 100, 5), price(2, 80, null)], cost_prices: [{ country_id: 41, price: 40 }], product_property_attribute_ids: [901],
    })),
    // The rule no question, step or option refers to is only in the list.
    rules: Array.from({ length: 12 }, (_, i) => ({ id: 300 + i, form_id: formId, active: true, name: `Rule ${i}`, order: i })),
  };
  const media: Rec[] = [{ id: 44, filename: "door.png", url: "/storage/door.png", media_folder_id: null, mime_type: "image/png", user_level: null }];
  const files: Record<string, string> = { "/storage/door.png": "PNG-door" };
  /** The parts of rules and saved expressions, flat as config-panel keeps them. */
  const parts: { expressions: Rec[]; effects: Rec[] } = { expressions: [], effects: [] };
  /** The bill of materials, flat as config-panel exports it. */
  const bom: Record<string, Rec[]> = { bom: [], tables: [], columns: [], groups: [], elements: [], summary: [], summaryRows: [] };
  const writes: Array<{ method: string; path: string; json: Rec }> = [];
  const lost: string[] = [];
  let next = 5000;
  /** failSku: makes the next product save of this SKU fail. failPath: the same for a write to this address, failRead: for a read. dropSaves: a configurator's
   *  save is answered but not kept. onWrite: called before any write. */
  const state = { failSku: null as string | null, dropSaves: false, failPath: null as RegExp | null, failRead: null as RegExp | null, onWrite: null as (() => void) | null };

  const OWNERS = ["formula_constraint_id", "formula_effect_id", "formula_saved_expression_id"];
  const tree = (e: Rec): Rec => ({ ...e, formula_value: e.formula_value ?? null, children: parts.expressions.filter((x) => x.parent_id === e.id).sort((a, b) => a.order - b.order).map(tree) });
  const root = (owner: string, id: number) => { const e = parts.expressions.find((x) => x[owner] === id); return e ? tree(e) : null; };
  const drop = (id: number) => { parts.expressions.filter((x) => x.parent_id === id).forEach((x) => drop(x.id)); parts.expressions = parts.expressions.filter((x) => x.id !== id); };
  const dropEffect = (id: number) => { const e = root("formula_effect_id", id); if (e) drop(e.id); parts.effects = parts.effects.filter((x) => x.id !== id); };
  const ruleTree = (rule: Rec): Rec => ({ ...rule, formula_expression: root("formula_constraint_id", rule.id), formula_effects: parts.effects.filter((e) => e.formula_constraint_id === rule.id).sort((a, b) => a.order - b.order).map((e) => ({ ...e, formula_expression: root("formula_effect_id", e.id) })) });
  /** Ids of the nodes rules use, by kind: what config-panel's foreign keys protect. */
  const used = () => {
    const ids = { group: new Set<number>(), element: new Set<number>(), option: new Set<number>() };
    for (const x of [...parts.effects, ...parts.expressions.map((e) => e.formula_value ?? {})]) for (const kind of ["group", "element", "option"] as const) if (x[`form_${kind}_id`]) ids[kind].add(x[`form_${kind}_id`]);
    return ids;
  };

  /** The rule and BoM builders' addresses, the same in both versions. */
  function builders(r: AdminRequest): Reply | null {
    const p = r.path.replace("/dashboard/api/", "");
    const json: Rec = r.body && r.method !== "GET" && r.contentType.includes("json") ? JSON.parse(r.body) : {};
    const write = () => void writes.push({ method: r.method, path: r.path, json });
    const id = Number(/\/(\d+)$/.exec(p)?.[1] ?? 0);
    if (p === "formula-expressions" && r.method === "POST") {
      write();
      const owner = OWNERS.find((o) => json[o]);
      if (owner && parts.expressions.some((e) => e[owner] === json[owner])) return refuse("There is a root expression already.");
      parts.expressions.push({ ...json, id: next++ });
      return ok({ data: { id: parts.expressions.at(-1)!.id } }, 201);
    }
    if (p === "formula-values" && r.method === "POST") {
      write();
      const e = parts.expressions.find((x) => x.id === json.formula_expression_id);
      if (!e) return refuse("The expression does not exist.");
      e.formula_value = { id: next++, ...json };
      return ok({ data: { id: e.formula_value.id } }, 201);
    }
    if (p === "formula-effects" && r.method === "POST") {
      write();
      if (parts.effects.some((e) => e.formula_constraint_id === json.formula_constraint_id && e.order === json.order)) return refuse("The order has already been taken.");
      parts.effects.push({ ...json, id: next++ });
      return ok({ data: { id: parts.effects.at(-1)!.id } }, 201);
    }
    if (/^formula-(expressions|effects)\/\d+$/.test(p) && r.method === "DELETE") {
      write();
      if (p.includes("effects")) dropEffect(id);
      else drop(id);
      return { status: 204, data: "" };
    }
    if (/^formula-constraints\/\d+$/.test(p)) {
      const rule = store.rules.find((x) => x.id === id);
      if (!rule) return { status: 404, data: { message: "Not found." } };
      if (r.method === "GET") return ok({ data: ruleTree(rule) });
      write();
      ruleTree(rule).formula_effects.forEach((e: Rec) => dropEffect(e.id));
      const e = root("formula_constraint_id", id);
      if (e) drop(e.id);
      store.rules.splice(store.rules.indexOf(rule), 1);
      return { status: 204, data: "" };
    }
    if (p === "formula-saved-expressions") {
      if (r.method === "GET") return ok({ data: store.saved });
      write();
      store.saved.push({ id: next++, name: json.name, description: json.description ?? null, form_id: json.form_id });
      return ok({ data: store.saved.at(-1) }, 201);
    }
    if (/^formula-saved-expressions\/\d+$/.test(p)) {
      const x = store.saved.find((e) => e.id === id);
      if (!x) return { status: 404, data: { message: "Not found." } };
      if (r.method === "GET") return ok({ data: { ...x, root_expression: root("formula_saved_expression_id", id) } });
      write();
      if (r.method === "PUT") return ok({ data: Object.assign(x, json) });
      const e = root("formula_saved_expression_id", id);
      if (e) drop(e.id);
      store.saved.splice(store.saved.indexOf(x), 1);
      return { status: 204, data: "" };
    }

    // ---- bill of materials ----
    if (r.path === `/dashboard/form/${formId}/export-table`) return ok({ bom: bom.bom, bom_tables: bom.tables, bom_columns: bom.columns, bom_groups: bom.groups, bom_elements: bom.elements, bom_summary: bom.summary, bom_summary_rows: bom.summaryRows });
    const hiddenOn = { hide_on_pdf: true, hide_on_excel: true, hide_on_checkout: true, hide_on_email: true };
    if (p === `form/${formId}/bom` && r.method === "GET") {
      if (!bom.bom.length) bom.bom.push({ id: next++, ...hiddenOn });
      return ok({ data: bom.bom[0] });
    }
    if (p.startsWith(`form/${formId}/bom/`) && r.method === "PUT") { write(); return ok({ data: Object.assign(bom.bom[0], json) }); }
    if (/^bom\/\d+\/summary$/.test(p) && r.method === "GET") {
      if (!bom.summary.length) bom.summary.push({ id: next++, label: "Summary" });
      return ok({ data: bom.summary[0] });
    }
    if (/^bom\/\d+\/summary\/\d+$/.test(p) && r.method === "PUT") { write(); return ok({ data: Object.assign(bom.summary[0], json) }); }
    const m = /^(bom|bom-table|bom-group|bom-summary)\/(\d+)\/(table|column|group|element|row)(?:\/(\d+))?$/.exec(p);
    if (!m) return null;
    const list = { table: "tables", column: "columns", group: "groups", element: "elements", row: "summaryRows" }[m[3]]!;
    const owner = { bom: "bom_id", "bom-table": "bom_table_id", "bom-group": "bom_group_id", "bom-summary": "bom_summary_id" }[m[1]]!;
    write();
    if (r.method === "POST") {
      if (m[3] === "row" ? !json.column_name || !json.label : m[3] === "column" ? !json.field || !json.label : m[3] === "element" ? !json.type : !json.label) return refuse("A field is required.");
      bom[list].push({ ...(m[3] === "column" ? { hide_if_empty: false } : {}), ...json, id: next++, [owner]: Number(m[2]) });
      return ok({ data: bom[list].at(-1) }, 201);
    }
    const row = bom[list].find((x) => x.id === Number(m[4]) && x[owner] === Number(m[2]));
    if (!row) return { status: 404, data: { message: "Not found." } };
    if (json.multiply_by_quantity && !["sales_price", "cost_price", "property"].includes(json.field)) return refuse("The multiply by quantity field must be declined.");
    if (r.method === "PUT") return ok({ data: Object.assign(row, json) });
    bom[list].splice(bom[list].indexOf(row), 1);
    if (m[3] === "table") {
      const gone = new Set(bom.groups.filter((g) => g.bom_table_id === row.id).map((g) => g.id));
      bom.columns = bom.columns.filter((x) => x.bom_table_id !== row.id);
      bom.groups = bom.groups.filter((x) => !gone.has(x.id));
      bom.elements = bom.elements.filter((x) => !gone.has(x.bom_group_id));
    }
    if (m[3] === "group") bom.elements = bom.elements.filter((x) => x.bom_group_id !== row.id);
    return { status: 204, data: "" };
  }

  const ok = (data: unknown, status = 200): Reply => ({ status, data });
  const refuse = (message: string): Reply => ({ status: 422, data: { message, errors: { field: [message] } } });
  const gone = (r: AdminRequest): Reply => {
    lost.push(`${r.method} ${r.path}`);
    if (version === "1.115") return { status: 404, data: { message: "Not found." } };
    return r.method === "GET" ? { status: 200, data: PAGE } : { status: 405, data: { message: `The ${r.method} method is not supported for route ${r.path.slice(1)}.` } };
  };
  const page = (rows: Rec[], q: URLSearchParams): Reply => {
    const per = Number(q.get("per_page") ?? 10);
    if (![10, 25, 50, 100].includes(per)) return refuse("The selected per page is invalid.");
    const n = Number(q.get("page") ?? 1);
    const s = q.get("search")?.toLowerCase();
    const hits = rows.filter((x) => !s || `${x.name} ${x.sku} ${x.email}`.toLowerCase().includes(s) || String(x.id) === s).sort((a, b) => (q.get("direction") === "asc" ? a.id - b.id : b.id - a.id));
    return ok({ data: hits.slice((n - 1) * per, n * per), current_page: n, last_page: Math.max(1, Math.ceil(hits.length / per)), per_page: per, total: hits.length });
  };
  const save = (resource: string, input: Rec, was: Rec | null): Rec | string => {
    const rule = RESOURCES[resource];
    const given = Object.fromEntries(Object.entries(input).filter(([k]) => rule.fields.includes(k) && !(was && k === "sku")).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
    const row: Rec = { ...(was ?? { id: next++ }), ...given };
    for (const f of rule.required) if (row[f] === undefined || row[f] === null || row[f] === "") return `The ${f.replaceAll("_", " ")} field is required.`;
    const wrong = rule.check?.(row, store[resource]);
    if (wrong) return wrong;
    if (resource === "admin/product-properties" && given.attributes) row.attributes = given.attributes.map((a: Rec) => ({ id: next++, value: a.value }));
    if (resource === "admin/products" && !row.sales_prices) row.sales_prices = [price(41, 0, null)];
    if (was) store[resource][store[resource].indexOf(was)] = row;
    else store[resource].push(row);
    return row;
  };

  function adminApi(r: AdminRequest): Reply | null {
    const p = r.path.replace("/dashboard/api/", "");
    const json = r.body ? JSON.parse(r.body) : {};
    const rules = /^forms\/(\d+)\/formula-constraints$/.exec(p);
    if (rules) {
      const owner = Number(rules[1]);
      if (owner !== formId && !store.forms.some((x) => x.id === owner)) return { status: 404, data: { message: "No query results for model [Form]." } };
      if (r.method === "GET") return page(store.rules.filter((x) => x.form_id === owner), r.query);
      writes.push({ method: r.method, path: r.path, json });
      if (!json.name || !Number.isInteger(json.order)) return refuse("The order field is required.");
      const row = { id: next++, form_id: owner, ...json };
      store.rules.push(row);
      return ok({ data: row }, 201);
    }
    if (p === "quotes" && r.method === "GET") {
      const status = r.query.get("status");
      return page(store.quotes.filter((x) => status === null || x.status === Number(status)), r.query);
    }
    if (p === "product-property-attributes" && r.method === "GET") return page(attributeIds.map((id) => ({ id, value: `v${id}`, name: "" })), r.query);
    const m = /^((?:admin\/)?[a-z-]+)(?:\/(\d+))?$/.exec(p);
    const resource = m && RESOURCES[m[1]] ? m[1] : null;
    if (!m || !resource) return null;
    const rows = store[resource];
    const row = m[2] ? rows.find((x) => x.id === Number(m[2])) : undefined;
    if (m[2] && !row) return { status: 404, data: { message: "Not found." } };
    if (r.method === "GET") {
      if (row) return ok({ data: row });
      const inList = resource === "admin/products" ? rows.map(({ sales_prices, cost_prices, ...x }) => x) : rows;
      return page(inList, r.query);
    }
    writes.push({ method: r.method, path: r.path, json });
    if (r.method === "DELETE" && row) {
      rows.splice(rows.indexOf(row), 1);
      return { status: 204, data: "" };
    }
    if (resource === "admin/products" && state.failSku === (row?.sku ?? json.sku)) return refuse("The name is not allowed.");
    if ((r.method === "POST" && !row) || (r.method === "PATCH" && row)) {
      const saved = save(resource, json, row ?? null);
      return typeof saved === "string" ? refuse(saved) : ok({ data: saved }, row ? 200 : 201);
    }
    return null;
  }

  const field = (body: string, name: string) => new RegExp(`name="${name.replace(/[[\]]/g, "\\$&")}"(?:; filename="[^"]*")?\\r\\n(?:[^\\r\\n]+\\r\\n)*\\r\\n([\\s\\S]*?)\\r\\n--`).exec(body)?.[1];

  function backpack(r: AdminRequest): Reply | null {
    const p = r.path.replace("/dashboard/", "");
    if (p === "products/export" && r.method === "GET") {
      return ok({ products: store["admin/products"], attributes: store["admin/products"].flatMap((x) => x.product_property_attribute_ids.map((id: number) => ({ sku: x.sku, product_property_attribute_id: id }))) });
    }
    if (p === "products/sync" && r.method === "POST") {
      writes.push({ method: r.method, path: r.path, json: JSON.parse(field(r.body, "json_file") ?? "{}") });
      return ok({ message: "Queued" });
    }
    const search = /^form\/(\d+)\/formula-constraint\/search$/.exec(p);
    if (search) {
      const own = store.rules.filter((x) => x.form_id === Number(search[1]));
      return ok({ recordsFiltered: own.length, data: own.map((x) => [`<a href="/dashboard/form/${x.form_id}/formula-constraint/${x.id}/edit">x</a>`]) });
    }
    const fields = () => Object.fromEntries([...r.body.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)].map((m) => [m[1], m[2]]));
    const adds = /^form\/(\d+)\/formula-constraint$/.exec(p);
    if (adds && r.method === "POST") {
      const owner = Number(adds[1]);
      const id = next++;
      const f = fields();
      writes.push({ method: r.method, path: r.path, json: f });
      store.rules.push({ id, form_id: owner, name: f.name, description: f.description, order: Number(f.order), active: f.active === "1" });
      return { status: 302, data: "", headers: { location: `/dashboard/form/${owner}/formula-constraint-builder/${id}` } };
    }
    if (p === "product-property-attribute/inline/create" && r.method === "POST") {
      writes.push({ method: r.method, path: r.path, json: fields() });
      return ok({ data: { id: next++ } });
    }
    const m = /^([a-z-]+)(?:\/(\d+))?(\/edit)?$/.exec(p);
    if (!m || !ENTITIES[m[1]]) return null;
    const rows = store[ENTITIES[m[1]]];
    const row = m[2] ? rows.find((x) => x.id === Number(m[2])) : undefined;
    if (m[3] && r.method === "GET" && row) {
      return ok(`<html><form><input type="hidden" name="active" value="${row.active ? 1 : 0}"><input name="name" value="${row.name}"><input name="order" value="${row.order}"><textarea name="description">${row.description}</textarea></form></html>`);
    }
    if (r.method === "DELETE" && row) {
      writes.push({ method: r.method, path: r.path, json: {} });
      rows.splice(rows.indexOf(row), 1);
      return ok("1");
    }
    if (r.method !== "POST") return null;
    const given = fields();
    writes.push({ method: r.method, path: r.path, json: given });
    const id = row?.id ?? next++;
    const number = (k: string) => (given[k] === undefined || given[k] === "" ? {} : { [k]: Number(given[k]) });
    const typed = { ...given, ...number("country"), ...number("order"), ...(given.country ? { country_id: Number(given.country) } : {}), ...(given.active === undefined ? {} : { active: given.active === "1" }), ...("discountGroup" in given ? { discount_group_id: given.discountGroup ? Number(given.discountGroup) : null } : {}), ...number("language_id") };
    if (row) Object.assign(row, typed, { id: row.id });
    else rows.push({ ...typed, id });
    return { status: 302, data: "", headers: { location: `/dashboard/${m[1]}/${id}/edit` } };
  }

  /** Addresses both versions have. */
  function both(r: AdminRequest): Reply | null {
    const p = r.path;
    if (store.forms.some((x) => p === `/dashboard/form-builder/${x.id}/constraint-usage`)) return ok({ groups: {}, elements: {}, options: {} });
    if (p === `/dashboard/form-builder/${formId}/constraint-usage`) {
      const ids = used();
      const by = (set: Set<number>) => Object.fromEntries([...set].map((id) => [id, { constraints: [300], saved_expressions: [] }]));
      return ok({ groups: by(ids.group), elements: { 1: { constraints: [300] }, ...by(ids.element) }, options: by(ids.option) });
    }
    const meta = /\/formula-constraint-meta\/(\d+)$/.exec(p) ?? /^\/dashboard\/api\/formula-constraints\/(\d+)$/.exec(p);
    if (meta && r.method === "PUT") {
      const json = JSON.parse(r.body);
      writes.push({ method: r.method, path: p, json });
      if ("form_id" in json) return refuse("The form id field is prohibited.");
      return ok(Object.assign(store.rules.find((x) => x.id === Number(meta[1])) ?? {}, { name: json.name, description: json.description ?? null, order: json.order, active: Boolean(json.active) }));
    }
    if (p === "/dashboard/api/products") return ok({ data: store["admin/products"].slice(0, 50).map(({ id, sku, name }) => ({ id, sku, name })) });
    if (meta && r.method === "GET") {
      const rule = store.rules.find((x) => x.id === Number(meta[1]));
      return rule ? ok(rule) : { status: 404, data: { message: "Not found." } };
    }
    if (p === "/dashboard/api/template-previewer/templates") return ok({ data: store["document-templates"].map((t) => ({ id: t.id, name: t.name, output_format: t.output_format, has_file: Boolean(t.file), filename: t.file ? `offer-${t.id}.html` : null })) });
    if (p.startsWith("/dashboard/api/template-previewer/templates/")) {
      const t = store["document-templates"].find((x) => x.id === Number(p.split("/").at(-1)));
      if (!t) return { status: 404, data: { message: "Not found." } };
      if (r.method === "GET") return ok(t.file);
      writes.push({ method: r.method, path: p, json: {} });
      t.file = Buffer.from(JSON.parse(r.body).data_uri.split(",")[1], "base64").toString();
      return ok({ message: "Saved" });
    }
    if (p === "/dashboard/api/media-folders") return ok({ folders: [], uploads: media });
    const one = /^\/dashboard\/api\/media-uploads\/(\d+)$/.exec(p);
    if (one) { const m = media.find((x) => x.id === Number(one[1])); return m ? ok({ data: m }) : { status: 404, data: { message: "Not found." } }; }
    if (p === "/dashboard/api/media-uploads") {
      if (r.method === "GET") return ok({ data: media });
      if (r.method === "DELETE") {
        const { ids } = JSON.parse(r.body);
        writes.push({ method: r.method, path: p, json: { ids } });
        for (const id of ids) media.splice(media.findIndex((x) => x.id === id), 1);
        return ok({ message: "Deleted" });
      }
      const f = JSON.parse(r.body).files[0];
      media.push({ id: next++, filename: f.name });
      return ok({ policies: [{ key: `uploads/${f.name}` }] });
    }
    const itsSettings = /^\/dashboard\/forms\/(\d+)$/.exec(p);
    const own = itsSettings && r.method === "PUT" && store.forms.find((x) => x.id === Number(itsSettings[1]));
    if (own) {
      const { formCategories, images, documentation_ids, ...rest } = JSON.parse(r.body);
      Object.assign(own, rest, { formCategories: formCategories.map((id: number) => ({ id })), images: images.map((id: number) => ({ id })), documentations: documentation_ids.map((id: number) => ({ id })) });
      return ok({ message: "Saved" });
    }
    const made = /^\/dashboard\/api\/form\/(\d+)$/.exec(p);
    const form = made && store.forms.find((x) => x.id === Number(made[1]));
    if (form) {
      if (r.method === "POST") {
        const data = JSON.parse(r.body).data;
        const elements = [...data.groups.flatMap((g: Rec) => g.elements), ...data.elements];
        writes.push({ method: r.method, path: p, json: structuredClone(data) });
        for (const n of [...data.groups, ...elements, ...elements.flatMap((e: Rec) => e.options)]) if (!(n.id > 0)) n.id = next++;
        for (const g of data.groups) for (const e of g.elements) e.form_group_id = g.id;
        form.structure = data;
      }
      return ok(r.method === "POST" ? { message: "Saved" } : { form: { ...FORM_COLUMNS, ...form, structure: undefined }, groups: form.structure?.groups ?? [], elements: [] });
    }
    return null;
  }

  const handle = (r: AdminRequest): Reply => {
    if (state.failRead?.test(r.path)) return { status: 500, data: { message: "Server Error" } };
    if (r.method !== "GET" && !r.path.endsWith("/search")) {
      state.onWrite?.();
      if (state.failPath?.test(`${r.method} ${r.path}`)) return refuse("The mock was told to refuse this.");
    }
    return builders(r) ?? both(r) ?? (version === "1.116" ? (r.path.startsWith("/dashboard/api/") ? adminApi(r) : null) : r.path.startsWith("/dashboard/api/") ? null : backpack(r)) ?? gone(r);
  };
  return { store, writes, lost, state, media, files, bom, ruleTree, used, handle };
}
