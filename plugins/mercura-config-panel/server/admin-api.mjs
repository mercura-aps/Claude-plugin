// config-panel's JSON admin API (/dashboard/api), which replaced the admin's Backpack pages in config-panel 1.116.0.
//
// - GET <resource>?per_page=10|25|50|100&page=N answers { data, current_page, last_page, per_page, total }.
// - GET and PATCH <resource>/{id} answer { data }, POST the same with 201, DELETE 204. A PATCH keeps the fields it leaves out,
//   but replaces every list it names. A refusal is 422 with `errors`; a level that may not is 403.
// - On 1.116.0 a write to a removed Backpack address answers 405, and a GET of one answers 200 with the admin's web page.
//
// config-panel does not state its version here, and installations are updated one by one. So each resource is asked for at
// its new address first, and only where that address is not there does the plugin use the Backpack route, as it did before.

const PER_PAGE = 100;
const MAX_PAGES = 1000;

/** What config-panel says is wrong, as one line. */
export function errorText(data) {
  if (data && typeof data === "object") {
    const msgs = Object.values(data.errors ?? {}).flat().map(String);
    if (msgs.length) return msgs.join(" ").slice(0, 300);
    if (data.message) return String(data.message).replace(/\bSQL:[\s\S]*$/, "").slice(0, 300);
  }
  return String(data ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
}

/** The admin's web page, which config-panel sends with status 200 for an address it does not have. */
export const isWebPage = (data) => typeof data === "string" && /^\s*<(!doctype|html|head|body)\b/i.test(data);

const isOk = (r) => r.status >= 200 && r.status < 300;

export class AdminApi {
  #sessions;
  /** Resources that answered at the new address, per installation. A "no" is not kept: config-panel can be updated while we run. */
  #served = new Set();
  constructor(sessions) {
    this.#sessions = sessions;
  }
  #path(resource, rest = "") {
    return `/dashboard/api/${resource}${rest}`;
  }
  /** One page of a list, or null where this config-panel does not have the list at the new address. */
  async #page(resource, query) {
    const r = await this.#sessions.request("GET", this.#path(resource, `?${query}`));
    if (r.status === 404 || r.status === 405) return null;
    if (!isOk(r)) throw Object.assign(new Error(`config-panel answered HTTP ${r.status} when reading ${resource}: ${errorText(r.data)}`), { status: r.status });
    const rows = r.data?.data;
    const lastPage = r.data?.last_page ?? r.data?.meta?.last_page;
    if (!Array.isArray(rows) || !Number.isInteger(lastPage)) return null;
    this.#served.add(`${this.#sessions.config.origin} ${resource}`);
    return { rows, lastPage, total: r.data.total ?? r.data.meta?.total };
  }
  /** Whether this config-panel serves the resource at the new address. */
  async serves(resource) {
    return this.#served.has(`${this.#sessions.config.origin} ${resource}`) || (await this.#page(resource, "per_page=10")) !== null;
  }
  /** Every row, all pages; null where the list is not there. Never a part of a list. */
  async rows(resource, filter = "") {
    // Oldest first, so that a row added while we read lands on the last page and moves none.
    const all = new Map();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const p = await this.#page(resource, `per_page=${PER_PAGE}&page=${page}&sort=id&direction=asc${filter}`);
      if (!p) {
        if (page === 1) return null;
        throw new Error(`config-panel stopped answering at page ${page} of ${resource}; the list is not complete.`);
      }
      for (const row of p.rows) all.set(Number(row.id), row);
      if (page >= p.lastPage) return [...all.values()];
    }
    throw new Error(`config-panel lists more than ${MAX_PAGES * PER_PAGE} ${resource}; that is more than this plugin reads.`);
  }
  /** One page to show: { rows, lastPage, total }; null where the list is not there or this user's level may not read it. */
  async page(resource, page, search, { size = 25, direction = "asc", filter = "" } = {}) {
    try {
      return await this.#page(resource, `per_page=${size}&page=${page}&sort=id&direction=${direction}${search ? `&search=${encodeURIComponent(search)}` : ""}${filter}`);
    } catch (error) {
      if (error.status === 403) return null;
      throw error;
    }
  }
  /** One record, or null when it does not exist. */
  async record(resource, id) {
    const r = await this.#sessions.request("GET", this.#path(resource, `/${id}`));
    if (r.status === 404) return null;
    if (!isOk(r) || !r.data?.data || typeof r.data.data !== "object") throw new Error(`config-panel answered HTTP ${r.status} when reading ${resource} ${id}: ${errorText(r.data)}`);
    return r.data.data;
  }
  async #write(method, resource, rest, json) {
    const r = await this.#sessions.request(method, this.#path(resource, rest), json === undefined ? {} : { json });
    const what = `${{ POST: "a new record in", PATCH: "the change to", DELETE: "deleting from" }[method]} ${resource}${rest.replace("/", " ")}`;
    if (!isOk(r)) throw Object.assign(new Error(`config-panel ${r.status === 422 ? "refused" : `answered HTTP ${r.status} for`} ${what}: ${errorText(r.data)}`), { status: r.status });
    if (isWebPage(r.data)) throw new Error(`config-panel answered ${what} with a web page, so it was not saved.`);
    return r.data?.data;
  }
  /** Creates a record and returns it as config-panel stored it. */
  async create(resource, json) {
    const row = await this.#write("POST", resource, "", json);
    if (!(Number(row?.id) > 0)) throw new Error(`config-panel took the new record in ${resource} but did not say its id. Check the list before trying again.`);
    return row;
  }
  update(resource, id, json) {
    return this.#write("PATCH", resource, `/${id}`, json);
  }
  async remove(resource, id) {
    await this.#write("DELETE", resource, `/${id}`);
  }
}

