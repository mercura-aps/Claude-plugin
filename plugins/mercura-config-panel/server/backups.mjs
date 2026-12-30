// Local backups: before the plugin changes something in config-panel, it saves how it was, on this computer.
//
// One JSON file per change, in <backup folder>/<config-panel address>/<area>/<time>.json. The backup folder is the user's own
// ("Mercura config-panel backups" in the home folder), so it stays when the plugin is updated or removed. A file that cannot be
// written stops the change. Backups are never sent anywhere and stay until the user deletes them.
import fs from "node:fs";
import path from "node:path";

const ID = /^[a-z0-9-]+\/[A-Za-z0-9-]+$/;
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

export class Backups {
  #config;
  #moved = new Set();
  constructor(config) {
    this.#config = config;
  }
  /** Per config-panel: logging in to another one gives that one's backups. */
  get folder() {
    const folder = path.join(this.#config.backupDir, this.#config.host);
    // Before 1.5.0 they were in the plugin's data folder, which goes when the plugin is removed: copy them once.
    const old = path.join(this.#config.dataDir, "backups", this.#config.host);
    if (!this.#moved.has(old)) {
      if (old !== folder && fs.existsSync(old)) {
        fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
        fs.cpSync(old, folder, { recursive: true, force: false });
      }
      this.#moved.add(old);
    }
    return folder;
  }
  #file(id) {
    if (!ID.test(id)) throw new Error(`"${id}" is not a backup id. Call list_backups for the ids.`);
    return path.join(this.folder, `${id}.json`);
  }
  #save(id, record) {
    const file = this.#file(id);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify(record, null, 1), { mode: 0o600 });
  }
  #newId(area) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    for (let n = 0; ; n++) {
      const id = `${area}/${stamp}${n ? `-${n}` : ""}`;
      if (!fs.existsSync(this.#file(id))) return id;
    }
  }
  /**
   * Saves how something was. `before` is null for something new. `kind` and `ref` say what it is, so that it can be put back.
   */
  write({ area, kind, ref, note, before }) {
    const id = this.#newId(area);
    try {
      this.#save(id, { kind, ref: ref ?? {}, note, takenAt: new Date().toISOString(), before: before ?? null });
    } catch (error) {
      throw new Error(`Nothing was changed, because the backup could not be saved in ${this.folder}: ${error.message}`);
    }
    return id;
  }
  /** Adds how the change went. The change is made by then, so a failure here must not look like a failed change. */
  finish(id, outcome) {
    try {
      this.#save(id, { ...readJson(this.#file(id)), ...outcome });
    } catch {
      // The state before the change is already saved, and that is what matters.
    }
  }
  /** Saves a file (a quote template, a picture) next to its backup and returns its path. */
  keepFile(area, name, bytes) {
    const dir = path.join(this.folder, area, "files");
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, `${Date.now()}-${path.basename(name).replace(/[^\w.() -]/g, "_")}`);
    fs.writeFileSync(file, bytes, { mode: 0o600 });
    return file;
  }
  read(id) {
    const file = this.#file(id);
    if (!fs.existsSync(file)) throw new Error(`There is no backup ${id} on this computer. Call list_backups for the ids.`);
    const record = readJson(file);
    // Backups of before 1.5.0 hold a configurator in `admin`, and products or appearance in `data`.
    if (record.kind) return { id, file, ...record };
    const [area] = id.split("/");
    return record.admin ? { id, file, kind: "form", ref: { formId: Number(record.formId) }, before: record.admin, note: record.note, takenAt: record.takenAt } : { id, file, kind: `${area}-old`, ref: {}, before: record.data, note: record.note, takenAt: record.takenAt };
  }
  /** Newest first, of one area or of all. */
  list({ area, limit = 50 } = {}) {
    if (!fs.existsSync(this.folder)) return { total: 0, backups: [] };
    const areas = fs.readdirSync(this.folder, { withFileTypes: true }).filter((d) => d.isDirectory() && (!area || d.name === area)).map((d) => d.name);
    const ids = areas.flatMap((a) => fs.readdirSync(path.join(this.folder, a)).filter((f) => f.endsWith(".json")).map((f) => `${a}/${f.slice(0, -5)}`)).filter((id) => ID.test(id));
    const when = (id) => id.split("/")[1];
    ids.sort((a, b) => (when(a) < when(b) ? 1 : -1));
    return {
      total: ids.length,
      backups: ids.slice(0, limit).map((id) => {
        try {
          const b = this.read(id);
          return { backupId: id, takenAt: b.takenAt, what: b.note, ...(b.before === null ? { wasNew: true } : {}), ...(b.failed ? { changeFailed: b.failed } : {}) };
        } catch {
          return { backupId: id, what: "(cannot be read)" };
        }
      })
    };
  }
}

