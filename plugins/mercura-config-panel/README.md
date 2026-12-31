# Mercura config-panel for Claude

Work with your Mercura configurators from Claude, in Cowork in the Claude desktop app, or in Claude Code:

- **Configure and quote**: pick a configurator, answer its questions in a conversation, see the live price, save a draft or submit the quote. Claude runs the same engine as your storefront, so your rules, required answers and prices apply exactly.
- **Look things up**: your quotes and drafts, a quote's lines and totals, products and their prices, countries and languages.
- **Form builder (admins)**: build configurators; add, move, change, hide or remove steps, questions and options; rename, translate and re-price.
- **Rule builder (admins)**: have rules explained; write, change, switch and delete them; try a change before it is saved.
- **BoM builder (admins)**: the parts list on your quotes, with its tables, columns, rows and summary.
- **Document templates (admins)**: add, change and delete the quote documents your customers receive.
- **Everything around them (admins)**: products and prices, VAT, discount groups, categories, pictures, users and the storefront's look.
- **Backups and undo**: before every change, how it was is saved on your own computer. Every change is previewed and needs your confirmation.
- **See all of it on one page**: ask for your dashboard. It lists everything you can ask Claude, with examples to copy, next to your configurators and latest quotes.

## Requirements

- The Claude desktop app with a plan that includes Cowork, or Claude Code. The plugin runs on your computer, so it does not work in an ordinary chat, on the web or on a phone.
- [Node.js](https://nodejs.org/en/download) 22 or newer. After installing it, quit Claude completely and open it again.
- Your config-panel address, username and password.

## Install and log in

1. Install the plugin:
   - **Claude desktop app, with the `.zip` file from Mercura**: open **Plugins** (or **Customize → Plugins**), choose **Add** (or **New**) → **Upload plugin**, and select the file. Do not unpack it. If you do not see **Upload plugin**, the owner of your company's Claude account has to allow it, or can add the plugin for everyone.
   - **Claude Code**: `/plugin install mercura-config-panel --marketplace mercura-aps/Claude-plugin`
2. Start a new task in Cowork (or a session in Claude Code) and write "Log me in to config-panel", or run `/mercura-config-panel:login`. Claude replies with a **login link**.
3. Open the link. It is a small page that runs on your own computer, not a website. Enter:

   | Field | What to enter |
   |---|---|
   | config-panel address | The address you log in to config-panel at, e.g. `acme.config.mercura.io` |
   | Username or e-mail | Your config-panel login |
   | Password | Goes straight from your computer to your config-panel. It is never shown to Claude. It is saved on your computer only while **Remember me** is ticked. |
   | Allow Claude to edit configurators | Admins only, off by default. Tick it to let Claude change configurators, always after you confirm each change. |
   | Remember me on this computer | Optional, ticked at first: untick it on a shared computer. Saves your password in your computer's password store (macOS Keychain, Windows Credential Manager or the Linux keyring) so you stay logged in when Claude restarts. |

4. Go back to Claude. It notices that you have logged in.

You log in once per Claude session; the page remembers your address and username for next time. To switch user or turn edits on or off, ask Claude to "log in again". Never type your password into the chat. If you did, change it in config-panel.

## Try it

- "What can I do here?" (or `/mercura-config-panel:help`)
- "Build our dashboard page."
- "Which configurators do we have?"
- "I want a configurator for garden sheds. My company is Acme Sheds, acme.example." (admins, with edits on) Claude asks a few questions and builds a first version.
- "Configure a 24-month Business support plan for 40 users in manufacturing and tell me the price."
- "Make that a quote for Ada Lovelace at Analytical Engines, ada@example.com."
- "Find our latest quotes for Analytical Engines."
- "Rename the option Essential to Essential+ and raise its Danish price to 259." (admins, with edits on)
- "Hide the colour question when the material is steel, and let me try it first." (admins, with edits on)
- "Undo the last change." (admins, with edits on)

## Integrations and frontend work: done by Mercura

**Integrations** are any connection between config-panel and another system (ERP, CRM, PIM, accounting, webshop), webhooks, automatic imports, exports and syncs, live prices from another system, single sign-on, and API or developer access.

**Frontend work** is a new design or layout of the storefront, the configurator inside your own website, new kinds of questions, pages or displays, and custom code or styling. Colours, logo, fonts and texts you can change yourself.

Mercura does both, and Claude will not try them.

Contact [support@mercura.io](mailto:support@mercura.io), use [helpdesk.mercura.io](https://helpdesk.mercura.io), or ask your Mercura project representative. Claude can write the message for you. Tell us what you want to reach, which system or website it is, and when you need it; for an integration also what should move, in which direction and how often.

## Good to know

- Claude acts as you: it sees and does only what your config-panel user may.
- You log in once per Claude session. The session is kept in memory only. Your password is kept in memory too, unless **Remember me on this computer** is ticked (see below).
- Prices include VAT and depend on the country.
- Claude never submits a quote or saves a change without asking you first. If how it was cannot be saved on your computer first, a change to your config-panel's setup is not made.
- Backups are in the folder **Mercura config-panel backups** in your home folder. Ask Claude to list them or to put one back. They stay when you update or remove the plugin.
- What undo cannot do: take back a submitted quote, or delete a configurator or product property that was new. A draft's backup is for looking up, not for putting back. Something that was deleted comes back with a new id, and a deleted user comes back without the old password. With config-panel older than 1.116.0, products and the settings of a deleted template are saved, but not put back by Claude.
- Claude can let shoppers repeat a step, but cannot fill in repeated steps itself yet. Use the storefront or config-panel for that.

## When something does not work

- **Claude says it has no config-panel tools, or gives no login link**: check that you are in a Cowork task on your own computer (not in a chat) or in Claude Code, that Node.js 22 or newer is installed, and that you quit and reopened Claude after installing it.
- **Your Mac unpacked the zip**: Safari does that by itself. Turn off **Settings → General → Open "safe" files after downloading** in Safari, and download it again.
- **A new version**: remove the old plugin in **Plugins** and upload the new zip. If an owner added it for your company, the owner chooses **Upload new version**.

## What the plugin runs, sends and stores

- **Runs**: one local program, `node server/index.mjs` (an MCP server), which Claude starts and stops. It installs nothing and downloads no code.
  - **Login page**: while you are not logged in, it serves the login page on your computer only (`127.0.0.1`, a random port, and a random one-time link that stops working after you log in).
  - **Your computer's password store, only while "Remember me on this computer" is ticked**: to save, read or delete your password there, it runs the operating system's own password tool: `/usr/bin/security` on macOS (Keychain), `powershell.exe` with Windows' PasswordVault on Windows (Credential Manager), or `secret-tool` on Linux (the system keyring). It runs no other programs.
  - **Its code**: `server/index.mjs`, `server/admin-api.mjs`, `server/builders.mjs`, `server/trial.mjs`, `server/backups.mjs` and `server/dashboard.mjs` are the plugin's own code, readable as is. `server/vendor.min.mjs` holds the third-party code it uses: Mercura's form SDK (the engine of config-panel's storefront) and the open-source packages listed with their licences in `server/THIRD_PARTY_NOTICES.txt`.
- **Connects to**:
  - **Your config-panel**: the address you enter on the login page, over HTTPS. This is where it sends your login and everything Claude does for you.
  - **Amazon S3, only when an admin uploads a file to the media library**: the file goes to the Amazon S3 storage address that your config-panel names for the upload, and to nothing else. The plugin refuses any address that is not `https://` on `amazonaws.com`.
  - **The address of a media file, only before an admin deletes it**: the plugin downloads the file from the address your config-panel gives for it, usually Amazon S3, to keep a copy. It sends no login there.
  - **Addresses your configurator itself loads**: when Claude runs a configurator, the form SDK may load what that configurator is set up to load from other addresses, the same way your storefront does in a browser. Your login and session are only ever sent to your config-panel.
  - **Nothing else**: it sends nothing to Mercura's other systems, to Anthropic or to anyone else, and it has no telemetry. The dashboard links to Mercura's documentation at `docs.config.mercura.io` and its helpdesk at `helpdesk.mercura.io`, but the plugin does not fetch them.
- **Sends to your config-panel**: your username and password to its login page; then what you ask Claude to do: reading configurators, quotes, products and settings; the answers of a configuration; a quote's customer details when you submit it; and changes you confirm, which for admins include configurators, rules, bills of materials, document templates, products, prices, VAT, discount groups, categories, media, users and appearance.
- **Reads from your computer**: files you ask Claude to upload, from the full path you give: a picture, font or document for the media library, or a document template. Only the file types the upload accepts are read. It also reads what it stored itself (below).
- **Shows Claude**: what those requests return, so configurator content, prices, users, and the names and e-mail addresses in quotes you look up enter your Claude conversation. Your password does not.
- **Stores on your computer**, in the plugin's data folder (`~/.claude/plugins/data/`, or `~/.config-panel-plugin` if Claude doesn't provide one) unless another place is named. Claude may delete the data folder when you remove the plugin; otherwise everything is kept until you delete it:
  - **Your login details**: `login.json`, readable only by you. It holds your config-panel address, username, whether edits were allowed, and whether you ticked "Remember me". It never holds your password. It is used to pre-fill the login page.
  - **Your password, only while "Remember me on this computer" is ticked**: saved in your operating system's password store (macOS Keychain, Windows Credential Manager or the Linux keyring) under the name `mercura-config-panel`, so you stay logged in when Claude restarts. Log in again without the box ticked, or delete the `mercura-config-panel` entry in that store, and it is removed. Without the box, your password stays in memory only and is gone when the session ends.
  - **Backups**, in `Mercura config-panel backups` in your home folder, readable only by you: before each change you confirm, how that was. Configurators, rules, parts lists, products, prices, VAT, discount groups, categories, appearance and template settings are saved as JSON, and template and media files as copies. A backup of a user holds their name, username, e-mail and level, never a password. A backup of a draft holds what was in the draft, which can include a customer's name and e-mail. Backups are never sent anywhere, except back to your config-panel when you ask to put one back.
  - **Downloaded templates**: a document template you ask Claude to download is saved in the data folder, or at the full path you give.
  - **Your session**: the config-panel session is never stored; it is kept in memory only.

## Licence

Proprietary, © Mercura ApS: see [LICENSE](LICENSE). Open-source components: [server/THIRD_PARTY_NOTICES.txt](server/THIRD_PARTY_NOTICES.txt).

Questions or problems: [support@mercura.io](mailto:support@mercura.io), [helpdesk.mercura.io](https://helpdesk.mercura.io) or your Mercura implementation partner.
