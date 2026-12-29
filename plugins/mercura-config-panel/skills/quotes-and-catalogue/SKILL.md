---
name: quotes-and-catalogue
description: Look up quotes, drafts, products, countries and languages in the user's Mercura config-panel. Use when the user asks about existing quotes or orders ("what did we quote Acme", "last week's quotes", "total of quote 1234"), wants to reopen or copy a quote, or asks about products, SKUs or prices in the catalogue.
---

# Quotes and catalogue

## Quotes

- `list_quotes` (newest first, pages of up to 100). Customers see their own quotes; sellers and admins see every quote of the company.
- To find one, pass `search`: part of a customer's name or e-mail, a quote number, a date (`2026-11-26`) or a month (`2026-11`). `status` is `open`, `closed`, `order` or `lost`. If the answer has a `note`, not every quote was looked through: say so before you conclude that a quote does not exist.
- `get_quote` with the id: customer, request fields, totals and each configured line with its answers.
- Totals include VAT; `vatIncluded` is the VAT part. For a net figure subtract it: never add VAT on top.
- To change a submitted quote, `copy_quote` starts a new quote from it (see the configure-and-quote skill). A submitted quote itself cannot be edited here; its status, notes and e-mail are changed in config-panel, at `<config-panel address>/dashboard/request/<id>/edit`.

## Drafts

- `get_draft` reads a saved draft; `open_draft` continues it.

## Catalogue

- `list_products` (needs a seller or admin login) pages through products with SKU, name and price rows per country (`countryId`; `get_localizations` names the countries). `search` finds part of a SKU or name. When the answer has a `total`, it searched the whole catalogue; without one (a seller's login, or config-panel before 1.116.0) it only looked at the first products and has no prices, so do not conclude that a product does not exist.
- A product's price on a quote can differ from its list price: discount groups, rules and realtime prices apply. For "what would this cost", configure it (configure-and-quote) instead of reading list prices.

## Pitfall: integrations and frontend work

Mercura does both: connecting config-panel to another system (ERP, CRM, webshop...), webhooks, automatic syncs, single sign-on and API access; and a new design, the configurator inside the user's own website, custom code and new kinds of questions. Do not try them here or build a workaround: follow the integrations-and-frontend skill, which says who to contact.

Report figures as config-panel returns them, with the currency, and say which page you looked at when a list was long.