// ---- quotes ---------------------------------------------------------------------------------------------------------

/** By config-panel's number for them. */
export const QUOTE_STATUSES = ["open", "closed", "order", "lost"];
const statusName = (s) => QUOTE_STATUSES[Number(s)] ?? s;

/**
 * Quotes, newest first. config-panel searches from 1.116.0 on; before that the plugin looks through the newest 100 and says
 * so, because "not found" there does not mean that the quote does not exist.
 */
export async function listQuotes(api, sessions, { page = 1, size = 25, search, status } = {}) {
  const text = search?.trim();
  const perPage = [10, 25, 50, 100].find((n) => n >= size) ?? 100;
  const wanted = status === undefined ? "" : `&status=${QUOTE_STATUSES.indexOf(status)}`;
  const shown = (q, project) => ({ id: q.id, name: q.name ?? q.user?.name, email: q.email, status: statusName(q.status), total: q.conf_total, vat: q.vat_total, createdAt: q.created_at, configuration: project });
  const found = await api.page("quotes", page, text, { size: perPage, direction: "desc", filter: wanted });
  if (found) return { page, lastPage: found.lastPage, total: found.total, quotes: found.rows.map((q) => shown(q, q.project_name ?? undefined)) };
  const r = await sessions.json("GET", `/api/requests?size=${text ? 100 : perPage}&page=${text ? 1 : page}&direction=desc${wanted}`);
  const rows = (Array.isArray(r) ? r : r?.data ?? []).map((q) => shown(q, q.configuration_name ?? q.configuration?.name));
  if (!text) return { page: r?.current_page ?? page, lastPage: r?.last_page, total: r?.total, quotes: rows };
  const hits = rows.filter((q) => String(q.id) === text || [q.name, q.email, q.createdAt].some((v) => String(v ?? "").toLowerCase().includes(text.toLowerCase())));
  return { quotes: hits, note: `This config-panel cannot search quotes: only the newest ${rows.length} of ${r?.total ?? rows.length} were looked through. Tell the user; without search you can page through all of them.` };
}

// ---- products -------------------------------------------------------------------------------------------------------
// 1.116.0 removed the products sync and put nothing in its place, so products are saved one by one. A save replaces every
// list it names (prices, property values), so each list is built from the product as it is at that moment.

const PRODUCTS = "admin/products";
/** Up to this many SKUs are looked up one by one; for more, reading the whole catalogue takes fewer requests. */
const LOOK_UP_ONE_BY_ONE = 20;

const lower = (sku) => sku.trim().toLowerCase();

/** One page of the catalogue with its prices, which only a product's own record has; null where the old list must do. */
export async function listProducts(api, { page = 1, search } = {}) {
  const found = await api.page(PRODUCTS, page, search?.trim());
  if (!found) return null;
  const products = [];
  for (let i = 0; i < found.rows.length; i += 5) {
    products.push(...(await Promise.all(found.rows.slice(i, i + 5).map((row) => api.record(PRODUCTS, row.id)))).filter(Boolean));
  }
  const prices = (list, type) => (list ?? []).map((x) => ({ type, countryId: x.country_id, price: Number(x.price) }));
  return {
    page,
    lastPage: found.lastPage,
    total: found.total,
    products: products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, active: p.active, prices: [...prices(p.sales_prices, "sales"), ...prices(p.cost_prices, "cost")] }))
  };
}

