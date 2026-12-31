// A stand-in config-panel Tenant for tests: the login pages, the storefront API served
// from a Form backup (mapped to the public API shape by form-sdk-cli's adapter), and
// the admin routes the plugin uses (mock-admin.ts), as before or since config-panel 1.116.0. Nothing here talks to a real Tenant.
import http from "node:http";
import { loadBackupFiles, mapBackup } from "./fixture-adapter/backup-adapter.ts";
import { mockAdmin, type AdminVersion } from "./mock-admin.ts";
import { DEFAULT_LANGUAGE, DEFAULT_LOCALIZATION, DEFAULT_OPTIONS, EMPTY_BOM } from "./fixture-adapter/stubs.ts";

export const MOCK_USER = { email: "seller@example.com", password: "correct horse" };

export type MockTenant = {
  origin: string;
  formId: number;
  submits: unknown[];
  drafts: unknown[];
  adminSaves: unknown[];
  /** The configurator as the admin API gives it; saves change it. */
  adminForm: Record<string, any>;
  /** The configurator as the storefront gets it; saves do not change it. */
  publicForm: Record<string, any>;
  /** The storefront's appearance values, by field id. */
  appearance: Map<number, Record<string, any>>;
  logins: number;
  admin: ReturnType<typeof mockAdmin>;
  close: () => Promise<void>;
};

