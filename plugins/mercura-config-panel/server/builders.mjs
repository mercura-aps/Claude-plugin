// The changes config-panel's own builders make: the form builder (questions and options in existing steps), the rule builder
// and the BoM builder. As everywhere in the plugin, a preview saves nothing; what it planned runs after the user's yes.

const CHOICE = ["radio", "select", "checkbox"];
const NUMERIC = ["number", "range"];
const CHANNELS = ["pdf", "excel", "checkout", "email"];
const isTrue = (v) => v === true || v === 1 || v === "1";
const byOrder = (a, b) => Number(a.order ?? 0) - Number(b.order ?? 0) || Number(a.id) - Number(b.id);

const isOff = (v) => v === false || v === 0 || v === "0";
const isBlank = (v) => v == null || String(v).trim() === "";

// ---- rules: config-panel's trees ------------------------------------------------------------------------------------

/** A stored expression tree as this plugin saves one. It has no ids, so the same tree can be made again. */
export function cleanTree(node) {
  if (!node) return null;
  if (node.used_formula_saved_expression_id) return { used_formula_saved_expression_id: node.used_formula_saved_expression_id };
  const v = node.formula_value;
  if (v?.product_queryable || v?.product_queryable_id) throw new Error("It uses a product query, which only config-panel's rule builder can make.");
  const value = v && Object.fromEntries(["constant", "form_element_id", "form_option_id", "form_group_id", "country_id", "user_id", "product_property_id"].filter((k) => v[k] != null).map((k) => [k, k === "constant" ? String(v[k]) : v[k]]));
  return {
    ...(node.operation ? { operation: node.operation, ...(node.form_group_id != null ? { form_group_id: node.form_group_id } : {}) } : {}),
    ...(v ? { formula_value: { type: v.type, ...value } } : {}),
    children: [...(node.children ?? [])].sort(byOrder).map(cleanTree)
  };
}
/** The same tree in words. */
export function describeTree(node) {
  if (!node) return "nothing";
  if (node.used_formula_saved_expression_id) return `saved expression ${node.used_formula_saved_expression_id}`;
  if (node.operation) return `${node.operation}(${[...(node.children ?? [])].sort(byOrder).map(describeTree).join(", ")})`;
  const v = node.formula_value;
  if (!v) return "nothing";
  if (v.product_queryable || v.product_queryable_id) return `${v.type} of a product query`;
  const of = [["option", v.form_option_id], ["element", v.form_element_id], ["group", v.form_group_id], ["country", v.country_id], ["user", v.user_id]].find(([, id]) => id != null);
  return `${v.type} ${of ? of.join(" ") : v.constant ?? ""}`.trim();
}
const cleanEffect = (e) => {
  if (e.product_queryable || e.product_queryable_id) throw new Error("One of its effects uses a product query, which only config-panel's rule builder can make.");
  return { type: e.type, form_group_id: e.form_group_id ?? null, form_element_id: e.form_element_id ?? null, form_option_id: e.form_option_id ?? null, expression: cleanTree(e.formula_expression) };
};
const describeEffect = (e) => {
  const at = e.form_group_id != null ? `group ${e.form_group_id}` : e.form_element_id != null ? `element ${e.form_element_id}` : e.form_option_id != null ? `option ${e.form_option_id}` : "a product query";
  const tree = e.expression ?? e.formula_expression;
  return `${e.type} ${at}${tree ? ` = ${describeTree(tree)}` : ""}`;
};
const effectsOf = (rule) => [...(rule.constraint?.formula_effects ?? [])].sort(byOrder);
/** What a rule does, without ids and times. */
const meaning = (rule) => JSON.stringify([describeTree(rule.constraint?.formula_expression), effectsOf(rule).map(describeEffect)]);

// ---- forms ----------------------------------------------------------------------------------------------------------

function place(list, nodes, after, what) {
  list.sort(byOrder);
  let at = list.length;
  if (after === 0) at = 0;
  else if (after !== undefined) {
    at = list.findIndex((n) => n.id === after) + 1;
    if (!at) throw new Error(`${what} ${after} is not in the same place, so nothing can be put after it.`);
  }
  list.splice(at, 0, ...nodes);
  list.forEach((n, i) => (n.order = i));
}
/** What a saved structure should look like, without the ids config-panel gives. */
const shape = (data) => {
  const el = (e) => [e.label, e.type, [...e.options].sort(byOrder).map((o) => [o.label ?? null, o.products.map((p) => p.id).sort(), [...o.images].sort()])];
  return JSON.stringify([[...data.groups].sort(byOrder).map((g) => [g.label, isTrue(g.is_repeatable), [...g.elements].sort(byOrder).map(el)]), [...data.elements].sort(byOrder).map(el)]);
};

/** Required questions without a default answer: the ones a shopper gets stuck on when they are out of sight. The storefront goes by
 *  is_default on the options of a checkbox only; older configurators have it on other options too. */
