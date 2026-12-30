// What a user can do with this plugin, in one list, and the customer dashboard page that shows it.
//
// The list is the only place that says what is possible: the dashboard, the what_can_i_do tool and the suggestions after
// login all read it. The tests fail when a tool is missing here, so a new tool cannot be left out.

export const CONTACT = { email: "support@mercura.io", helpdesk: "https://helpdesk.mercura.io" };

const DOCS_BASE = "https://docs.config.mercura.io";

/** Levels of config-panel users, lowest first. */
const LEVELS = ["customer", "user", "admin", "super_admin", "dev"];
const [EVERYONE, SELLER, ADMIN, SUPER] = [0, 1, 2, 3];
const LEVEL_NAMES = ["Everyone", "Seller", "Admin", "Super admin"];

// Each option: [what it is, what to say to Claude, lowest level, tools]. {form} becomes the name of a configurator.
// `edits`: these change config-panel, so "Allow Claude to edit configurators" must be ticked at login.
export const GROUPS = [
  { id: "quote", title: "Configure and quote", blurb: "Your rules, required answers and prices apply exactly as in your storefront.", options: [
    ["Configure a product and see the live price", "Configure {form} and tell me the price.", EVERYONE, ["list_configurators", "start_quote", "add_configuration", "get_configuration", "set_answers"]],
    ["Price it for another country", "What does {form} cost for a customer in Germany?", EVERYONE, ["start_quote", "get_localizations"]],
    ["Put several products in one quote", "Add two more of these to the quote and show me the total.", EVERYONE, ["add_configuration", "set_configuration_quantity", "remove_configuration", "get_quote_overview"]],
    ["Save a draft and continue later", "Save this as a draft called Acme spring order.", EVERYONE, ["save_draft", "open_draft"]],
    ["Add the customer and submit the quote", "Make this a quote for Acme and show me a summary before you submit it.", EVERYONE, ["get_request_fields", "set_contact_details", "submit_quote"]],
    ["Start from an earlier quote", "Copy quote 1234 and change the quantity to 5.", EVERYONE, ["copy_quote"]]
  ] },
  { id: "find", title: "Find things", blurb: "Look things up without clicking through config-panel.", options: [
    ["Find a quote by customer, date or number", "Find our latest quotes for Acme.", EVERYONE, ["list_quotes"]],
    ["Read a quote's lines, answers and total", "What is in quote 1234, and what is the total?", EVERYONE, ["get_quote"]],
    ["Look at a saved draft", "What is in draft 77?", EVERYONE, ["get_draft"]],
    ["Find products and their prices", "Find the product with SKU A-100 and its prices.", SELLER, ["list_products"]],
    ["See your countries, currencies and languages", "Which countries and currencies do we sell in?", EVERYONE, ["get_localizations"]],
    ["Make or refresh this dashboard", "Build our dashboard page.", EVERYONE, ["build_customer_dashboard"]],
    ["Get help, or switch user", "What can I do here?", EVERYONE, ["what_can_i_do", "connection_status"]]
  ] },
  { id: "form-builder", title: "Form builder", blurb: "The steps, questions and options of your configurators.", edits: true, options: [
    ["Build a new configurator", "Build a configurator for garden sheds with size, colour and extras.", ADMIN, ["preview_create_configurator"]],
    ["Change names, help texts, limits and defaults", "Rename the option Essential to Essential+ in {form}.", ADMIN, ["get_form_outline", "preview_form_edit"]],
    ["Add steps, questions and options", "Add the option Walnut to the question about wood in {form}.", ADMIN, ["preview_form_structure", "preview_add_configurator_steps"]],
    ["Move steps, questions and options", "Move the question about delivery to the last step in {form}.", ADMIN, ["preview_form_structure"]],
    ["Change a question's type", "Make the question about extras in {form} a dropdown.", ADMIN, ["preview_form_structure"]],
    ["Hide, show or require a question", "Make the question about delivery optional in {form}.", ADMIN, ["preview_form_edit"]],
    ["Remove steps, questions and options", "Remove the option Pine from {form}.", ADMIN, ["preview_form_structure"]],
    ["Change option prices per country", "Raise the Danish price of Essential to 259 in {form}.", ADMIN, ["preview_form_edit"]],
    ["Choose an option's products and pictures", "Let the option Oak in {form} add product A-100.", ADMIN, ["preview_form_structure"]],
    ["Let shoppers repeat a step", "Let shoppers add up to five windows in {form}.", ADMIN, ["preview_form_structure"]],
    ["Translate", "Translate {form} into German.", ADMIN, ["preview_form_edit", "preview_form_settings"]],
    ["Put a configurator live, or take it offline", "Take {form} offline.", ADMIN, ["preview_form_settings"]]
  ] },
  { id: "rule-builder", title: "Rule builder", blurb: "What shows, hides, requires or prices something, and when.", edits: true, options: [
    ["Have the rules explained", "Explain the rules in {form} in plain words.", ADMIN, ["list_rules", "get_rule"], { edits: false }],
    ["Write a rule", "In {form}, hide the colour question when the material is steel.", ADMIN, ["preview_create_rule"]],
    ["Change a rule", "Let the rule about free delivery in {form} start at 5,000 instead of 3,000.", ADMIN, ["preview_change_rule"]],
    ["Switch a rule on or off", "Switch off the rule about free delivery in {form}.", ADMIN, ["preview_rule_switch"]],
    ["Delete a rule", "Delete the rule about free delivery in {form}.", ADMIN, ["preview_remove_rule"]],
    ["Reuse a condition in several rules", "Save the condition Large order so that other rules can use it.", ADMIN, ["list_saved_expressions", "preview_saved_expression"]]
  ] },
  { id: "bom-builder", title: "BoM builder", blurb: "The bill of materials: the parts list on your quotes.", edits: true, options: [
    ["See the parts list", "Show me the parts list of {form}.", ADMIN, ["get_bom"], { edits: false }],
    ["Add tables, columns, groups and rows", "Add a column with the item number to the parts list of {form}.", ADMIN, ["preview_bom"]],
    ["Change, move or remove parts of it", "Rename the column Price to Unit price in the parts list of {form}.", ADMIN, ["preview_bom"]],
    ["Set up subtotals and the summary", "Add a line with the total margin to the summary of {form}.", ADMIN, ["preview_bom"]],
    ["Choose where it shows", "Show the parts list of {form} in the PDF, but not in the e-mail.", ADMIN, ["preview_bom"]]
  ] },
  { id: "document-templates", title: "Document templates", blurb: "The quote documents your customers receive.", edits: true, options: [
    ["See your templates and download their files", "Download our quote template so that I can edit it.", ADMIN, ["list_document_templates", "download_document_template"], { edits: false }],
    ["Add a template", "Add the Word file on my desktop as a quote template.", ADMIN, ["preview_document_template"]],
    ["Change the document itself", "Add our new address to the quote template.", ADMIN, ["download_document_template", "preview_document_template"]],
    ["Change its name, format, language or who uses it", "Do not use the template Long offer for {form}.", ADMIN, ["preview_document_template"]],
    ["Delete a template", "Delete the template Old offer.", ADMIN, ["preview_document_template"]]
  ] },
  { id: "catalogue", title: "Products and pricing", blurb: "The catalogue all your configurators share.", edits: true, options: [
    ["Add or update products and prices", "Add these products to the catalogue with these prices.", ADMIN, ["preview_sync_products"]],
    ["Add a product property", "Create the property Material with the values Oak, Pine and Steel.", ADMIN, ["preview_create_property"]],
    ["See VAT rates and discount groups", "Which VAT rates and discount groups do we have?", ADMIN, ["list_vat_and_discount_groups"], { edits: false }],
    ["Set up a VAT rate", "Add a VAT rate of 25% for Sweden.", SUPER, ["preview_vat_rate"]],
    ["Give dealers a discount", "Create a discount group for dealers with 10% off.", SUPER, ["preview_discount_group"]]
  ] },
  { id: "storefront", title: "Storefront and pictures", blurb: "How your configurators look to a shopper.", edits: true, options: [
    ["Group configurators in categories", "Put {form} in the category Business.", ADMIN, ["list_form_categories", "preview_form_category", "preview_form_settings"]],
    ["Upload pictures, documents and 3D models", "Upload the picture on my desktop and use it on top of {form}.", ADMIN, ["list_media", "preview_media_upload"]],
    ["Tidy up the media library", "Delete the picture old-logo.png from the media library.", ADMIN, ["preview_media_delete"]],
    ["Change colours, logo, fonts and texts", "Change the main colour of our storefront to dark green.", SUPER, ["read_appearance", "preview_appearance"]]
  ] },
  { id: "users", title: "Users", blurb: "Who can log in, and what they may do.", edits: true, options: [
    ["See who has access", "Who are our config-panel users, and at which level?", ADMIN, ["list_users"], { edits: false }],
    ["Add or change a user", "Add Ada Lovelace as a seller.", ADMIN, ["preview_user"]]
  ] },
  { id: "backups", title: "Backups and undo", blurb: "Before every change, how it was is saved on your own computer.", edits: true, options: [
    ["Try a change before saving it", "Try that change with a few typical answers first.", ADMIN, ["trial_change", "apply_form_change"]],
    ["See your backups", "Which changes to {form} do we have a backup of?", ADMIN, ["list_backups"], { edits: false }],
    ["Undo a change", "Undo the last change to {form}.", ADMIN, ["preview_restore"]]
  ] }
];