/**
 * Plans putting a backup back. It uses the same previews as any other change, so the user sees what will change, confirms it,
 * and the state from before the restore is backed up as well.
 */
export async function previewRestore(admin, id) {
  const b = admin.backups.read(id);
  const { ref, before } = b;
  const show = (plan, notes = []) => ({ restoring: { backupId: id, takenAt: b.takenAt, what: b.note }, ...plan, warnings: [...notes, ...(plan.warnings ?? [])] });
  const made = b.result ?? {};
  const cannot = (why) => new Error(`${why} The backup itself is on this computer: ${b.file}`);
  const again = "It was deleted, so it comes back as a new one with a new id. What pointed to the old one does not find it by itself.";
  if (b.failed && before === null) throw cannot("That change failed, so there may be nothing to undo. Check config-panel.");

  switch (b.kind) {
    case "form":
      return show(await admin.previewRestoreForm(ref.formId, before, id));
    case "settings":
      return show(await admin.previewFormSettings(ref.formId, { ...before, exact: true }));
    case "rule": {
      if (before === null) return show(await admin.builders.previewRemoveRule(ref.formId, made.ruleId));
      const live = await admin.getRule(ref.formId, ref.ruleId).catch((error) => {
        if (error.status === 404) return null;
        throw error;
      });
      return live ? show(await admin.builders.previewRuleBackTo(ref.formId, live, before)) : show(await admin.builders.previewRuleAgain(ref.formId, before), [again]);
    }
    case "saved-expression": {
      if (before === null) return show(await admin.previewSavedExpression(ref.formId, "remove", { id: made.savedExpressionId }));
      const there = (await admin.listSavedExpressions(ref.formId)).some((x) => x.id === ref.id);
      const fields = { name: before.name, description: before.description, tree: before.tree };
      return there ? show(await admin.previewSavedExpression(ref.formId, "update", { id: ref.id, ...fields })) : show(await admin.previewSavedExpression(ref.formId, "create", fields), [again]);
    }
    case "bom":
      return show(await admin.builders.previewBomBackTo(ref.formId, before));
    case "vat":
    case "discount-group":
    case "user":
    case "category": {
      const preview = { vat: (op, x) => admin.previewVat(op, x), "discount-group": (op, x) => admin.previewDiscountGroup(op, x), user: (op, x) => admin.previewUser(op, x), category: (op, x) => admin.previewFormCategory(ref.level, op, x) }[b.kind];
      if (before === null) return show(await preview("remove", { id: made.id ?? made.userId }));
      const there = await admin.exists(b.kind, ref);
      const { id: oldId, ...fields } = before;
      if (b.kind === "category") fields.exact = true;
      return there ? show(await preview("update", { ...fields, id: ref.id })) : show(await preview("create", fields), [again]);
    }
    case "template": {
      if (before === null) return show(await admin.previewDocumentTemplate("remove", { id: made.templateId }));
      const there = (await admin.listDocumentTemplates()).some((t) => t.id === ref.id);
      if (!there) {
        if (!before.file || !before.settings) throw cannot("This template was deleted, and its backup does not hold both its file and its settings, so it cannot be put back by itself.");
        return show(await admin.previewDocumentTemplate("create", { ...before.settings, filePath: before.file }), [again]);
      }
      if (ref.op === "replace_file") {
        if (!before.file) throw cannot("The template had no file before.");
        return show(await admin.previewDocumentTemplate("replace_file", { id: ref.id, filePath: before.file }));
      }
      return show(await admin.previewDocumentTemplate("update", { id: ref.id, ...before.settings }));
    }
    case "products":
      if (!before.length) throw cannot("Every product in that change was new. Switch them off in the catalogue, or delete them in config-panel.");
      return show(await admin.previewProductsBackTo(before), made.created?.length ? [`These were new in that change and stay: ${made.created.join(", ")}.`] : []);
    case "appearance":
      return show(await admin.previewAppearanceBackTo(before, ref.fieldIds));
    case "media-delete":
      return show(await admin.previewMediaAgain(before), ["The files come back under new ids: choose them again where they were shown."]);
    case "media":
      return show(await admin.previewMediaDelete([made.mediaId]));
    case "draft":
      throw cannot("A draft is not put back by itself, because opening it calculates today's prices. I can read the old draft from the backup, and you can make it again.");
    case "products-export":
      throw cannot("On a config-panel older than 1.116.0 products are not put back by themselves. I can read the old names and prices from the backup and prepare the change.");
    case "property":
      throw cannot("This was a new product property. Delete it in config-panel.");
    case "configurator":
      throw cannot("This was a new configurator. Take it offline here, or delete it in config-panel.");
    default:
      throw cannot("This kind of backup cannot be put back by itself.");
  }
}