const mustAnswer = (elements) => elements.filter((e) => e.state === "required" && (e.type === "checkbox" ? !e.options.some((o) => isTrue(o.is_default)) : isBlank(e.default_value)));
const outOfSight = (data) => mustAnswer([...(data.groups ?? []).flatMap((g) => (isOff(g.active) ? g.elements : g.elements.filter((e) => isOff(e.active)))), ...(data.elements ?? []).filter((e) => isOff(e.active))]);
/** Warns about questions that `data` hides and still requires, and `before` did not: the storefront then refuses every quote. */
export function stuckWarnings(before, data) {
  const already = new Set(outOfSight(before).map((e) => e.id));
  const stuck = outOfSight(data).filter((e) => !already.has(e.id));
  return stuck.length ? [`Shoppers would no longer see ${stuck.map((e) => `"${e.label}" (element ${e.id})`).join(", ")}, but still have to answer, so nobody could send a quote. Do not save it like this: preview again with state "open" on ${stuck.length === 1 ? "that question" : "each of them"} in the same change.`] : [];
}
/** Refuses limits and a default that no answer can meet. `e`: a question as config-panel stores it. */
export function checkNumbers(e, name) {
  if (!NUMERIC.includes(e.type)) return;
  const [min, max] = [e.min, e.max].map((v) => (isBlank(v) ? null : Number(v)));
  if (min !== null && max !== null && min > max) throw new Error(`${name}: min ${min} is above max ${max}, so no answer would be possible.`);
  if (e.default_value == null) return;
  const value = isBlank(e.default_value) ? NaN : Number(e.default_value);
  if (!Number.isFinite(value)) throw new Error(`${name}: the default must be a number, not "${e.default_value}".`);
  if ((min !== null && value < min) || (max !== null && value > max)) throw new Error(`${name}: the default ${value} is outside its limits (${min ?? "no min"} to ${max ?? "no max"}). Change the default or the limits, so that they fit.`);
}
/** Warns about new options that cost nothing, or less than nothing. */
export function priceWarnings(options) {
  const below = options.filter((o) => Object.values(o.prices ?? {}).some((p) => p < 0));
  return [
    ...(options.some((o) => !o.prices && !o.productIds) ? ["New options without a price get 0 in every country."] : []),
    ...(below.length ? [`Below zero, so these make the total lower: ${below.map((o) => `"${o.label}"`).join(", ")}. Check with the user that it is a discount.`] : [])
  ];
}

/** Warns when a text changes and its translations stay: shoppers in those languages keep seeing the old one. `changed`: field → new text. */
export function keptTranslations(name, translation, changed, given = {}) {
  const kept = Object.entries(translation ?? {}).filter(([key, text]) => {
    const [, field] = /^[a-z]{2}_(.+)$/i.exec(key) ?? [];
    return text && changed[field] !== undefined && text !== changed[field] && given?.[key] === undefined;
  });
  return kept.length ? [`${name} also has translations, which stay as they are: ${kept.map(([k, v]) => `${k} "${v}"`).join(", ")}. Shoppers in those languages keep seeing them. Ask the user whether to change them too, and offer the new texts.`] : [];
}

export class Builders {
  #kit;
  /** `kit`: what the AdminService shares: admin, pending, needWrite, buildStructure, expression, createExpression, toPostableForm, fingerprint, resId, describeExpr. */
  constructor(kit) {
    this.#kit = kit;
  }