// What config-panel's admin can do and Claude cannot: [what, page, lowest level].
export const IN_CONFIG_PANEL = [
  ["Change a quote's status or details, or resend it", "request", SELLER],
  ["Delete quotes", "request", ADMIN],
  ["Rename or delete drafts", "form-configuration", SELLER],
  ["Copy or delete a configurator", "form", ADMIN],
  ["Sort rules into categories", "formula-constraint-category", ADMIN],
  ["Choose products with product queries", "product-queries", ADMIN],
  ["Import products from Excel, or export them", "products", ADMIN],
  ["Choose what a quote asks the customer for", "request-field", ADMIN],
  ["Edit the e-mails config-panel sends", "mail", ADMIN],
  ["Manage documentation files", "documentation", ADMIN],
  ["Group users", "user-group", SELLER],
  ["Set up countries, currencies and languages", "localization", SUPER],
  ["Change system settings", "settings", SUPER]
];

/** What neither the user nor Claude does: Mercura does. */
export const BY_MERCURA = {
  title: "Mercura does these for you",
  text: "Integrations and frontend work are not something you or Claude can do from here. Contact Mercura, and we do it with you.",
  work: [
    { title: "Integrations", covers: ["ERP, CRM, PIM, accounting or webshop", "Webhooks and automatic exports", "Products or prices that update by themselves", "Live price look-up in another system", "Single sign-on", "API and developer access"] },
    { title: "Frontend work", covers: ["A new design or layout of the storefront", "The configurator inside your own website", "New kinds of questions, buttons or pages", "3D and other special displays", "Custom code and styling"] }
  ],
  yourself: "Colours, logo, fonts and texts you can change yourself: see “Storefront and pictures”.",
  tell: ["What you want to reach, and for whom", "Which system or website it is", "What should move, in which direction and how often", "When you need it, and who knows the other side"]
};

