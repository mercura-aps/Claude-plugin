---
name: customer-dashboard
description: Build a shareable dashboard page for a Mercura config-panel that shows everything the user can do through Claude with examples to copy, their configurators, quote figures, links into config-panel, who to contact about integrations and frontend work, and the documentation. Use when the user asks for a dashboard, a customer portal, an overview or start page, a guide for colleagues, or a page with all options.
---

# Customer dashboard

1. Call `connection_status`; the user must be logged in to the right config-panel. If it gives a login link, send it, then call it again with `waitSeconds: 150`.
2. Call `build_customer_dashboard`, with `companyName` when you know the company's name. Without it the page is titled with the config-panel's address.
3. Write the `html` to a file unchanged and publish it as a page; give the user the link. It is private until they share it. If you cannot publish pages here, give them the file.
4. Say in two lines what is on it:
   - everything they can ask Claude, by topic, with examples to copy and what level each needs;
   - their configurators and latest quotes (numbers, dates and totals only, no customer names or e-mail addresses), what they do in config-panel itself, and that integrations and frontend work are done by Mercura, with the contact.
5. The figures are a snapshot. To refresh, run the tool again and republish the same page.

Do not add buttons or options to the page that the plugin does not have. For something the user misses, look at `what_can_i_do` first.