  // ---- form builder ----
  async previewStructure(formId, change, reason) {
    const { admin, toPostableForm, fingerprint } = this.#kit;
    await this.#kit.needWrite();
    const live = await admin.adminForm(formId);
    const data = toPostableForm(live);
    const summary = [];
    const warnings = [];
    const homes = () => [...data.groups.map((g) => ({ group: g, list: g.elements })), { group: null, list: data.elements }];
    const elements = () => homes().flatMap((h) => h.list);
    const group = (id) => data.groups.find((g) => g.id === id) ?? fail(`There is no step (group) ${id} on this configurator.`);
    const element = (id) => elements().find((e) => e.id === id) ?? fail(`There is no question (element) ${id} on this configurator.`);
    const optionHome = (id) => elements().find((e) => e.options.some((o) => o.id === id)) ?? fail(`There is no option ${id} on this configurator.`);
    const node = (target, id) => (target === "group" ? group(id) : target === "element" ? element(id) : optionHome(id).options.find((o) => o.id === id));
    const word = { group: "step", element: "question", option: "option" };

    let fresh = 0;
    const renew = (n) => (n.id = --fresh);
    const countries = change.addQuestions || change.addOptions ? await admin.countries() : [];
    const build = (questions) => this.#kit.buildStructure([{ label: "new", questions }], countries).groups[0].elements;

    for (const { groupId, after, questions } of change.addQuestions ?? []) {
      const g = group(groupId);
      const made = build(questions);
      for (const e of made) {
        renew(e);
        e.form_group_id = g.id;
        const standard = e.options.find((o) => String(o.id) === String(e.default_value) && e.type !== "checkbox");
        e.options.forEach(renew);
        if (standard) e.default_value = String(standard.id);
      }
      place(g.elements, made, after, "Question");
      for (const e of made) summary.push(`Add question "${e.label}" (${e.type}${e.state === "required" ? ", required" : ""}${e.options.length ? `: ${e.options.map((o) => o.label).join(", ")}` : ""}) to step "${g.label}"`);
      warnings.push(...priceWarnings(questions.flatMap((q) => q.options ?? [])));
    }
    for (const { elementId, after, options } of change.addOptions ?? []) {
      const e = element(elementId);
      if (!CHOICE.includes(e.type)) throw new Error(`"${e.label}" is a ${e.type} question, which has no options.`);
      if (e.dynamic_product_operator != null) throw new Error(`"${e.label}" gets its options from product properties, so an option is added by adding a product.`);
      const made = build([{ label: "new", type: "checkbox", options }])[0].options;
      made.forEach(renew);
      if (e.type !== "checkbox" && made.some((o) => o.is_default)) throw new Error(`"${e.label}" takes one answer: add the option first, then make it the default with preview_form_edit.`);
      place(e.options, made, after, "Option");
      summary.push(`Add to "${e.label}": ${made.map((o) => `option "${o.label}"`).join(", ")}`);
      warnings.push(...priceWarnings(options));
      if (e.price_type !== "addition" && options.some((o) => o.productIds?.length || Object.values(o.prices ?? {}).some(Boolean))) warnings.push(`"${e.label}" does not add to the price, so the prices of its options are not counted.`);
    }

    for (const { target, id, toGroupId, after } of change.move ?? []) {
      const n = node(target, id);
      if (toGroupId !== undefined && target !== "element") throw new Error("Only a question can move to another step.");
      if (after === id) throw new Error(`The ${word[target]} "${n.label}" cannot be put after itself.`);
      const from = target === "element" ? homes().find((h) => h.list.includes(n)) : null;
      const list = target === "group" ? data.groups : target === "option" ? optionHome(id).options : from.list;
      const to = toGroupId === undefined ? list : group(toGroupId).elements;
      list.splice(list.indexOf(n), 1);
      if (toGroupId !== undefined) {
        n.form_group_id = toGroupId;
        if (isTrue(from.group?.is_repeatable) || isTrue(group(toGroupId).is_repeatable)) warnings.push(`"${n.label}" moves in or out of a step shoppers can repeat. Rules about it may no longer work: check them.`);
      }
      place(to, [n], after, word[target]);
      summary.push(`Move ${word[target]} "${n.label}"${toGroupId !== undefined ? ` to step "${group(toGroupId).label}"` : ""}, ${after === 0 ? "first" : after === undefined ? "last" : `after "${to.find((x) => x.id === after)?.label}"`}`);
    }

    for (const c of change.change ?? []) {
      const n = node(c.target, c.id);
      const only = (field, ...targets) => c[field] !== undefined && !targets.includes(c.target) && fail(`"${field}" cannot be set on a ${word[c.target]}.`);
      only("type", "element");
      only("repeatable", "group");
      only("productIds", "option");
      if (c.type !== undefined && c.type !== n.type) this.#changeType(n, c.type, summary, warnings);
      if (c.repeatable !== undefined) {
        const { on, min = 0, max = null } = c.repeatable;
        if (on && max !== null && max < min) throw new Error(`Step "${n.label}": max is below min.`);
        Object.assign(n, { is_repeatable: on, min_instances: on ? min : 0, max_instances: on ? max : null });
        summary.push(on ? `Let shoppers repeat step "${n.label}" (${min} to ${max ?? "any number of"} times)` : `Step "${n.label}" can no longer be repeated`);
        warnings.push("Rules about a step that starts or stops being repeatable may no longer work: check them. Steps that repeat cannot be filled in through Claude yet.");
      }
      if (c.productIds !== undefined) {
        n.products = c.productIds.map((id) => ({ id }));
        if (!c.productIds.length && !n.prices.length) throw new Error(`Option "${n.label}" has no price of its own. Add prices for it with preview_form_edit before you take its products away.`);
        summary.push(c.productIds.length ? `Option "${n.label}" adds product ${c.productIds.join(", ")}` : `Option "${n.label}" no longer adds a product`);
        if (c.productIds.length) warnings.push(`Option "${n.label}" is priced by its products from now on, not by its own price.`);
      }
      if (c.imageIds !== undefined) {
        n.images = c.imageIds;
        summary.push(c.imageIds.length ? `Show picture ${c.imageIds.join(", ")} on ${word[c.target]} "${n.label}"` : `No picture on ${word[c.target]} "${n.label}"`);
      }
    }

    if (change.remove?.length) {
      const usage = await admin.sessions.json("GET", `/dashboard/form-builder/${formId}/constraint-usage`);
      const gone = [];
      for (const { target, id } of change.remove) {
        if (gone.some(([t, i]) => t === target && i === id)) continue;
        const n = node(target, id);
        const inside = target === "group" ? n.elements : target === "element" ? [n] : [];
        gone.push([target, id, n.label], ...(target === "group" ? inside.map((e) => ["element", e.id, e.label]) : []), ...inside.flatMap((e) => e.options.map((o) => ["option", o.id, o.label])));
        if (target === "group") {
          if (data.groups.length === 1) throw new Error("A configurator needs at least one step.");
          data.groups.splice(data.groups.indexOf(n), 1);
          summary.push(`Remove step "${n.label}"${inside.length ? ` with its questions: ${inside.map((e) => e.label).join(", ")}` : ""}`);
        } else if (target === "element") {
          const { list } = homes().find((h) => h.list.includes(n));
          list.splice(list.indexOf(n), 1);
          summary.push(`Remove question "${n.label}"${n.options.length ? ` with its ${n.options.length} options` : ""}`);
        } else {
          const e = optionHome(id);
          if (e.options.length === 1) throw new Error(`"${n.label}" is the only option of "${e.label}". Remove the question instead.`);
          e.options.splice(e.options.indexOf(n), 1);
          if (String(e.default_value) === String(id)) {
            e.default_value = null;
            warnings.push(`"${n.label}" was the default of "${e.label}", which has no default now.`);
          }
          summary.push(`Remove option "${n.label}" from "${e.label}"`);
        }
      }
      const users = (key) => [...new Set(gone.flatMap(([t, i]) => usage?.[`${t}s`]?.[String(i)]?.[key] ?? []))];
      const rules = users("constraints");
      const saved = users("saved_expressions");
      if (rules.length || saved.length) {
        throw new Error(`config-panel does not remove what a rule still uses. Used by ${[rules.length ? `rule ${rules.join(", ")}` : "", saved.length ? `saved expression ${saved.join(", ")}` : ""].filter(Boolean).join(" and ")}. Change or delete ${rules.length + saved.length === 1 ? "it" : "them"} first, or hide the ${word[change.remove[0].target]} instead (preview_form_edit, active false).`);
      }
      warnings.push("Saved drafts lose the answers to what is removed. To only take something out of sight, hide it instead.");
      const bom = await admin.readBom(formId).catch(() => null);
      const lost = new Set(gone.filter(([t]) => t === "element").map(([, i]) => i));
      if ((bom?.tables ?? []).some((t) => t.groups.some((g) => g.rows.some((r) => lost.has(Number(r.elementId)))))) warnings.push("The parts list has rows about a question that is removed; those rows become empty. Remove them with preview_bom.");
    }
    if (!summary.length) throw new Error("Nothing to change.");
    warnings.push(...stuckWarnings(toPostableForm(live), data));

    const fp = fingerprint(live);
    const wanted = shape(data);
    const known = new Set(toPostableForm(live).groups.flatMap((g) => g.elements).concat(toPostableForm(live).elements).flatMap((e) => [`e${e.id}`, ...e.options.map((o) => `o${o.id}`)]));
    return this.#kit.pending(summary, [...new Set(warnings)], async () => {
      const again = await admin.adminForm(formId);
      if (fingerprint(again) !== fp) throw new Error("The configurator changed since the preview. Nothing was saved. Preview again.");
      const backupId = admin.writeFormBackup(formId, again, `Before: ${reason}`);
      const defaultsNotSet = await admin.saveStructure(formId, data);
      const after = toPostableForm(await admin.adminForm(formId));
      const all = after.groups.flatMap((g) => g.elements).concat(after.elements);
      const added = [...all.filter((e) => !known.has(`e${e.id}`)).map((e) => ({ question: e.label, id: e.id, options: e.options.map((o) => ({ label: o.label, id: o.id })) })), ...all.filter((e) => known.has(`e${e.id}`)).flatMap((e) => e.options.filter((o) => !known.has(`o${o.id}`)).map((o) => ({ option: o.label, id: o.id, of: e.label })))];
      return { saved: true, verified: shape(after) === wanted && !defaultsNotSet.length, ...(defaultsNotSet.length ? { defaultsNotSet } : {}), ...(added.length ? { added } : {}), backupId, undo: "To undo, call preview_restore with this backupId." };
    }, { formId, kind: "structure", ownBackup: true, trial: { formId, structure: data } });
  }

  #changeType(e, type, summary, warnings) {
    const family = [CHOICE, NUMERIC].find((f) => f.includes(e.type));
    if (!family?.includes(type)) throw new Error(`"${e.label}" is a ${e.type} question and cannot become ${type}: add a new question and remove this one.`);
    if (type === "range" && (e.min == null || e.max == null)) throw new Error(`"${e.label}" needs a min and a max to become a slider. Set them with preview_form_edit first.`);
    if (family === CHOICE && type === "checkbox") {
      for (const o of e.options) o.is_default = String(o.id) === String(e.default_value);
      e.default_value = null;
    } else if (family === CHOICE && e.type === "checkbox") {
      const defaults = e.options.filter((o) => isTrue(o.is_default));
      if (defaults.length > 1) warnings.push(`"${e.label}" had ${defaults.length} default answers; only "${defaults[0].label}" stays the default.`);
      e.default_value = defaults[0] ? String(defaults[0].id) : null;
      for (const o of e.options) o.is_default = false;
    }
    if (family === CHOICE && (type === "checkbox") !== (e.type === "checkbox")) warnings.push(`Shoppers can now pick ${type === "checkbox" ? "several answers" : "one answer"} for "${e.label}". Check the rules about it.`);
    summary.push(`Question "${e.label}": ${e.type} → ${type}`);
    e.type = type;
  }

  // ---- rule builder ----
  /** Checks a condition and effects against the configurator and turns them into what config-panel saves. */
  #ruleParts(live, formId, condition, effects) {
    const { expression } = this.#kit;
    const known = { group: new Set(), element: new Set(), option: new Set() };
    for (const g of live.groups ?? []) known.group.add(g.id);
    for (const e of [...(live.groups ?? []).flatMap((g) => g.elements ?? []), ...(live.elements ?? [])]) {
      known.element.add(e.id);
      for (const o of e.options ?? []) known.option.add(o.id);
    }
    const scan = (n) => {
      if (!n || typeof n !== "object") return;
      const v = n.value;
      if (v?.elementId && !known.element.has(v.elementId)) throw new Error(`Element ${v.elementId} is not in form ${formId}.`);
      if (v?.optionId && !known.option.has(v.optionId)) throw new Error(`Option ${v.optionId} is not in form ${formId}.`);
      (n.children ?? []).forEach(scan);
    };
    if (condition) scan(condition);
    const trees = (effects ?? []).map((e, i) => {
      const targets = [e.groupId, e.elementId, e.optionId].filter((x) => x != null);
      if (targets.length !== 1) throw new Error(`Effect ${i + 1} (${e.type}) needs exactly one of groupId, elementId, optionId.`);
      if (e.groupId != null && !known.group.has(e.groupId)) throw new Error(`Group ${e.groupId} is not in form ${formId}.`);
      if (e.elementId != null && !known.element.has(e.elementId)) throw new Error(`Element ${e.elementId} is not in form ${formId}.`);
      if (e.optionId != null && !known.option.has(e.optionId)) throw new Error(`Option ${e.optionId} is not in form ${formId}.`);
      if (["require", "optional", "readonly"].includes(e.type) && e.elementId == null) throw new Error(`Effect ${i + 1}: "${e.type}" can only target an element.`);
      if (["set", "set_quantity", "set_price", "set_cost_price", "message", "warning", "success", "error"].includes(e.type) && !e.expression) throw new Error(`Effect ${i + 1}: "${e.type}" needs an expression.`);
      if (e.expression) scan(e.expression);
      return { type: e.type, form_group_id: e.groupId ?? null, form_element_id: e.elementId ?? null, form_option_id: e.optionId ?? null, expression: e.expression ? expression(e.expression, `effect ${i + 1}`) : null };
    });
    return { condition: condition ? expression(condition, "condition") : null, effects: trees };
  }
  /** `form`: left out for an undo, which puts back what was there. */
  #hideWarnings(effects, form) {
    const optional = new Set(effects.filter((e) => e.type === "optional").map((e) => e.form_element_id));
    const steps = effects.filter((e) => e.type === "hide" && e.form_group_id != null).map((e) => (form?.groups ?? []).find((g) => g.id === e.form_group_id));
    const inSteps = mustAnswer(steps.flatMap((g) => g?.elements ?? [])).filter((e) => !isOff(e.active) && !optional.has(e.id));
    return [...(inSteps.length ? [`This hides a step with required questions: ${inSteps.map((e) => `"${e.label}" (element ${e.id})`).join(", ")}. Shoppers get stuck on them. Add optional on each of them in the same rule.`] : []), ...effects.filter((e) => e.type === "hide" && e.form_element_id != null && !optional.has(e.form_element_id)).map((e) => `Element ${e.form_element_id} is hidden without an "optional" effect: if it is required, shoppers get stuck. Add optional on it in the same rule.`)];
  }
  async #addEffects(ruleId, effects, order) {
    const { admin, createExpression, resId } = this.#kit;
    for (const [i, e] of effects.entries()) {
      const { expression, ...effect } = e;
      const made = await admin.sessions.json("POST", "/dashboard/api/formula-effects", { json: { ...effect, formula_constraint_id: ruleId, order: order + i } });
      if (expression) await createExpression(expression, { formula_effect_id: resId(made) });
    }
  }
  async previewCreateRule(formId, rule) {
    await this.#kit.needWrite();
    const live = await this.#kit.admin.adminForm(formId);
    return this.#newRule(formId, rule, this.#ruleParts(live, formId, rule.condition, rule.effects), live);
  }
  /** A deleted rule, made again from its backup. */
  async previewRuleAgain(formId, before) {
    await this.#kit.needWrite();
    const { name, description, order, active } = before.meta;
    return this.#newRule(formId, { name, description, order, active: isTrue(active) }, { condition: cleanTree(before.constraint.formula_expression), effects: effectsOf(before).map(cleanEffect) });
  }
  #newRule(formId, rule, { condition, effects }, form) {
    const { admin, createExpression } = this.#kit;
    const warnings = this.#hideWarnings(effects, form);
    if (!rule.order) warnings.push("Order 0 runs first; give rules an order so upstream rules run before downstream ones.");
    const summary = [`New rule "${rule.name}" on form ${formId} (order ${rule.order ?? 0}${rule.active === false ? ", off" : ""}): when ${describeTree(condition)} → ${effects.map(describeEffect).join(", ")}`];
    return this.#kit.pending(summary, warnings, async () => {
      const ruleId = await admin.createRuleRecord(formId, rule);
      try {
        if (condition) await createExpression(condition, { formula_constraint_id: ruleId });
        await this.#addEffects(ruleId, effects, 0);
      } catch (error) {
        throw new Error(`Rule ${ruleId} was created but its body failed: ${error.message}. Remove it with preview_remove_rule (rule ${ruleId}) and try again.`);
      }
      return { saved: true, ruleId, check: "Open the configurator in the storefront, or call get_rule, to see it work." };
    }, { formId, kind: "rule-create", backup: { area: `form-${formId}`, kind: "rule", ref: { formId } }, show: { formId }, trial: { formId, addRule: { name: rule.name, description: rule.description, order: rule.order ?? 0, active: rule.active, condition, effects } } });
  }
  async previewRemoveRule(formId, ruleId) {
    const { admin } = this.#kit;
    await this.#kit.needWrite();
    const rule = await admin.getRule(formId, ruleId);
    return this.#kit.pending([`Delete rule ${ruleId} "${rule.meta?.name ?? ""}" from form ${formId}`], ["To pause it instead, switch it off with preview_rule_switch."], async () => {
      await admin.sessions.json("DELETE", `/dashboard/api/formula-constraints/${ruleId}`);
      return { deleted: true, ruleId };
    }, { formId, kind: "rule-remove", backup: { area: `form-${formId}`, kind: "rule", ref: { formId, ruleId }, read: () => admin.getRule(formId, ruleId) }, trial: { formId, removeRuleIds: [ruleId] } });
  }
  async previewChangeRule(formId, ruleId, change) {
    const { admin } = this.#kit;
    await this.#kit.needWrite();
    const [rule, live] = [await admin.getRule(formId, ruleId), await admin.adminForm(formId)];
    const parts = this.#ruleParts(live, formId, change.condition, change.addEffects);
    const removed = new Set(change.removeEffectIds ?? []);
    for (const id of removed) if (!effectsOf(rule).some((e) => Number(e.id) === id)) throw new Error(`Rule ${ruleId} has no effect ${id}. get_rule lists them with their ids.`);
    return this.#changeRule(formId, rule, { meta: { name: change.name, description: change.description, order: change.order, active: change.active }, condition: parts.condition ?? undefined, add: parts.effects, removed, form: live });
  }
  /** The rule as it was in the backup: only what differs is saved. */
  async previewRuleBackTo(formId, live, before) {
    await this.#kit.needWrite();
    const { name, description, order, active } = before.meta;
    const same = meaning(live) === meaning(before);
    return this.#changeRule(formId, live, {
      meta: { name, description: description ?? null, order: Number(order ?? 0), active: isTrue(active) },
      ...(same ? { add: [], removed: new Set() } : { condition: cleanTree(before.constraint.formula_expression), add: effectsOf(before).map(cleanEffect), removed: new Set(effectsOf(live).map((e) => Number(e.id))) })
    });
  }
  #changeRule(formId, rule, { meta, condition, add, removed, form }) {
    const { admin, createExpression, fingerprint } = this.#kit;
    const { meta: old, constraint } = rule;
    const ruleId = rule.id;
    const kept = effectsOf(rule).filter((e) => !removed.has(Number(e.id)));
    if (!kept.length && !add.length) throw new Error("A rule needs at least one effect. To stop it, switch it off or delete it.");
    const was = { name: old.name, description: old.description ?? null, order: Number(old.order ?? 0), active: isTrue(old.active) };
    const asked = Object.fromEntries(Object.entries(meta).filter(([k, v]) => v !== undefined && v !== was[k]));
    const body = condition !== undefined || add.length > 0 || removed.size > 0;
    const summary = Object.entries(asked).map(([k, v]) => (k === "active" ? `Switch it ${v ? "on" : "off"}` : `${k[0].toUpperCase()}${k.slice(1)}: ${JSON.stringify(was[k])} → ${JSON.stringify(v)}`));
    if (condition !== undefined) summary.push(`When: ${describeTree(constraint?.formula_expression)} → ${describeTree(condition)}`);
    for (const e of effectsOf(rule)) if (removed.has(Number(e.id))) summary.push(`No longer: ${describeEffect(e)}`);
    for (const e of add) summary.push(`Also: ${describeEffect(e)}`);
    if (!summary.length) throw new Error("Nothing to change: the rule is already like that.");
    const final = { ...was, ...asked };
    const all = [...kept.map((e) => ({ ...e, expression: null })), ...add];
    const warnings = this.#hideWarnings(all, form);
    if (body && was.active) warnings.push("The rule is off for a moment while it is saved.");
    const mark = (r) => fingerprint([r.meta, meaning(r)]);
    const fp = mark(rule);
    return this.#kit.pending([`Rule ${ruleId} "${old.name}" on form ${formId}`, ...summary], warnings, async () => {
      const now = await admin.getRule(formId, ruleId);
      if (mark(now) !== fp) throw new Error("The rule changed since the preview. Nothing was saved. Preview again.");
      if (body) {
        // Half a rule can stop every rule of the configurator, so it is off until it is whole.
        if (was.active) await admin.saveRuleMeta(formId, ruleId, now.meta, { active: false });
        try {
          for (const id of removed) await admin.sessions.json("DELETE", `/dashboard/api/formula-effects/${id}`);
          if (condition !== undefined) {
            if (constraint?.formula_expression?.id) await admin.sessions.json("DELETE", `/dashboard/api/formula-expressions/${constraint.formula_expression.id}`);
            if (condition) await createExpression(condition, { formula_constraint_id: ruleId });
          }
          await this.#addEffects(ruleId, add, Math.max(-1, ...effectsOf(rule).map((e) => Number(e.order ?? 0))) + 1);
        } catch (error) {
          throw new Error(`Rule ${ruleId} was only partly changed: ${error.message}. It is ${was.active ? "switched off" : "still off"}, so shoppers do not meet a half-finished rule. Put it back with preview_restore, or try again.`);
        }
      }
      await admin.saveRuleMeta(formId, ruleId, now.meta, final);
      const after = await admin.getRule(formId, ruleId);
      const effects = effectsOf(after).map(describeEffect).sort();
      const wanted = [...kept, ...add].map(describeEffect).sort();
      return { saved: true, ruleId, verified: after.meta?.name === final.name && isTrue(after.meta?.active) === final.active && JSON.stringify(effects) === JSON.stringify(wanted) && (condition === undefined || describeTree(after.constraint?.formula_expression) === describeTree(condition)) };
    }, {
      formId, kind: "rule-change", show: { formId, ruleId }, backup: { area: `form-${formId}`, kind: "rule", ref: { formId, ruleId }, read: () => admin.getRule(formId, ruleId) },
      trial: { formId, changeRule: { id: ruleId, ...final, condition, add, removed: [...removed] } }
    });
  }

  // ---- BoM builder ----
  async previewBom(formId, edit) {
    const { admin, resId } = this.#kit;
    await this.#kit.needWrite();
    const live = await admin.adminForm(formId);
    const elements = new Map([...(live.groups ?? []).flatMap((g) => g.elements ?? []), ...(live.elements ?? [])].map((e) => [Number(e.id), e]));
    const current = await admin.readBom(formId);
    const tables = current.tables ?? [];
    const groups = tables.flatMap((t) => t.groups.map((g) => ({ ...g, table: t })));
    const here = {
      table: tables.map((t) => ({ ...t, path: "table" })),
      column: tables.flatMap((t) => t.columns.map((c) => ({ ...c, table: t }))),
      group: groups,
      row: groups.flatMap((g) => g.rows.map((r) => ({ ...r, group: g }))),
      summaryRow: current.summary?.rows ?? []
    };
    const hide = (list) => Object.fromEntries(CHANNELS.map((c) => [`hide_on_${c}`, (list ?? []).includes(c)]));
    const money = (field) => ["sales_price", "cost_price", "margin", "discount"].includes(field);
    const summary = [];
    const warnings = [];
    const rowElement = (id, columns) => {
      const el = elements.get(Number(id));
      if (!el) throw new Error(`Element ${id} is not in form ${formId}.`);
      if (columns.some((c) => money(c.field)) && el.price_type !== "addition") warnings.push(`"${el.label}" does not add to the price, so its price columns stay empty.`);
      return el;
    };
    const widths = (label, columns) => {
      const sum = columns.reduce((n, c) => n + (c.width ?? 0), 0);
      if (sum > 100) throw new Error(`Table "${label}": column widths add up to ${sum}%; keep them at 100 or less.`);
    };

    // What config-panel stores, from what the tool takes; `given` leaves out what was not asked for.
    const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
    const common = (x) => ({ order: x.order, translation: x.translation, ...(x.hiddenOn ? hide(x.hiddenOn) : {}) });
    const body = {
      table: (x) => given({ label: x.label, should_mirror_form_structure: x.followsSteps, ...common(x) }),
      group: (x) => given({ label: x.label, ...common(x) }),
      column: (x) => given({ field: x.field, label: x.label, width: x.width, alignment: x.alignment, format: x.format, product_property_id: x.propertyId, include_in_subtotal: x.includeInSubtotal, multiply_by_quantity: x.multiplyByQuantity, hide_if_empty: x.hideIfEmpty, ...common(x) }),
      row: (x) => given({ ...(x.elementId != null ? { type: "form_element", form_element_id: x.elementId, label: null, content: null } : x.subtotal != null ? { type: "subtotal", label: x.subtotal, content: null, form_element_id: null } : x.text != null ? { type: "text", content: x.text, label: null, form_element_id: null } : {}), show_descriptions: x.showDescriptions, ...common(x) }),
      summaryRow: (x) => given({ label: x.label, column_name: x.field, product_property_id: x.propertyId, ...common(x) })
    };
    const newColumn = (c, share) => body.column({
      ...c, width: c.width ?? share, alignment: c.alignment ?? (money(c.field) || c.field === "quantity" ? "right" : "left"), format: c.format ?? (money(c.field) ? "currency" : c.field === "quantity" ? "number" : "text"),
      includeInSubtotal: c.includeInSubtotal ?? money(c.field), multiplyByQuantity: c.multiplyByQuantity ?? ["sales_price", "cost_price"].includes(c.field), hiddenOn: c.hiddenOn ?? []
    });
    const words = { table: "table", column: "column", group: "group", row: "row", summaryRow: "summary line" };
    const rowName = (r) => (r.elementId != null ? elements.get(Number(r.elementId))?.label ?? `element ${r.elementId}` : r.subtotal ?? r.text ?? r.label ?? r.content ?? "");
    const nameOf = (what, x) => (what === "row" ? rowName(x) : x.label ?? "");
    const next = (list) => Math.max(-1, ...list.map((x) => Number(x.order ?? 0))) + 1;

    const steps = [];
    const paths = (bomId, what, home, summaryId) => ({ table: `bom/${bomId}/table`, column: `bom-table/${home}/column`, group: `bom-table/${home}/group`, row: `bom-group/${home}/element`, summaryRow: `bom-summary/${summaryId}/row` })[what];

    if (edit.channels) summary.push(`Show the bill of materials on: ${Object.entries(edit.channels).filter(([, v]) => v).map(([k]) => k).join(", ") || "nothing"}`);
    const counters = new Map();
    for (const c of edit.changes ?? []) {
      const what = c.what;
      if (c.op === "add") {
        const home = what === "column" || what === "group" ? here.table.find((t) => t.id === c.parentId) : what === "row" ? here.group.find((g) => g.id === c.parentId) : null;
        if (["column", "group", "row"].includes(what) && !home) throw new Error(`To add a ${words[what]}, give parentId: the id of its ${what === "row" ? "group" : "table"} (get_bom lists them).`);
        if (what === "table") throw new Error("Add a table with addTables.");
        if (what !== "row" && !c.label) throw new Error(`Give the new ${words[what]} a label.`);
        if (what === "column" && !c.field) throw new Error(`Say which field column "${c.label}" shows.`);
        if (what === "row" && [c.elementId, c.subtotal, c.text].filter((x) => x != null).length !== 1) throw new Error("A new row needs one of elementId, subtotal or text.");
        const list = what === "column" ? home.columns : what === "group" ? home.groups : what === "row" ? home.rows : here.summaryRow;
        const key = `${what} ${c.parentId ?? ""}`;
        const order = c.order ?? next(list) + (counters.get(key) ?? 0);
        if (c.order === undefined) counters.set(key, (counters.get(key) ?? 0) + 1);
        if (what === "row" && c.elementId != null) rowElement(c.elementId, home.table.columns);
        const free = 100 - list.reduce((n, x) => n + Number(x.width ?? 0), 0);
        if (what === "column" && c.width === undefined && free < 1) throw new Error(`The columns of "${home.label}" already fill its width. Make one narrower first, or give a width.`);
        if (what === "column" && c.width !== undefined && c.width > free) warnings.push(`The columns of "${home.label}" now add up to more than 100% wide.`);
        const json = what === "column" ? newColumn({ ...c, order }, Math.min(20, free)) : what === "row" ? { ...body.row({ showDescriptions: false, hiddenOn: [], ...c, order }) } : body[what]({ hiddenOn: [], ...c, order });
        summary.push(`Add ${words[what]} "${nameOf(what, c)}"${home ? ` to "${home.label}"` : ""}`);
        steps.push(["POST", what, c.parentId, null, json]);
        continue;
      }
      const cur = here[what].find((x) => x.id === c.id);
      if (!cur) throw new Error(`There is no ${words[what]} ${c.id} in this bill of materials. get_bom lists them.`);
      const home = cur.table?.id ?? cur.group?.id;
      const name = nameOf(what, cur);
      if (c.op === "remove") {
        summary.push(`Delete ${words[what]} "${name}"${what === "table" ? " with its columns, groups and rows" : what === "group" ? " with its rows" : ""}`);
        steps.push(["DELETE", what, home, c.id]);
        continue;
      }
      if (what === "row" && c.elementId != null) rowElement(c.elementId, cur.group.table.columns);
      const json = body[what](c);
      if (!Object.keys(json).length) throw new Error(`Say what to change on ${words[what]} "${name}".`);
      // config-panel checks "multiply by quantity" against the field sent with it.
      if (what === "column" && json.multiply_by_quantity) Object.assign(json, { field: json.field ?? cur.field, product_property_id: json.product_property_id ?? cur.propertyId ?? null });
      summary.push(`Change ${words[what]} "${name}": ${Object.keys(c).filter((k) => !["op", "what", "id", "parentId"].includes(k)).map((k) => `${k} ${JSON.stringify(c[k])}`).join(", ")}`);
      warnings.push(...keptTranslations(`The ${words[what]} "${name}"`, cur.translation, { label: json.label ?? undefined, content: json.content ?? undefined }, c.translation));
      steps.push(["PUT", what, home, c.id, json]);
    }
    for (const id of edit.removeTableIds ?? []) {
      const t = tables.find((x) => x.id === id);
      if (!t) throw new Error(`Table ${id} is not in this bill of materials.`);
      summary.push(`Delete table "${t.label}" with its columns, groups and rows`);
      steps.push(["DELETE", "table", null, id]);
    }
    const start = next(tables);
    for (const t of edit.addTables ?? []) {
      widths(t.label, t.columns);
      for (const c of t.columns) if (c.field === "property" && !c.propertyId) throw new Error(`Column "${c.label}" shows a property; give propertyId.`);
      for (const g of t.groups) for (const r of g.rows) if (r.elementId != null) rowElement(r.elementId, t.columns);
      summary.push(`Add table "${t.label}": columns ${t.columns.map((c) => c.label).join(", ")}; groups ${t.groups.map((g) => `"${g.label}" (${g.rows.length} rows)`).join(", ")}`);
    }
    if (edit.summaryLabel !== undefined) summary.push(`Call the summary "${edit.summaryLabel}"`);
    if (!summary.length) throw new Error("Nothing to change.");
    if (!edit.channels && (current.exists === false || current.hiddenOn?.length === 4)) warnings.push("The bill of materials is hidden on every channel until you choose where to show it (channels).");
    const json = (method, path, data) => admin.sessions.json(method, `/dashboard/api/${path}`, data ? { json: data } : {});
    return this.#kit.pending([`Form ${formId} bill of materials:`, ...summary], [...new Set(warnings)], async () => {
      const bomId = resId(await json("GET", `form/${formId}/bom`));
      const summaryId = edit.summaryLabel !== undefined || steps.some(([, what]) => what === "summaryRow") ? resId(await json("GET", `bom/${bomId}/summary`)) : null;
      const created = [];
      if (edit.channels) await json("PUT", `form/${formId}/bom/${bomId}`, hide(CHANNELS.filter((c) => !edit.channels[c])));
      if (edit.summaryLabel !== undefined) await json("PUT", `bom/${bomId}/summary/${summaryId}`, { label: edit.summaryLabel });
      // New tables first: if one fails, nothing has been deleted yet.
      for (const [ti, t] of (edit.addTables ?? []).entries()) {
        const table = resId(await json("POST", `bom/${bomId}/table`, body.table({ hiddenOn: [], ...t, order: t.order ?? start + ti })));
        const share = Math.max(1, Math.floor(100 / Math.max(1, t.columns.length)));
        for (const [i, c] of t.columns.entries()) await json("POST", `bom-table/${table}/column`, newColumn({ ...c, order: i }, share));
        for (const [i, g] of t.groups.entries()) {
          const group = resId(await json("POST", `bom-table/${table}/group`, body.group({ hiddenOn: [], ...g, order: i })));
          for (const [k, r] of g.rows.entries()) await json("POST", `bom-group/${group}/element`, { type: "text", content: null, label: null, form_element_id: null, ...body.row({ showDescriptions: false, hiddenOn: [], ...r, order: k }) });
        }
        created.push({ label: t.label, tableId: table });
      }
      for (const method of ["POST", "PUT", "DELETE"]) {
        for (const [m, what, home, id, data] of steps) if (m === method) await json(m, `${paths(bomId, what, home, summaryId)}${id ? `/${id}` : ""}`, data);
      }
      return { saved: true, bomId, tablesAdded: created };
    }, { formId, kind: "bom", show: { formId }, backup: { area: `form-${formId}`, kind: "bom", ref: { formId }, read: () => admin.readBom(formId) } });
  }
  /** The parts list as it was: its tables are made again, and the ones there now are deleted. */
  async previewBomBackTo(formId, before) {
    const { admin } = this.#kit;
    const now = await admin.readBom(formId);
    const live = await admin.adminForm(formId);
    const known = new Set([...(live.groups ?? []).flatMap((g) => g.elements ?? []), ...(live.elements ?? [])].map((e) => Number(e.id)));
    const gone = [];
    const rows = (list) => list.map((r) => (r.type === "form_element" ? { ...r, text: undefined } : r.type === "subtotal" ? { ...r, elementId: undefined, subtotal: r.label ?? "", text: undefined } : { ...r, elementId: undefined, text: r.content ?? "" })).filter((r) => {
      const there = r.type !== "form_element" || known.has(Number(r.elementId));
      if (!there) gone.push(r.id);
      return there;
    });
    const hidden = before.exists === false ? CHANNELS : before.hiddenOn;
    const plan = await this.previewBom(formId, {
      channels: Object.fromEntries(CHANNELS.map((c) => [c, !hidden.includes(c)])),
      removeTableIds: (now.tables ?? []).map((t) => t.id),
      addTables: (before.tables ?? []).map((t) => ({ ...t, groups: t.groups.map((g) => ({ ...g, rows: rows(g.rows) })) })),
      ...(before.summary?.label ? { summaryLabel: before.summary.label } : {}),
      changes: [...(now.summary?.rows ?? []).map((r) => ({ op: "remove", what: "summaryRow", id: r.id })), ...(before.summary?.rows ?? []).map(({ id, ...r }) => ({ ...r, op: "add", what: "summaryRow" }))]
    });
    if (gone.length) plan.warnings.push(`${gone.length} rows are left out, because their questions are no longer in the configurator.`);
    return plan;
  }
}

function fail(message) {
  throw new Error(message);
}
