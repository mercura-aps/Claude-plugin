---
name: integrations-and-frontend
description: What to do when a user wants to connect Mercura config-panel to another system, or wants frontend work on the storefront. Mercura does both, so the user has to contact Mercura. Use when the user asks for an integration, a connection to an ERP, CRM, PIM, accounting system or webshop, webhooks, Zapier or Make, an automatic or nightly sync or export, live prices from another system, single sign-on, API keys or developer access, and when they ask for a new design or layout of the storefront, the configurator inside their own website, custom code or CSS, new kinds of questions or pages, or 3D displays.
---

# Integrations and frontend work: contact Mercura

**Mercura does integrations and frontend work. You and the user cannot do them from here.** This is a pitfall because parts of it look possible: config-panel has settings pages for webhooks and single sign-on, and you could write a script or a web page. Do not. A half-made integration can send customer data to the wrong place or stop without anyone noticing, and a home-made frontend can show wrong prices.

## What counts as an integration

- Another system that reads from or writes to config-panel: ERP, CRM, PIM, accounting, webshop, Zapier, Make.
- Webhooks, and anything that runs by itself: automatic or scheduled imports, exports and syncs.
- Prices or stock looked up live in another system.
- Single sign-on (Microsoft Entra, Google, Okta...).
- API keys and developer access.

## What counts as frontend work

- A new design or layout of the storefront.
- The configurator inside the user's own website, or a storefront of their own.
- New kinds of questions, buttons or pages, 3D and other special displays.
- Custom code, CSS or scripts.

## What you can do yourself

With a preview and the user's yes:

- Change colours, logo, fonts and texts of the storefront (`preview_appearance`), pictures, categories, and everything in the form builder, rule builder, BoM builder and document templates.
- Add or update products and prices once, from a list the user gives you.
- Read quotes, so that the user can use the numbers elsewhere.

If the user wants one of these to happen again and again by itself, it is an integration.

## What to do

1. Say it plainly, in the user's language: "Mercura does this. Please contact them, and they will do it with you."
2. Give the contact: **support@mercura.io**, **https://helpdesk.mercura.io**, or their Mercura project representative.
3. Offer to write the message. Ask only for what is missing:
   - what they want to reach, and for whom;
   - which system or website it is;
   - for an integration: what should move, in which direction, how often or on which event;
   - for frontend work: which page or question, what should look or work differently, and an example if they have one;
   - when it is needed, and who knows the other side.
4. Leave passwords, API keys and customer data out of the message. If someone needs them, Mercura says how to share them.
5. Offer what you can do now, such as adding the products once from a list, or changing the colours.

Do not promise a price, a date or that it is possible: Mercura answers that. Do not write a script, a webhook receiver, a scheduled task, a web page or CSS instead, and do not call config-panel's API outside this plugin's tools.

If the user only wants to understand how it works, the documentation is at https://docs.config.mercura.io/settings/7-webhooks/ and https://docs.config.mercura.io/dev/.
