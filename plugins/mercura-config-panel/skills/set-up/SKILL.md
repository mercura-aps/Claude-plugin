---
name: set-up
description: Help a user get the Mercura config-panel plugin working. Use when the user asks how to install, set up or update it, when the config-panel tools (such as connection_status) are not available, when there is no login link or it does not open, or when the plugin does not start.
---

# Set up the plugin, or find out why it does not start

First look whether you have the tool `connection_status`.

**You have it:** the plugin runs. Call it. If it returns `loginUrl`, give the user that link, then call it again with `waitSeconds: 150`. Never ask for the password in the conversation.

**You do not have it:** the plugin's program is not running here. Go through these with the user, one at a time, in their language:

1. **Where are they?** The program runs only on the user's own computer: in a Cowork task in the Claude desktop app that runs on that computer, or in Claude Code. In an ordinary chat, on the web or on a phone you can see this text, but the tools are missing. Ask them to start a new Cowork task and write "Log me in to config-panel".
2. **Is Node.js there?** It needs Node.js 22 or newer from https://nodejs.org/en/download. If you can run commands on their computer, check with `node --version`. After installing it, they quit Claude completely, open it again and start a new task.
3. **Is the plugin on?** Under Plugins (or Customize → Plugins), "Mercura config-panel" must be listed and switched on.
4. **Still nothing?** They contact Mercura: support@mercura.io or https://helpdesk.mercura.io. Offer to write the message: what they see, Windows or Mac, and the Node.js version.

Do not work around it by calling config-panel yourself, in a browser or with a script.

## A new version

Remove the old plugin from the list and upload the new zip. If the company's owner added the plugin for everyone, the owner uploads the new version. Backups are in the folder "Mercura config-panel backups" in the user's home folder and stay.
