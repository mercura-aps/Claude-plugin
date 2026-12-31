---
name: guided-build
description: Build a first configurator together with someone who knows their products but not config-panel, one question at a time. Use when the user says what they sell and wants a configurator for it, in a few words ("I want a configurator for automatic doors, my company is X", "make me a configurator", "can my customers choose and see the price?"), or answers "you decide" or "I don't know" while one is being built. For a user who already gives the steps, options and rules they want, use build-configurator instead.
---

# Build a first configurator, one question at a time

The user knows their products. You know config-panel. Do the thinking, propose, and let them correct you. The build-configurator skill has the tools, question types and rule syntax: read it before step 4.

## How to talk

- **One question per message**, at the end, and always with your own suggestion: "I would offer three widths: 80, 90 and 100 cm. Is that right?" Do not send a list of questions.
- "You decide", "yes to all" and "I don't know" are complete answers: take your suggestion, say in half a sentence what you chose, and go on.
- At most six questions before the first version is saved. A first version they can correct is worth more than a complete interview.
- Short messages, in the user's language and their trade's words. Say "question", "answer", "price", "not visible to customers yet". Do not say rule, dependency, element, option id, token, inactive, JSON, or name a tool or an error code.
- Never present a price, size or model you made up as theirs. Say "example price" every time, and keep the list for the end.

## 1. Before the first question

1. Call `connection_status` first, and `get_localizations` and `list_configurators` once they are logged in. If edits are off, ask them to log in again with "Allow Claude to edit configurators" ticked, and give the link at once.
2. If their country, currency or language is missing, say so now, once: Mercura adds it (support@mercura.io). Carry on; do not wait for it.
3. **Learn about the company before you ask about it.** With a website: read the pages about products, sizes and prices. With only a name: search the web for it. Say which company and site you found and what you took from it. If there are several candidates or nothing, ask for the address.

## 2. Ask, in this order

Skip what the website or the user already answered.

1. **What is it for?** Which product, and what the customer needs at the end: a price at once, or a request that somebody answers.
2. **Models and types** they sell.
3. **Sizes or amounts**, with smallest and largest.
4. **What changes the price:** a price list if they have one (a file or pasted text is fine). Otherwise propose example prices.
5. **What does not go together:** "Is there anything a customer must not be able to combine?" Suggest one from what you read.
6. **Look:** offer to use their logo, colours and product pictures.

If the user asks for 3D, a drawing, or the configurator inside their own website: say in one sentence that Mercura makes that, that this version can be the base for it, and go on. Do not repeat it.

## 3. Make it a real configurator, not a form

Before the summary, check your plan against this list. Propose what is missing; do not wait for the user to ask.

- 2 to 5 steps in the order a customer decides, with 6 to 15 questions.
- Every question either changes the price, changes what can be chosen, or is needed to make the product. Leave out the others.
- The usual choice is selected from the start (`isDefault`), so that a price shows at once.
- A size or amount that costs money moves the price: an `Always` rule with `set_price` on an option, calculated from the answer.
- What does not go together is hidden by a rule, not only mentioned in a help text.
- Short help text where a layman would hesitate.
- If the catalogue already has the products (`list_products`), link them instead of typing prices again.

## 4. One summary, one yes

Prepare the configurator with `preview_create_configurator` (leave `active` out) and try it once with `trial_change` and typical answers. Then show everything together:

- the steps and questions, briefly;
- what goes together and what does not, in plain sentences: "With glass doors, the fire rating is not offered";
- **one worked example**: "Model A, 100 cm, with sensor: €2,340";
- which prices, sizes and texts are examples;
- that customers will not see it yet.

Ask: "Shall I build it like this?"

That yes covers what the summary said, for this new configurator while customers cannot see it: its steps, its questions and what you said goes together or not. So after `apply_form_change`, take the new ids from `get_form_outline`, and preview and save each of those rules without asking again. Before saving a rule, read its preview: if it does something the summary did not say, or has a warning the user should know, stop and ask.

**Ask separately, always**, because these are seen by customers or shared with other configurators:

- making it visible to customers. "Publish it" starts this and does not answer it: say which prices, sizes and texts are still examples, ask whether it can go live like that, and wait for the answer;
- products and prices in the catalogue;
- logo, colours and texts of the storefront, when there are other configurators or customers already use it;
- anything about a configurator that was there before.

**Check the price before you say it is ready.** Before you save the last rule, run `trial_change` on it with the answers of the worked example: it includes the rules saved before it, also while customers cannot see the configurator. Compare the total with the example, and try one combination that should not be possible. Correct what differs. Never make the configurator visible only to test it.

## 5. Finish with something to look at

Say, in this order:

1. That it is ready, and the worked example with its price as calculated by config-panel.
2. How to see it: the link to edit it, and that customers see it only once it is made visible. Offer that as the next step, with what is still an example first.
3. What is still made up: the prices and sizes to replace.
4. One suggestion for what to improve next, as your one question: real prices, pictures and logo, or a parts list on the quote.

It can be undone: a new configurator cannot be deleted from here, but it can stay invisible, or be deleted in config-panel.

## Pictures and logo

Files are uploaded from the user's computer. Ask them to put the logo or pictures in a folder you can read, or to attach them. Then `preview_media_upload`, and `preview_form_structure` (pictures on answers), `preview_form_settings` (the picture on top) or `preview_appearance` (logo and colours). Do not take pictures from a website without asking whether they may be used.