/** The catalogue's products for these SKUs, by lower-case SKU: config-panel takes "a-1" and "A-1" for the same one. */
async function productsBySku(api, skus) {
  const wanted = new Set(skus.map(lower));
  const found = new Map();
  const take = (rows) => {
    for (const row of rows ?? []) if (wanted.has(lower(String(row.sku ?? "")))) found.set(lower(String(row.sku)), row);
  };
  // A backslash means something else in config-panel's search, so such a SKU is looked for in the whole list.
  if (wanted.size <= LOOK_UP_ONE_BY_ONE && !skus.some((s) => s.includes("\\"))) {
    for (const sku of wanted) take(await api.rows(PRODUCTS, `&search=${encodeURIComponent(sku)}`));
  } else {
    take(await api.rows(PRODUCTS));
  }
  return found;
}

/**
 * Checks what can be checked before anything is saved. `products`: { sku, name, active?, description?, prices?, costPrices?,
 * attributeIds? } with prices by country id. Returns which SKUs exist already, by lower-case SKU.
 */
export async function planProducts(api, products) {
  const problems = [];
  const seen = new Set();
  for (const p of products) {
    const key = lower(p.sku);
    if (!key) problems.push("A product has an empty SKU.");
    else if (seen.has(key)) problems.push(`SKU ${p.sku} is given twice.`);
    seen.add(key);
    if (!p.name.trim()) problems.push(`SKU ${p.sku} has an empty name.`);
    if (p.name.length > 255 || p.sku.length > 255) problems.push(`SKU ${p.sku}: SKU and name take at most 255 characters.`);
  }
  const named = [...new Set(products.flatMap((p) => p.attributeIds ?? []))];
  if (named.length) {
    const known = new Set(((await api.rows("product-property-attributes")) ?? []).map((a) => Number(a.id)));
    const missing = named.filter((id) => !known.has(id));
    if (missing.length) problems.push(`Property value ${missing.join(", ")} does not exist in this config-panel.`);
  }
  if (problems.length) throw new Error(`Nothing was saved. ${problems.slice(0, 10).join(" ")}${problems.length > 10 ? ` And ${problems.length - 10} more.` : ""}`);
  return productsBySku(api, products.map((p) => p.sku));
}

/** The live price list with the given prices put in; null when that changes nothing. A price that stays keeps its VAT rate. */
function mergedPrices(live, given, withVat) {
  const list = (live ?? []).map((x) => ({ country_id: Number(x.country_id), price: Number(x.price), ...(withVat ? { vat_id: x.vat_id ?? null } : {}) }));
  let changed = false;
  for (const [country, price] of Object.entries(given ?? {})) {
    const row = list.find((x) => x.country_id === Number(country));
    if (row && row.price === price) continue;
    changed = true;
    if (row) row.price = price;
    else list.push({ country_id: Number(country), price, ...(withVat ? { vat_id: null } : {}) });
  }
  return changed ? list : null;
}

/** The body of one product's save: for an existing product only what changes. */
export function productFields(p, live) {
  const f = {};
  const name = p.name.trim();
  if (!live) Object.assign(f, { sku: p.sku.trim(), min_quantity: 1, max_quantity: 1, active: p.active ?? true });
  else if (p.active !== undefined && p.active !== Boolean(live.active)) f.active = p.active;
  if (!live || name !== live.name) f.name = name;
  if (p.description !== undefined && (p.description.trim() || null) !== (live?.description || null)) f.description = p.description.trim() || null;
  const sales = mergedPrices(live?.sales_prices, p.prices, true);
  if (sales) f.sales_prices = sales;
  const cost = mergedPrices(live?.cost_prices, p.costPrices, false);
  if (cost) f.cost_prices = cost;
  const had = (live?.product_property_attribute_ids ?? []).map(Number);
  const add = [...new Set(p.attributeIds ?? [])].filter((id) => !had.includes(id));
  if (add.length) f.product_property_attribute_ids = [...had, ...add];
  return f;
}

