---
name: edit-configurator
description: For config-panel admins, change an existing configurator in Mercura config-panel, as its form builder, rule builder and BoM builder do. Covers labels, help texts and translations; adding, moving, hiding and removing steps, questions and options; required or optional, limits and defaults; option prices per country; changing, switching and deleting rules; the parts list; and undoing any earlier change from a backup. Use when an admin asks to rename, reprice, add, move, remove, hide, require, translate or fix something in a configurator, to look at or change its rules or parts list, or to undo a change.
---

# Change a configurator (admins)

A change goes live for every shopper as soon as it is saved (the storefront may take up to 10 minutes to show it). The plugin protects against mistakes: preview → confirm → backup → save → check. Never skip the confirmation.

If the tools that change things (`preview_form_edit`, `apply_form_change`) are missing, edits are switched off: call `connection_status` with `newLogin: true` and give the user the login link **right away**, before you wait or do anything else. Ask them to log in again with **Allow Claude to edit configurators** ticked. It needs an admin login.

## Which tool

| The user wants to | Tool |
|---|---|
| Change names, help texts, translations, hidden or shown, required, limits, defaults, option prices | `preview_form_edit` |
| Add questions or options; move steps, questions or options; change a question's type; let a step repeat; choose an option's products or pictures; remove something | `preview_form_structure` |
| Add whole new steps | `preview_add_configurator_steps` |
| Change the configurator's own name, live/offline, categories or header pictures | `preview_form_settings` |
| Change a rule's name, condition, effects or order | `get_rule`, `preview_change_rule` |
| Switch a rule on or off / delete it / write a new one | `preview_rule_switch` / `preview_remove_rule` / `preview_create_rule` (see build-configurator) |
| Change the parts list | `get_bom`, `preview_bom` |
| Undo | `list_backups`, `preview_restore` |

## Steps

1. `get_form_outline` with the form id. Find the exact group, element and option ids, and the country ids for prices. If the user's words match several things, ask which.
2. `list_rules` when the change touches visibility, required state or prices: a rule may show, hide, require or price the same thing and undo the edit at runtime. Mention any such rule to the user.
3. Call the preview tool, with all related changes in one call. Nothing is saved.
4. Show the user what changes and every `warning` as returned, then ask: "Shall I save this?"
5. Offer to try it first: `trial_change` with the same `confirmationToken` and a few typical answers runs the storefront's own form engine on this computer, on the live and on the changed configurator, and lists what differs. It saves nothing and keeps the token valid. The parts list and the configurator's own settings cannot be tried this way.
6. Only after an explicit yes: `apply_form_change` with the `confirmationToken`. A token works once and expires after 30 minutes.
7. Report the result:
   - whether the check after saving passed; name any `mismatches`, which config-panel did not keep;
   - that it can be undone (`backupId`);
   - an error that the configurator "changed since the preview" means someone else saved it. Preview again; do not reuse the old token.

## Rules of thumb

- **Hiding is not optional.** An element hidden with `active: false` that is still `required` blocks the quote with no visible error, and so does a required element in a hidden step. When you hide one, also set `state: "open"` in the same call. The preview warns when you did not: preview again, do not save it.
- **An option linked to a product** is shown for as long as the product is active, so hiding the option does nothing and the plugin refuses it. Hide it with a rule (`preview_create_rule`, always-true condition, effect `hide` on the option), and tell the user it is a rule they can switch off again.
- **Hide rather than remove** when the user may want it back. What a rule still uses cannot be removed: change or delete the rule first, after asking.
- **Prices** are per country, in major units, **VAT included**. A country without a price row prices the option at 0: when the user gives one price, ask about the other countries in the outline. An option linked to a product takes the product's price; change that in the catalogue instead.
- **Min and max** of number elements are whole numbers (use mm rather than m).
- **Defaults**: for select and radio, `defaultValue` is an option id; for checkboxes use `isDefault` on the options.
- **Translations** use config-panel's keys, e.g. `{"da_label": "Bredde", "de_sub_text": "…"}`. A new name does not change them: shoppers in those languages keep seeing the old one. When a warning lists such translations, offer the new texts and preview the name and the translations together.
- **Changing a rule**: `condition` replaces the whole condition, so start from the one `get_rule` returns. To change an effect, remove it and add the new one in the same call.
- **Not possible here**: copying or deleting a configurator, and sorting rules into categories. Say so and link to config-panel: `<config-panel address>/dashboard/form-builder/<form id>`.

- **Making it visible to shoppers** (`active: true` in `preview_form_settings`) always takes a yes of its own, also when the user asked for it in those words. Preview it, tell them which prices, sizes and texts are still examples or missing, ask whether it can go live like that, and end your turn there.

## Undo

- Every change saves how things were on this computer first, in the folder "Mercura config-panel backups" in the user's home folder. The answer of `apply_form_change` has the `backupId`.
- `list_backups` with `formId` lists the backups of one configurator (steps, settings, rules, parts list); with `kind` those of products, users, templates and so on; without either, all of them.
- `preview_restore` with a `backupId` shows what would change back. Show it, ask, then `apply_form_change`. Restoring saves a fresh backup first, so it can be undone too.
- Undoing something that was new deletes it. Undoing a deletion makes it again, with a new id.
- To go back several changes, restore them one at a time, newest first.
- If a change stops halfway, the error names the backup: offer to put it back.

## Pitfall: integrations and frontend work

Mercura does both: connecting config-panel to another system, webhooks, automatic syncs, single sign-on and API access; and a new design, the configurator inside the user's own website, custom code and new kinds of questions. Do not try them here or build a workaround: follow the integrations-and-frontend skill, which says who to contact.
