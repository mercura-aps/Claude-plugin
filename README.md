# Mercura config-panel plugin for Claude

The source repository of **Mercura config-panel**, a Claude plugin Mercura's customers install to work with their config-panel from Claude: configure and quote, look up quotes and the catalogue, and (admins) work in the form builder, rule builder, BoM builder, document templates and the rest, with a preview, a confirmation and a local backup for every change. For customers: see [plugins/mercura-config-panel/README.md](plugins/mercura-config-panel/README.md).

Install from this repository as a marketplace:

```
/plugin install mercura-config-panel --marketplace mercura-aps/Claude-plugin
```

## Layout

```
.claude-plugin/marketplace.json            the "mercura" marketplace (this repository)
plugins/mercura-config-panel/              the plugin, as submitted to the Claude plugin directory
  .claude-plugin/plugin.json               manifest: name, version and the MCP server
  commands/                                /mercura-config-panel:login and :help
  skills/                                  configure-and-quote, quotes-and-catalogue, edit-configurator,
                                           guided-build, build-configurator, customer-dashboard,
                                           integrations-and-frontend, set-up
  server/index.mjs                         the plugin's own code, readable; edited here since 0.2.1
  server/admin-api.mjs                     config-panel's JSON admin API (1.116.0 and newer), used by index.mjs
  server/builders.mjs                      changes in the form builder, rule builder and BoM builder
  server/trial.mjs                         tries a change in the storefront's engine before it is saved
  server/backups.mjs                       the backups on the user's computer
  server/dashboard.mjs                     the list of what a user can do, and the dashboard page that shows it
  server/vendor.min.mjs                    built: Mercura's form SDK and open-source libraries, minified
  server/THIRD_PARTY_NOTICES.txt           built: licences of what vendor.min.mjs contains
  README.md, LICENSE
server/                                    tests, and the MCP server's first source (not part of the installed plugin)
  src/                                     0.1.1: does not have what index.mjs got since, so do not build from it
  src/session.ts                           login with username + password; session cookie + CSRF, in memory only
  src/engine/                              Mercura's form SDK run headless (polyfill, fetch gateway, quote)
  src/admin/                               admin reads, previewed edits, backups, restore
  src/tools.ts, src/index.ts               the MCP tools and server
  src/vendor.ts                            the third-party APIs the code uses (built into vendor.min.mjs)
  scripts/fetch-sdk.mjs                    fetches the form SDK from Mercura's registry into vendor/ (not committed)
  scripts/release.mjs                      makes the zip, guide and e-mail for a customer
  test/                                    mock config-panel (two versions) + end-to-end tests
docs/setup-guide.html                      the set-up guide customers get with the zip
docs/customer-email.txt                    the e-mail that goes with it
docs/PLAN.md                               design, decisions, what is verified, roadmap
docs/SUBMISSION.md                         how to submit to the Claude plugin directory, with the answers
```

## config-panel versions

config-panel 1.116.0 replaced the admin's Backpack pages with a JSON API under `/dashboard/api`. The plugin asks for each resource at its new address first and uses the old route only where the new one is not there, so it works with config-panel from before and since.

## Send it to a customer (Mercura)

```bash
cd server
npm run release                             # for any customer
npm run release -- acme.config.mercura.io   # the same, with that customer's address filled in on the login page
```

This runs every check, builds the zip, starts the plugin from the finished zip, and puts three files in `release/<version>/` (or `release/<version> for <address>/`): the zip, `Set up Mercura in Claude.html` and `E-mail to the customer.txt`. Attach the first two to the e-mail. Nothing is sent or published, and nothing is built when a check fails.

Zip the plugin only this way: Claude refuses a zip that has other files next to the plugin folder. Change the guide and the e-mail in `docs/`.

## Develop and release (Mercura)

Needs Node 22+ and read access to Mercura's registry (`npm.pkg.mercura.io`) for the form SDK.

```bash
cd server
node scripts/fetch-sdk.mjs     # newest form SDK into vendor/ (pass exact versions to pin)
npm install
npm run typecheck
npm test                       # runs the shipped server against a mock config-panel, once as before 1.116.0 and once as since
claude --plugin-dir ../plugins/mercura-config-panel   # try it in Claude Code without installing
```

To release:

1. Raise `version` in `plugins/mercura-config-panel/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` and `VERSION` in `server/index.mjs`.
2. `cd server && npm run release`. It stops when the versions differ or a check fails.
3. Send the files to customers who use the zip.
4. Commit and push. The plugin directory picks up the new version from the tracked branch; it is reviewed again before it goes live.

A new tool also needs a line in `GROUPS` in `server/dashboard.mjs`: the dashboard, `what_can_i_do` and the suggestions after login all read that list, and `npm test` fails for a tool that is not in it. A tool that changes something also needs a backup (see `apply` in `server/index.mjs`) and a line in `server/test/changes.ts`.

`server/vendor/` (the unminified SDK) is never committed. The form SDK reaches the public repository only as part of the minified `vendor.min.mjs`.