const DOCS_SECTIONS = [
  { title: "Getting started", links: [["Introduction", "/introduction"], ["Quotes", "/quotes"], ["Drafts", "/drafts"], ["FAQ", "/other/1-faq/"]] },
  { title: "Configurators", links: [["Form Builder", "/configurator/1-form-builder/"], ["Rule Builder", "/configurator/2-rule-builder/"], ["BoM Builder", "/configurator/3-bom-builder/"], ["Rule categories", "/categories/1-categories/"]] },
  { title: "Products", links: [["Products", "/product-modelling/1-products/"], ["Properties & Attributes", "/product-modelling/2-properties/"], ["Product Queries", "/product-modelling/3-product-queries/"]] },
  { title: "Pricing", links: [["VAT", "/pricing/1-vat/"], ["Discount Groups", "/pricing/2-discount-groups/"]] },
  { title: "Settings", links: [["Users", "/settings/2-users/"], ["Request Fields", "/settings/1-request-fields/"], ["Email Templates", "/settings/3-email-templates/"], ["Localization", "/settings/4-localization/"], ["Appearance", "/settings/6-appearance/"], ["System Settings", "/settings/5-system-settings/"]] },
  { title: "Quote documents", links: [["Getting Started", "/document-templates/1-getting-started/"], ["Data Reference", "/document-templates/2-data-reference/"], ["Example Quote", "/document-templates/10-example-quote/"], ["Troubleshooting", "/document-templates/11-troubleshooting/"]] },
  { title: "Examples", links: [["Introduction", "/examples/1-introduction/"], ["Form Builder example", "/examples/2-form-builder-example-car/"], ["Simple rules example", "/examples/3-formula-constraint-example-car/"], ["Advanced rules example", "/examples/4-adv-formula-constraint-example-car/"]] },
  { title: "Background for Mercura's work", links: [["Webhooks", "/settings/7-webhooks/"], ["Single Sign-On", "/settings/single-sign-on/0-overview/"], ["Developer overview", "/dev/"], ["Frontend Form SDK", "/dev/sdk/"], ["Pre-filled links", "/dev/2-prefiller/"]] }
];

