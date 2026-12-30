# Proposal: building a configurator with simple prompts

> A suggestion for discussion, not a decision. Nothing in the plugin changes with this document. It is based on 1.5.0 and checked against the code of 1.5.1 (pull request 3), so file references are to that version. Changing existing configurators is out of scope here.

## The problem

The goal: someone with no AI experience writes "I want a configurator for automatic doors, my company is X", answers a few questions, and gets something they can show to their own customers.

We tried this with two simulated buyers, one conversation of four short messages each, against the simulated config-panel. It is a small sample, but both ended in the same place:

| What the buyer expects | What they got |
|---|---|
| To see it | A link to the form builder. The configurator is inactive, so the storefront does not open it. |
| Their pictures, logo and colours | Not offered, although `preview_appearance` and `preview_media_upload` exist. |
| A price that follows size and products | Fixed, invented prices. No products, calculations or parts list, and none were proposed. |
| The product on screen as they choose | "Contact Mercura". |
| To be finished | Still approving separate parts after four messages. |

What already works well: with a website address, a first draft with real models came within about a minute; Claude always said which prices it had made up; nothing was saved without a yes.

## The proposal in short

Keep one plugin and one server. Add a guided way to build, which starts from a template instead of an empty form, and move the checks that matter from the skills into code.

| Layer | Does | Lives in |
|---|---|---|
| Conversation | Asks one question at a time, in the buyer's words | `skills/` |
| Business actions | A few tools named after what the user wants | `server/`, on top of today's tools |
| Safety | Permission, preview, trial, backup, undo, warnings | `server/`, never only in a skill |
| Data | The only source of truth | config-panel |

## Suggested changes

### 1. An interview, one step at a time

A new skill, `guided-build`, for "I want a configurator for...". `build-configurator` stays for admins who know what they want.

1. **Company:** ask for the website, or search for it when only a name is given. Read products, sizes, logo and colours.
2. **Template:** propose the closest one and say what it includes.
3. **What they sell:** models, sizes and options, with what was found already filled in.
4. **Prices:** their list, or clearly marked example prices.
5. **Look:** logo, colours and pictures.
6. **Review:** one summary, one yes, one link to look at.

Rules for the conversation: one question per message, each with a suggested answer; "you decide" is a valid answer; no "rule", "inactive", "element" or HTTP codes.

### 2. Templates instead of an empty form

This is the change that would help most. A template is a finished configurator for one kind of product: questions, rules, calculations, parts list, quote document and, where it makes sense, a 3D view. Mercura's own demos could be the starting point.

- Claude changes data: products, prices, texts, brand, and which parts are used.
- Claude does not write the 3D view or any other code. Mercura maintains it, and it reads the answers from the form. This keeps the rule in `integrations-and-frontend`: no home-made frontends. That skill would only need to say that a template's own 3D view is available.
- Each template says what may be changed and what must stay, and carries its own test cases.

### 3. A few actions at the level of the buyer

Today, building means combining many of the 59 tools. Three new tools could cover the guided path:

| Tool | Does |
|---|---|
| `list_templates` | The templates, with what each includes and what it needs to know |
| `preview_from_template` | Template + company data → one preview of everything: form, rules, products, prices and look |
| `get_preview_link` | A link to see the result before it is live |

One preview and one yes would replace a separate approval for each part. The existing tools stay for everything else.

### 4. Checks in code, not only in the skills

A skill is advice that Claude may miss. What must always hold belongs in the server. Examples from building:

- **A default answer is lost without a warning.** When a new configurator is created, `isDefault` on a `radio` or `select` option is saved as `is_default`, which only works for `checkbox` (`#buildStructure` in `server/index.mjs`). `preview_form_structure` already refuses this; creating should do the same, or set the default correctly.
- **Rules cannot be tried together before going live.** While a configurator is inactive, `trial_change` leaves out the rules already on it (`server/trial.mjs` says so), but the skill advises keeping it inactive until it is checked.
- **"Verified" on a new configurator** means that the number of steps and questions matches. It could also run the template's test cases in the storefront engine and compare price and visible questions.

### 5. Backups in config-panel

Backups are now files on one person's computer, so a colleague cannot undo a change and a lost laptop loses the history. Storing them in config-panel would fix both. Local files can stay as a second copy. This needs work in config-panel, not only here.

### 6. Tests that look like real use

- **A real config-panel before each release.** Run the main path on a sandbox: create, add rules, look at it in the storefront, undo.
- **10 to 15 fixed conversations.** Short messages from people without experience ("you decide", "I don't understand"), each in a clean Claude session with only this plugin. Check the end result: does the link open, is the price right, how many messages did it take?
- **One missing case in `server/test/changes.ts`:** create a configurator and add a rule to it. That is the first thing a new customer does.

### 7. One source for the server

The shipped `server/index.mjs` is edited by hand, while `server/src` is still 0.1.1. The build now refuses to overwrite it, which prevents the accident, but two versions remain. Either split the shipped file back into `src` and build from it, or remove `src`. It is better done before new tools are added.

## Suggested order

1. **Base:** one source, the lost default, the missing test, and the run on a sandbox.
2. **One template, end to end:** until a buyer gets a link they can show. Measure what it costs to turn a demo into a template.
3. **The interview** on top of that template, tested with the fixed conversations.
4. **More templates,** only when the first one is used.

## Not proposed

- **A second plugin with its own code.** Login, preview, backup and undo would have to be maintained twice.
- **Several agents working together.** None of the problems above come from having only one.
- **Letting Claude write 3D or storefront code for customers.** It is hard to test, and prices could be shown wrong.

## Questions to decide

1. Where do templates live? This repository is public, so their rules and prices would be too.
2. Can config-panel show an inactive configurator through a private link?
3. Can a template's 3D view run in the standard storefront, or does it need its own hosting?
4. Who prepares country, currency and language? The plugin cannot add them today.