export async function startMockTenant(fixtureDir: string, options: { level?: string; forceLogin?: boolean; version?: AdminVersion } = {}): Promise<MockTenant> {
  const files = loadBackupFiles(fixtureDir);
  const mapped = mapBackup(files);
  const adminForm = structuredClone(files.form) as Record<string, unknown>;
  const appearance = new Map<number, Record<string, any>>([[1, { value: "#112233" }], [2, { value: "", images: [{ id: 44 }] }]]);
  let nextNode = 700000;
  /** One transaction, as config-panel does it: unknown ids and nodes a rule uses stop the whole save; what is left out is deleted. */
  const saveForm = (data: any): string | null => {
    const nodes = (form: any) => {
      const elements = [...form.groups.flatMap((g: any) => g.elements), ...form.elements];
      return { group: form.groups, element: elements, option: elements.flatMap((e: any) => e.options) } as Record<"group" | "element" | "option", any[]>;
    };
    const [was, now] = [nodes(adminForm), nodes(data)];
    // config-panel's Sanitization::getNumberOrNull makes null of false: a step or option then breaks the save, a question stays visible.
    if ([...now.group, ...now.option].some((n) => n.active === false)) return "Server Error";
    for (const n of [...now.group, ...now.element, ...now.option]) n.active = n.active === false ? 1 : Number(n.active ?? 1);
    const used = admin.used();
    for (const kind of ["group", "element", "option"] as const) {
      const ids = new Set(now[kind].map((n) => n.id));
      for (const n of now[kind]) if (n.id > 0 && !was[kind].some((x) => x.id === n.id)) return `The selected ${kind} ${n.id} is invalid.`;
      for (const n of was[kind]) if (!ids.has(n.id) && used[kind].has(n.id)) return `The ${kind} ${n.id} is used by a rule.`;
      for (const n of now[kind]) if (!(n.id > 0)) n.id = nextNode++;
    }
    for (const g of data.groups) for (const e of g.elements) e.form_group_id = g.id;
    Object.assign(adminForm, { groups: data.groups, elements: data.elements });
    return null;
  };
  const state = { submits: [] as unknown[], drafts: [] as unknown[], adminSaves: [] as unknown[], logins: 0 };
  const version = options.version ?? "1.116";
  const admin = mockAdmin(version, mapped.formId);
  const AUTH = "auth-session-1";
  const CSRF = "csrf-123";

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const cookie = req.headers.cookie ?? "";
    const authed = cookie.includes(`config_session=${AUTH}`);
    let body = "";
    for await (const chunk of req) body += chunk;
    const send = (status: number, data: unknown, headers: Record<string, string> = {}) => {
      const isText = typeof data === "string";
      res.writeHead(status, { "content-type": isText ? "text/html" : "application/json", ...headers });
      res.end(isText ? data : JSON.stringify(data));
    };
    const p = url.pathname;

    // --- login ---
    if (p === "/dashboard/login" && req.method === "GET") {
      // Since 1.116.0 the form is drawn in the browser: the page itself has a token and no fields.
      const page = version === "1.116"
        ? `<!DOCTYPE html><html><head><meta name="csrf-token" content="login-token"></head><body><input type="hidden" name="_token" value="login-token" autocomplete="off"><div id="dashboard-app"></div></body></html>`
        : `<form><input type="hidden" name="_token" value="login-token"><input name="username"><input name="password" type="password"></form>`;
      return send(200, page, {
        "set-cookie": "config_session=anon; path=/; httponly",
      });
    }
    if (p === "/dashboard/login" && req.method === "POST") {
      const form = new URLSearchParams(body);
      if (form.get("_token") !== "login-token") return send(419, { message: "CSRF token mismatch." });
      if (form.get("username") === MOCK_USER.email && form.get("password") === MOCK_USER.password) {
        state.logins++;
        return send(302, "", { location: "/dashboard", "set-cookie": `config_session=${AUTH}; path=/; httponly` });
      }
      return send(302, "", { location: "/dashboard/login" });
    }
    const [dashboard, other] = version === "1.116" ? ["/dashboard", "/dashboard/dashboard"] : ["/dashboard/dashboard", "/dashboard"];
    if (p === other) return send(302, "", { location: authed ? `http://${req.headers.host}${dashboard}` : "/dashboard/login" });
    if (p === dashboard) {
      if (!authed) return send(302, "", { location: "/dashboard/login" });
      return send(200, `<html><head><meta name="csrf-token" content="${CSRF}"></head></html>`);
    }

    // --- admin API ---
    if (p.startsWith("/dashboard/")) {
      if (!authed) return send(401, { message: "Unauthenticated." });
      if (req.method !== "GET" && req.headers["x-csrf-token"] !== CSRF) return send(419, { message: "CSRF token mismatch." });
      const adminFormMatch = /^\/dashboard\/api\/form\/(\d+)$/.exec(p);
      if (adminFormMatch && Number(adminFormMatch[1]) === mapped.formId) {
        if (req.method === "GET") return send(200, adminForm);
        admin.state.onWrite?.();
        state.adminSaves.push(JSON.parse(body));
        const wrong = admin.state.dropSaves ? null : saveForm(JSON.parse(body).data);
        return wrong === "Server Error" ? send(500, { message: wrong }) : wrong ? send(422, { message: wrong, errors: { form: [wrong] } }) : send(200, { message: "Saved" });
      }
      if (p === `/dashboard/forms/${mapped.formId}` && req.method === "PUT") {
        admin.state.onWrite?.();
        const { formCategories, images, documentation_ids, ...rest } = JSON.parse(body);
        adminForm.form = { ...(adminForm.form as object), ...rest, formCategories: formCategories.map((id: number) => ({ id })), images: images.map((id: number) => ({ id })), documentations: documentation_ids.map((id: number) => ({ id })) };
        return send(200, { message: "Saved" });
      }
      const reply = admin.handle({ method: req.method ?? "GET", path: p, query: url.searchParams, body, contentType: req.headers["content-type"] ?? "" });
      return send(reply.status, reply.data, reply.headers);
    }

    // --- storefront API ---
    if (options.forceLogin && !authed && p.startsWith("/api/")) return send(401, { message: "You need to be logged in, in order to do this action." });
    if (p === "/api/auth") return send(200, { authenticated: authed });
    if (p === "/api/user") {
      if (!authed) return send(401, { message: "Unauthenticated." });
      return send(200, {
        user: {
          id: 7, active: 1, name: "Sam Seller", username: "sam", email: MOCK_USER.email, level: options.level ?? "user",
          language_id: 1, discount_group_id: null, email_verified_at: null, created_at: null, updated_at: null, company_id: 1, extra_fields: null,
        },
      });
    }
    const loc = (files.localization ?? DEFAULT_LOCALIZATION) as typeof DEFAULT_LOCALIZATION;
    if (p === "/api/localization") return send(200, loc);
    if (p === "/api/localization/languages" || p === "/api/languages") return send(200, [DEFAULT_LANGUAGE]);
    if (p === "/api/localization/countries") return send(200, { data: [loc.country] });
    if (admin.files[p]) { res.writeHead(200, { "content-type": "image/png" }); return void res.end(admin.files[p]); }
    if (p === "/api/vats") return send(200, { data: admin.store.vats });
    if (p === "/api/discountgroups") return send(200, { data: admin.store["discount-groups"] });
    if (p === "/api/appearance-field-tabs") return send(200, { data: [{ id: 1, label: "Colours", slug: "colours" }] });
    if (p === "/api/appearance-fields") return send(200, { data: [{ id: 1, slug: "primary", label: "Primary", type: "color", appearance_field_tab_id: 1 }, { id: 2, slug: "logo", label: "Logo", type: "image", appearance_field_tab_id: 1 }, { id: 3, slug: "title", label: "Title", type: "text", appearance_field_tab_id: 1 }] });
    if (p === "/api/appearance-field-values") {
      if (req.method === "POST") {
        admin.state.onWrite?.();
        for (const { appearance_field_id, value, images } of JSON.parse(body).appearanceFieldValues) appearance.set(appearance_field_id, { ...appearance.get(appearance_field_id), value, ...(images ? { images: images.map((id: number) => ({ id })) } : {}) });
      }
      return send(200, { data: [...appearance].map(([id, v]) => ({ id, appearance_field_id: id, images: [], documents: [], fonts: [], ...v })) });
    }
    if (p === "/api/users") return send(200, { users: admin.store.users });
    if (p === "/api/language") return send(200, DEFAULT_LANGUAGE);
    if (p === "/api/forms") {
      const inCategory = url.searchParams.get("category_id");
      if (inCategory && !((adminForm.form as any)?.formCategories ?? []).some((c: any) => c.id === Number(inCategory))) return send(200, { data: [] });
      return send(200, {
        current_page: 1, last_page: 1, per_page: 25, total: 1, from: 1, to: 1, links: [], path: "/api/forms",
        first_page_url: "/api/forms?page=1", last_page_url: "/api/forms?page=1", next_page_url: null, prev_page_url: null,
        data: [{ id: mapped.formId, name: mapped.formName, active: 1, description: "Fixture form", order: 0, created_by: 1, translation: null, image: null }],
      });
    }
    if (p === "/api/request-fields") {
      return send(200, {
        data: [{ id: 1, name: "Customer", order: 0, active: 1, created_at: null, updated_at: null, fields: [
          { name: "Company", slug: "company", text: null, type: "text", required: true, mode: "editable" },
        ] }],
      });
    }
    if (p === "/api/form-categories") return send(200, { data: admin.store["form-categories"].map(({ id, name, active, order }) => ({ id, name, active, order })) });
    if (["/api/form-super-categories", "/api/form-master-categories"].includes(p)) return send(404, { message: "Not in use." });
    if (p.startsWith("/api/options/")) return send(200, DEFAULT_OPTIONS);
    if (p.startsWith("/api/addon-has/")) return send(200, false);
    if (p.startsWith("/api/addon-values/")) return send(200, { data: [] });
    if (p.startsWith("/api/appearance-field-tabs/")) return send(200, { data: [] });
    if (p === "/api/document-templates/applicable") return send(200, { data: [], enabled: false });
    if (p === "/api/realtime-lookup") return send(200, { enabled: false });
    if (p === "/api/form/submit" && req.method === "POST") {
      const quote = JSON.parse(body);
      state.submits.push(quote);
      admin.store.quotes.push({ id: 5000 + state.submits.length, status: 0, name: quote.name, email: quote.email, project_name: null, conf_total: 100, vat_total: 20, created_at: new Date().toISOString() });
      return send(200, { message: "Submitted", request_id: 5001, pdf_url: null, document_urls: [], documents: [] });
    }
    if (p === "/api/form/draft/save" && req.method === "POST") {
      if (!authed) return send(401, { message: "Unauthenticated." });
      state.drafts.push(JSON.parse(body));
      return send(200, { message: "Saved", form_configuration_id: 77 });
    }
    if (p === "/api/form/draft/77") return send(200, { data: state.drafts.at(-1) ?? { name: "Empty" } });
    if (p === "/api/requests") {
      if (!authed) return send(401, { message: "Unauthenticated." });
      const quotes = admin.store.quotes.toSorted((a, b) => b.id - a.id);
      return send(200, { current_page: 1, last_page: 1, total: quotes.length, data: quotes });
    }
    if (/^\/api\/request\/\d+\/full$/.test(p)) {
      if (!authed) return send(401, { message: "Unauthenticated." });
      return send(200, { data: { request: { id: 5001, name: "Ada", email: "ada@example.com", extra_fields: [], conf_total: 100, vat_total: 20 }, configuration: { id: 77, name: "Q", country_id: 1, configuration_3d_data: "{}" }, form_submissions: [] } });
    }
    const formMatch = /^\/api\/form\/(\d+)(\/.*)?$/.exec(p);
    if (formMatch) {
      if (Number(formMatch[1]) !== mapped.formId) return send(404, { message: "No query results for model [Form]." });
      const rest = formMatch[2] ?? "";
      if (rest === "") return send(200, mapped.form);
      if (rest === "/formula-constraints") return send(200, mapped.formulaConstraints);
      if (rest === "/queries") return send(200, mapped.queries);
      if (rest === "/product-properties/usage") return send(200, mapped.productPropertiesUsage);
      if (rest === "/bom") return send(200, { data: mapped.bom ?? EMPTY_BOM });
    }
    send(404, { message: `Mock has no route ${req.method} ${p}` });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return {
    origin: `http://127.0.0.1:${address.port}`,
    formId: mapped.formId,
    get submits() { return state.submits; },
    get drafts() { return state.drafts; },
    get adminSaves() { return state.adminSaves; },
    get logins() { return state.logins; },
    admin, adminForm, publicForm: mapped.form, appearance,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  } as MockTenant;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: mock-tenant.ts <backup dir>");
  const t = await startMockTenant(dir, { level: process.argv[3] ?? "admin" });
  console.log(`Mock Tenant for form ${t.formId} at ${t.origin} (login ${MOCK_USER.email} / ${MOCK_USER.password})`);
}