/** The options as records, with the example filled in. */
function optionsOf(group, form) {
  return group.options.map(([what, ask, level, tools, more]) => ({ what, ask: ask.replaceAll("{form}", form), level, tools, edits: more?.edits ?? Boolean(group.edits) }));
}

const atLeast = (level) => (level === EVERYONE ? "any login" : `${/^[aeiou]/i.test(LEVEL_NAMES[level]) ? "an" : "a"} ${LEVEL_NAMES[level].toLowerCase()} login`);

/** What is still missing before this user can use the option; empty when nothing is. */
function missingFor(option, user) {
  const missing = [];
  if (LEVELS.indexOf(user.level) < option.level) missing.push(atLeast(option.level));
  if (option.edits && !user.editsAllowed) missing.push("edits switched on at login");
  return missing;
}

/** For the what_can_i_do tool. `user`: { level, editsAllowed }, or null before login. */
export function whatCanIDo({ user, topic, origin } = {}) {
  const found = GROUPS.filter((g) => !topic || g.id === topic);
  return {
    loggedIn: Boolean(user),
    ...(user ? { level: user.level, editsAllowed: user.editsAllowed } : {}),
    options: found.map((g) => ({
      topic: g.id,
      title: g.title,
      canDo: optionsOf(g, "our configurator").map((o) => {
        const missing = user ? missingFor(o, user) : [];
        return { what: o.what, say: o.ask, ...(missing.length ? { needs: missing.join(" and ") } : {}) };
      })
    })),
    ...(topic ? {} : { doneInConfigPanel: IN_CONFIG_PANEL.map(([what, page, level]) => ({ what, ...(origin ? { page: `${origin.replace(/\/$/, "")}/dashboard/${page}` } : {}), needs: atLeast(level) })) }),
    byMercura: { ...BY_MERCURA, contact: `${CONTACT.email}, ${CONTACT.helpdesk}, or your Mercura project representative` },
    tellTheUser: "Give a short overview in the user's language: the topics with one or two examples each, starting with what this user can do now. Say what an option with `needs` is waiting for. Offer details on a topic, and offer the dashboard page, which shows every option."
  };
}

/** A few things to say next, for this user. */
export function suggestions(user) {
  const picks = [["quote", 0], ["find", 0], ["form-builder", 1], ["rule-builder", 1], ["rule-builder", 0]];
  return picks
    .map(([id, i]) => optionsOf(GROUPS.find((g) => g.id === id), "our configurator")[i])
    .filter((o) => !missingFor(o, user).length)
    .slice(0, 4)
    .map((o) => o.ask);
}