/** What a product needs to be as it was in a backup: its lists exactly, also without what was added since. */
function fieldsBackTo(old, live) {
  const f = {
    active: Boolean(old.active), name: old.name, description: old.description ?? null,
    sales_prices: (old.sales_prices ?? []).map((x) => ({ country_id: Number(x.country_id), price: Number(x.price), vat_id: x.vat_id ?? null })),
    cost_prices: (old.cost_prices ?? []).map((x) => ({ country_id: Number(x.country_id), price: Number(x.price) })),
    product_property_attribute_ids: (old.product_property_attribute_ids ?? []).map(Number)
  };
  return Object.fromEntries(Object.entries(f).filter(([k, v]) => !holds(live, { [k]: v })));
}

/** Plans putting products back: { items for saveProducts, lines that say what changes, missing SKUs }. */
export async function planProductsBackTo(api, records) {
  const plan = { items: [], lines: [], missing: [] };
  const found = await productsBySku(api, records.map((r) => r.sku));
  const prices = (list) => (list ?? []).map((x) => `${Number(x.price)} (country ${x.country_id})`).join(", ") || "none";
  const words = {
    active: (x) => (x.active ? "active" : "inactive"), name: (x) => `"${x.name}"`, description: () => "description",
    sales_prices: (x) => `prices ${prices(x.sales_prices)}`, cost_prices: (x) => `cost prices ${prices(x.cost_prices)}`, product_property_attribute_ids: (x) => `attributes ${(x.product_property_attribute_ids ?? []).join(", ") || "none"}`
  };
  for (const old of records) {
    const row = found.get(lower(old.sku));
    const live = row && (await api.record(PRODUCTS, row.id));
    if (!live) plan.missing.push(old.sku);
    const fields = live ? Object.keys(fieldsBackTo(old, live)) : [];
    if (!fields.length) continue;
    plan.items.push({ sku: old.sku, exactly: old });
    plan.lines.push(`Product ${old.sku} back to: ${fields.map((k) => words[k](old)).join("; ")}`);
  }
  return plan;
}

/** Whether the product shows what was sent. */
function holds(record, fields) {
  const prices = (list) => (list ?? []).map((x) => `${Number(x.country_id)}:${Number(x.price)}:${x.vat_id ?? ""}`).sort().join();
  return Object.entries(fields).every(([k, v]) => {
    if (k === "sales_prices" || k === "cost_prices") return prices(record[k]) === prices(v);
    if (k === "product_property_attribute_ids") return String([...v].sort()) === String((record[k] ?? []).map(Number).sort());
    return (record[k] ?? null) === v || Number(record[k]) === v;
  });
}

const listed = (skus) => (skus.length > 20 ? `${skus.slice(0, 20).join(", ")} and ${skus.length - 20} more` : skus.join(", "));

/**
 * Saves the products. `backup` gets the products as they were, before the first save. One after the other: saves at the same
 * time can block each other in config-panel's database. The first failure stops the run, and the error says which products
 * were saved and which were not.
 */
export async function saveProducts(api, products, backup) {
  const existing = await productsBySku(api, products.map((p) => p.sku));
  const live = new Map();
  for (const [key, row] of existing) {
    const record = await api.record(PRODUCTS, row.id);
    if (record) live.set(key, record);
  }
  const backupId = backup([...live.values()]);
  const done = { created: [], updated: [], unchanged: [], notAsSent: [] };
  for (const [i, p] of products.entries()) {
    const was = live.get(lower(p.sku));
    const fields = p.exactly ? fieldsBackTo(p.exactly, was) : productFields(p, was);
    if (was && !Object.keys(fields).length) {
      done.unchanged.push(p.sku);
      continue;
    }
    try {
      const now = was ? await api.update(PRODUCTS, was.id, fields) : await api.create(PRODUCTS, fields);
      (was ? done.updated : done.created).push(p.sku);
      if (!now || !holds(now, fields)) done.notAsSent.push(p.sku);
    } catch (error) {
      const saved = [...done.created, ...done.updated];
      const later = products.slice(i + 1).map((x) => x.sku);
      // A refusal (4xx) means config-panel saved nothing. No answer, or a server error, does not say.
      const refused = error.status >= 400 && error.status < 500;
      throw new Error(
        `Stopped at SKU ${p.sku}: ${error.message} ` +
          (refused ? `${p.sku} was not saved. ` : `Check ${p.sku} in config-panel: it is not certain whether it was saved. `) +
          (saved.length ? `Saved before that: ${listed(saved)}. ` : "Nothing was saved before that. ") +
          (later.length ? `Not tried: ${listed(later)}. ` : "") +
          `The products as they were are in backup ${backupId}.`
      );
    }
  }
  return { ...done, backupId };
}