// ---- the page ------------------------------------------------------------------------------------------------------

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
const link = (href, text, cls = "") => `<a${cls ? ` class="${cls}"` : ""} href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;

const LIGHT = "--ink:#141a2e;--muted:#565d72;--line:#dfe2ec;--bg:#f6f7fb;--card:#fff;--brand:#13234f;--accent:#c24a2e;--ok:#1a7a50;--off:#8a90a2;--soft:#eef1f9";
const DARK = "--ink:#e9ebf3;--muted:#a9afc1;--line:#2d344b;--bg:#0f1322;--card:#171c2e;--brand:#a9bbff;--accent:#ff8a6e;--ok:#4fd19a;--off:#7b8196;--soft:#1f2640";

const CSS = `
:root{color-scheme:light;${LIGHT}}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;${DARK}}}
:root[data-theme=dark]{color-scheme:dark;${DARK}}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}html{scroll-padding-top:16px}
body{margin:0;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;background:var(--bg);color:var(--ink);overflow-wrap:anywhere}
a{color:var(--brand)}:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.wrap{max-width:1160px;margin:0 auto;padding:0 20px}
header{background:#13234f;color:#fff;padding:28px 0 76px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
h1{margin:0 0 4px;font-size:32px;line-height:1.1}header p{margin:0;color:#d3daf0}
.links{display:flex;gap:10px;flex-wrap:wrap}.links a{color:#fff;text-decoration:none;border:1px solid #ffffff66;padding:9px 16px;border-radius:999px;font-size:15px}.links a:hover{background:#ffffff22}
.links a.primary{background:#c24a2e;border-color:#c24a2e}
.jump{display:flex;gap:4px 20px;flex-wrap:wrap;margin-top:18px}.jump a{color:#fff;padding:4px 0}
main.wrap{margin-top:-48px;padding-bottom:48px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.kpi,.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 20px}
.kpi b{display:block;font-size:28px;line-height:1.2}.kpi span{color:var(--muted);font-size:14px}
section{margin-top:36px}h2{margin:0 0 4px;font-size:22px;line-height:1.2}.lead{margin:0 0 14px;color:var(--muted);max-width:75ch}
h3{margin:0;font-size:17px}
.tools{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px}
input[type=search],select{font:inherit;min-height:44px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink)}.tools input{flex:1 1 220px}
.pills{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}.pills button{font:inherit;font-size:15px;min-height:40px;padding:6px 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
.pills button[aria-pressed=true]{background:#13234f;border-color:#13234f;color:#fff}
.cols{columns:2;column-gap:16px}.cols>.card{break-inside:avoid;margin:0 0 16px}.cols.one{columns:1}
.card>p{margin:2px 0 8px;color:var(--muted);font-size:15px}
.opts{list-style:none;margin:0;padding:0}.opts li{padding:11px 0;border-top:1px solid var(--line)}
.what{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.what b{font-weight:600}
.need{flex:none;font-size:13px;color:var(--muted)}
.ask{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;margin-top:6px;padding:9px 12px;min-height:44px;font:inherit;font-size:15px;text-align:left;color:var(--ink);background:var(--soft);border:1px solid transparent;border-radius:10px;cursor:pointer}.ask:hover{border-color:var(--brand)}
.ask i{flex:none;font-style:normal;font-size:14px;font-weight:600;color:var(--brand)}
.grid{display:grid;grid-template-columns:1.4fr 1fr;gap:16px;align-items:start}
.head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}.head .tools{margin:0;flex:0 1 300px;flex-wrap:nowrap}.head input{flex-basis:0}
.forms{list-style:none;margin:0;padding:0;max-height:520px;overflow:auto}.forms li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 2px;border-top:1px solid var(--line)}.forms li:first-child{border-top:0}
.forms b{display:block;font-weight:600}.forms small{color:var(--muted);font-size:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.act{flex:none;display:flex;gap:10px;align-items:center;font-size:14px}.live{color:var(--ok)}.idle{color:var(--muted)}
.btn{text-decoration:none;padding:7px 12px;border:1px solid var(--line);border-radius:8px}.btn:hover{border-color:var(--brand)}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:9px 4px;border-top:1px solid var(--line)}th{color:var(--muted);font-weight:500;border-top:0}.num{text-align:right;font-variant-numeric:tabular-nums}
.empty{color:var(--muted);padding:10px 0}
.panel{list-style:none;margin:0;padding:0;columns:2;column-gap:32px}.panel li{break-inside:avoid;padding:9px 0;display:flex;justify-content:space-between;gap:12px;align-items:baseline;border-bottom:1px solid var(--line)}
.contact{background:#13234f;color:#fff;border-radius:14px;padding:26px 24px;display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:24px}.contact h2{font-size:24px}.contact p{margin:8px 0 0}.contact a{color:#fff;font-weight:600}.contact h3{font-size:16px;margin-bottom:6px}.contact ul+p{font-size:15px;color:#d3daf0}.contact p+h3{margin-top:18px}.contact ul{margin:0;padding-left:18px}.contact li{margin:3px 0}
.docs{display:grid;grid-template-columns:repeat(4,1fr);gap:20px 24px}.docs ul{list-style:none;margin:6px 0 0;padding:0}.docs li{padding:3px 0;font-size:15px}
footer{color:var(--muted);font-size:14px;padding:20px 0 36px;border-top:1px solid var(--line)}
@media (max-width:900px){.kpis,.docs{grid-template-columns:repeat(2,1fr)}.grid,.contact{grid-template-columns:1fr}.cols,.panel{columns:1}}
@media (max-width:520px){h1{font-size:26px}.forms li{flex-wrap:wrap}.head .tools{flex-basis:100%}}
`;

// Runs in the page. Without it every option is still there to read.
const SCRIPT = `{
const $=(id)=>document.getElementById(id),all=(s,p=document)=>[...p.querySelectorAll(s)];
const words=(id)=>$(id).value.trim().toLowerCase().split(/\\s+/).filter(Boolean),has=(t,w)=>w.every((x)=>t.includes(x));
let topic="";
const options=()=>{
  const w=words("find-option"),level=$("level").value;let shown=0,cards=0;
  for(const card of all("#options>.card")){
    let n=0;
    for(const li of all("li",card)){const ok=has(li.dataset.t,w)&&(level===""||Number(li.dataset.level)<=Number(level));li.hidden=!ok;if(ok)n++}
    card.hidden=!n||(topic!==""&&card.dataset.topic!==topic);
    if(!card.hidden){shown+=n;cards++}
  }
  $("options").classList.toggle("one",cards<2);$("no-option").hidden=shown>0;
};
const pick=(t)=>{topic=t;for(const b of all(".pills button"))b.setAttribute("aria-pressed",String(b.dataset.topic===topic));options()};
for(const b of all(".pills button"))b.addEventListener("click",()=>pick(b.dataset.topic));
$("find-option").addEventListener("input",()=>topic===""?options():pick(""));
$("level").addEventListener("change",options);
if(innerWidth<700)pick(all(".pills button")[1].dataset.topic); // on a phone, one topic at a time
const copyOld=(t)=>{const a=document.createElement("textarea");a.value=t;a.style.position="fixed";a.style.opacity="0";document.body.append(a);a.select();let ok=false;try{ok=document.execCommand("copy")}catch{}a.remove();return ok};
for(const b of all(".ask"))b.addEventListener("click",async()=>{
  const text=b.dataset.copy,i=b.querySelector("i");let ok=true;
  try{await navigator.clipboard.writeText(text)}catch{ok=copyOld(text)}
  if(!ok){const r=document.createRange();r.selectNodeContents(b.querySelector("span"));const s=getSelection();s.removeAllRanges();s.addRange(r)}
  i.textContent=ok?"Copied":"Selected";setTimeout(()=>{i.textContent="Copy"},1800);
});
if($("find-form")){
  const forms=()=>{const w=words("find-form"),s=$("state").value;let n=0;for(const li of all("#forms>li")){const ok=has(li.dataset.t,w)&&(s===""||li.dataset.live===s);li.hidden=!ok;if(ok)n++}$("no-form").hidden=n>0};
  $("find-form").addEventListener("input",forms);$("state").addEventListener("change",forms);
}
}`;

/**
 * The dashboard as one self-contained HTML page. `d`: { origin, companyName, configurators, quotes, quoteTotal, generatedAt,
 * deepLinks }. deepLinks: this config-panel is known to have the admin's pages at the addresses in IN_CONFIG_PANEL. The page
 * is made to be shared, so it holds no customer names, no e-mail addresses of customers and nothing about who built it.
 */
export function renderCustomerDashboard(d) {
  const origin = d.origin.replace(/\/$/, "");
  const host = origin.replace(/^https?:\/\//, "");
  const company = d.companyName || host;
  const page = (path) => `${origin}/dashboard${d.deepLinks ? `/${path}` : ""}`;
  const forms = d.configurators ?? [];
  const quotes = d.quotes ?? [];
  const total = d.quoteTotal ?? quotes.length;
  const now = d.generatedAt ?? Date.now();
  const money = (n) => (n == null || n === "" || isNaN(Number(n)) ? "" : Number(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const day = (s) => (isNaN(Date.parse(s)) ? "" : new Date(Date.parse(s)).toISOString().slice(0, 10));
  const since = now - 30 * 864e5;
  const recent = quotes.filter((q) => Date.parse(q.createdAt) >= since).length;
  const atLeastRecent = total > quotes.length && recent === quotes.length && recent > 0;
  const example = forms.find((f) => f.active) ?? forms[0];
  const form = example ? `“${example.name}”` : "our configurator";

  const cards = GROUPS.map((g) => `<div class="card" data-topic="${g.id}"><h3>${esc(g.title)}</h3><p>${esc(g.blurb)}</p><ul class="opts">${optionsOf(g, form).map((o) => {
    const need = [o.level ? LEVEL_NAMES[o.level] : "", o.edits ? "edits on" : ""].filter(Boolean).join(", ");
    return `<li data-level="${o.level}" data-t="${esc(`${o.what} ${o.ask} ${g.title}`.toLowerCase())}"><div class="what"><b>${esc(o.what)}</b>${need ? `<span class="need">${esc(need)}</span>` : ""}</div><button type="button" class="ask" data-copy="${esc(o.ask)}"><span>${esc(o.ask)}</span><i aria-live="polite">Copy</i></button></li>`;
  }).join("")}</ul></div>`).join("");
  const pills = [["", "Everything"], ...GROUPS.map((g) => [g.id, g.title])].map(([id, title]) => `<button type="button" data-topic="${id}" aria-pressed="${id === ""}">${esc(title)}</button>`).join("");
  const formRows = forms.map((f) => `<li data-live="${f.active ? 1 : 0}" data-t="${esc(`${f.name} ${f.description ?? ""}`.toLowerCase())}"><div><b>${esc(f.name)}</b>${f.description ? `<small>${esc(f.description)}</small>` : ""}</div><div class="act"><span class="${f.active ? "live" : "idle"}">${f.active ? "Live" : "Inactive"}</span>${link(`${origin}/dashboard/form-builder/${Number(f.id)}`, "Edit", "btn")}</div></li>`).join("");
  const quoteRows = quotes.slice(0, 8).map((q) => `<tr><td>${d.deepLinks ? link(page(`request/${Number(q.id)}/show`), `#${q.id}`) : `#${esc(q.id)}`}</td><td>${esc(day(q.createdAt))}</td><td class="num">${esc(money(q.total))}</td></tr>`).join("");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(company)}: configurator dashboard</title>
<meta name="claude:search" content="A dashboard for a Mercura config-panel. It lists everything you can ask Claude to do, with examples to copy, and shows the configurators, the latest quotes, the pages of config-panel, who to contact about integrations and frontend work, and the documentation.">
<style>${CSS}</style></head><body>
<header><div class="wrap"><div class="top"><div><h1>${esc(company)}</h1><p>Your configurators, and everything you can do with them</p></div>
<nav class="links" aria-label="Open">${link(`${origin}/dashboard`, "Open config-panel", "primary")}${link(`${origin}/`, "Storefront")}</nav></div>
<nav class="jump" aria-label="On this page"><a href="#do">What you can do</a><a href="#configurators">Configurators and quotes</a><a href="#panel">In config-panel</a><a href="#mercura">Integrations and frontend</a><a href="#docs">Documentation</a></nav></div></header>
<main class="wrap">
<div class="kpis">
<div class="kpi"><b>${forms.length}</b><span>Configurators</span></div>
<div class="kpi"><b>${forms.filter((f) => f.active).length}</b><span>Live in the storefront</span></div>
<div class="kpi"><b>${esc(total)}</b><span>Quotes in total</span></div>
<div class="kpi"><b>${recent}${atLeastRecent ? "+" : ""}</b><span>Quotes in the last 30 days</span></div>
</div>
<section id="do"><h2>What you can do with Claude</h2>
<p class="lead">Copy an example, paste it into Claude and change the words to your own. Claude asks you before it submits a quote or saves a change, and saves how it was on your computer first. Where it says <b>edits on</b>, tick “Allow Claude to edit configurators” when you log in, or tell Claude: “Log in again with edits on.”</p>
<div class="tools"><input id="find-option" type="search" placeholder="Search, for example price or translate" aria-label="Search what you can do"><select id="level" aria-label="Show what a level can do"><option value="">For every level</option><option value="0">For a customer</option><option value="1">For a seller</option><option value="2">For an admin</option><option value="3">For a super admin</option></select></div>
<div class="pills" role="group" aria-label="Topics">${pills}</div>
<div class="cols" id="options">${cards}</div><p class="empty" id="no-option" hidden>Nothing matches. Try another word, or ask Claude: “What can I do here?”</p>
</section>
<section id="configurators"><div class="grid">
<div class="card"><div class="head"><h2>Your configurators</h2>${forms.length > 1 ? `<div class="tools"><input id="find-form" type="search" placeholder="Search" aria-label="Search configurators"><select id="state" aria-label="Show"><option value="">All</option><option value="1">Live</option><option value="0">Inactive</option></select></div>` : ""}</div>
${forms.length ? `<ul class="forms" id="forms">${formRows}</ul><div class="empty" id="no-form" hidden>No configurator matches.</div>` : `<div class="empty">No configurators yet. Tell Claude: “Build a configurator for …”</div>`}</div>
<div class="card"><div class="head"><h2>Latest quotes</h2></div>${quoteRows ? `<table><thead><tr><th>Quote</th><th>Date</th><th class="num">Total</th></tr></thead><tbody>${quoteRows}</tbody></table>` : `<div class="empty">No quotes yet.</div>`}
<p>${link(page("request"), "See all quotes in config-panel")}</p></div>
</div></section>
<section id="panel"><h2>What you do in config-panel itself</h2>
<p class="lead">Claude cannot do these. ${d.deepLinks ? "Each link opens the right page." : "Open config-panel and find them in the menu."}</p>
<div class="card"><ul class="panel">${IN_CONFIG_PANEL.map(([what, path, level]) => `<li>${d.deepLinks ? link(page(path), what) : `<span>${esc(what)}</span>`}<span class="need">${LEVEL_NAMES[level]}</span></li>`).join("")}</ul></div></section>
<section id="mercura"><div class="contact"><div><h2>${esc(BY_MERCURA.title)}</h2><p>${esc(BY_MERCURA.text)}</p>
<p>E-mail <a href="mailto:${CONTACT.email}">${CONTACT.email}</a>, use ${link(CONTACT.helpdesk, "helpdesk.mercura.io")}, or ask your Mercura project representative.</p>
<h3>Tell us</h3><ul>${BY_MERCURA.tell.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
${BY_MERCURA.work.map((w) => `<div><h3>${esc(w.title)}</h3><ul>${w.covers.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${w.title === "Frontend work" ? `<p>${esc(BY_MERCURA.yourself)}</p>` : ""}</div>`).join("\n")}</div></section>
<section id="docs"><h2>Documentation</h2><p class="lead">${link(`${DOCS_BASE}/introduction`, "docs.config.mercura.io")}</p>
<div class="docs">${DOCS_SECTIONS.map((s) => `<div><h3>${esc(s.title)}</h3><ul>${s.links.map(([t, p]) => `<li>${link(DOCS_BASE + p, t)}</li>`).join("")}</ul></div>`).join("")}</div></section>
</main>
<footer><div class="wrap">Made ${esc(new Date(now).toISOString().slice(0, 16).replace("T", " "))} UTC from ${esc(host)}. The numbers are from that moment; config-panel has the current ones.</div></footer>
<script>${SCRIPT}</script>
</body></html>`;
}
