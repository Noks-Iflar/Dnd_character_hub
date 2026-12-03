// Dnd Hub: "Выгрузка классов" (classes export). Read only: changes nothing in the world.
// Foundry VTT 14.370, dnd5e 6.1.2, Babele + ru-ru. Run as a GM script macro.
// Downloads dndhub-classes-<date>.json: every class and subclass from the Item compendiums with
// its advancement, the features those advancements grant or offer, and what those features offer in
// turn (fighting styles, maneuvers), with names and descriptions as the translation module shows
// them, and the class spell lists. The app uses it for level-ups.

(async () => {
  const safe = (fn) => {
    try {
      const v = fn();
      return v === undefined ? null : v;
    } catch {
      return null;
    }
  };
  const list = (v) => (v instanceof Set ? [...v] : Array.isArray(v) ? v : []);
  // advancement may come as a Collection (values on for...of) or a plain object
  const advancementsOf = (doc) => {
    const raw = doc.toObject().system?.advancement ?? {};
    return Array.isArray(raw) ? raw : Object.values(raw);
  };

  /** Compendium uuids an advancement grants (ItemGrant) or lets choose from (ItemChoice pool). */
  function referenced(adv) {
    const cfg = adv.configuration ?? {};
    const out = [];
    for (const it of list(cfg.items)) if (it?.uuid) out.push(it.uuid);
    for (const it of list(cfg.pool)) if (typeof it === 'string') out.push(it);
    else if (it?.uuid) out.push(it.uuid);
    return out;
  }

  function classEntry(doc, pack) {
    return {
      uuid: doc.uuid,
      pack: pack.collection,
      packageName: pack.metadata.packageName,
      type: doc.type,
      name: doc.name,
      originalName: safe(() => doc.flags.babele.originalName),
      identifier: safe(() => doc.system.identifier),
      classIdentifier: safe(() => doc.system.classIdentifier),
      hitDie: safe(() => doc.system.hd.denomination),
      spellcasting: safe(() => ({ progression: doc.system.spellcasting.progression, ability: doc.system.spellcasting.ability })),
      advancement: advancementsOf(doc),
      description: safe(() => doc.system.description.value) || '',
    };
  }

  function featureEntry(doc) {
    return {
      uuid: doc.uuid,
      type: doc.type,
      subtype: safe(() => doc.system.type.value),
      featureType: safe(() => doc.system.type.subtype) || null,
      prerequisites: safe(() => doc.toObject().system.prerequisites) || null,
      name: doc.name,
      originalName: safe(() => doc.flags.babele.originalName),
      identifier: safe(() => doc.system.identifier),
      level: safe(() => (doc.type === 'spell' ? doc.system.level : null)),
      advancement: safe(() => advancementsOf(doc).filter((a) => a.type === 'ItemChoice')) ?? [],
      requirements: safe(() => doc.system.requirements) || null,
      description: safe(() => doc.system.description.value) || '',
    };
  }

  /** ItemChoice without a pool picks by item type ("class" + "eldritchInvocation"): "<type>:<subtype>". */
  function restrictionKey(adv) {
    const cfg = adv.configuration ?? {};
    if (adv.type !== 'ItemChoice' || list(cfg.pool).length || cfg.type === 'spell') return null;
    const r = cfg.restriction ?? {};
    return r.type ? `${r.type}:${r.subtype ?? ''}` : null;
  }

  /** Every leaf of a trait's choices with its translated label: "weapon:mar:longsword" → "Длинный меч". */
  async function traitList(trait) {
    const out = [];
    const walk = (choices) => {
      for (const [key, entry] of Object.entries(choices ?? {})) {
        if (!entry || typeof entry !== 'object') continue;
        const children = entry.children && Object.keys(entry.children).length ? entry.children : null;
        out.push({ key, label: String(entry.label ?? key), leaf: !children });
        if (children) walk(children);
      }
    };
    try {
      walk(await dnd5e.documents.Trait.choices(trait, { prefixed: true }));
    } catch (e) {
      console.warn('Dnd Hub | trait choices failed', trait, e);
    }
    return out;
  }

  /** Spell lists from the dnd5e registry. The API is read defensively and described in `debug`. */
  async function spellLists(identifiers) {
    const registry = safe(() => dnd5e.registry.spellLists);
    const debug = { registry: !!registry, keys: registry ? [...Object.getOwnPropertyNames(registry), ...Object.getOwnPropertyNames(Object.getPrototypeOf(registry))] : [] };
    const out = {};
    if (!registry?.forType) return { lists: out, debug };
    for (const id of identifiers) {
      for (const type of ['class', 'subclass']) {
        const sl = safe(() => registry.forType(type, id));
        if (!sl) continue;
        const uuids = list(safe(() => sl.uuids)).map(String);
        const identifiersInList = list(safe(() => sl.identifiers)).map(String);
        out[`${type}:${id}`] = { uuids, identifiers: identifiersInList };
      }
    }
    return { lists: out, debug };
  }

  try {
    if (!game.user.isGM) {
      ui.notifications.warn('Макрос запускает только мастер.');
      return;
    }
    const classes = [];
    const wanted = new Set();
    for (const pack of game.packs) {
      if (pack.documentName !== 'Item') continue;
      const index = await pack.getIndex({ fields: ['type'] });
      const ids = [...index.values()].filter((e) => e.type === 'class' || e.type === 'subclass').map((e) => e._id);
      if (!ids.length) continue;
      ui.notifications.info(`Классы: «${pack.metadata.label}» (${ids.length})…`);
      for (const id of ids) {
        const doc = await pack.getDocument(id);
        if (!doc) continue;
        const entry = classEntry(doc, pack);
        classes.push(entry);
        for (const adv of entry.advancement) for (const uuid of referenced(adv)) wanted.add(uuid);
      }
    }

    // The party's own class items can point at packs that are not indexed the same way
    for (const actor of game.actors.filter((a) => a.type === 'character' && a.hasPlayerOwner)) {
      for (const item of actor.items.filter((i) => i.type === 'class' || i.type === 'subclass')) {
        for (const adv of advancementsOf(item)) for (const uuid of referenced(adv)) wanted.add(uuid);
      }
    }

    // Load features pack by pack in batches (one fromUuid per feature took too long).
    // Features have advancements of their own (fighting styles, maneuvers, weapon mastery): a second
    // round loads what they offer.
    const features = [];
    const missing = [];
    const seen = new Set();
    // AG modules reuse ids between packs ("phbfstArchery000" in ag-dnd2024 and ag-fifthpendium):
    // a feature from a pack this world lacks is looked up by its id in the other packs
    const twinPack = new Map();
    for (const pack of game.packs) {
      if (pack.documentName !== 'Item') continue;
      for (const e of await pack.getIndex()) if (!twinPack.has(e._id)) twinPack.set(e._id, pack);
    }
    async function loadFeatures(uuids, round) {
      const byPack = new Map();
      const next = new Set();
      // "<pack>.<id>" → the uuid the advancement points at, when it is not where the doc was found
      const asked = new Map();
      const queue = (pack, id, uuid) => {
        if (!byPack.has(pack)) byPack.set(pack, []);
        if (!byPack.get(pack).includes(id)) byPack.get(pack).push(id);
        const key = `${pack.collection}.${id}`;
        if (!asked.has(key)) asked.set(key, []);
        asked.get(key).push(uuid);
      };
      for (const uuid of uuids) {
        if (seen.has(uuid)) continue;
        seen.add(uuid);
        const m = /^Compendium\.([^.]+\.[^.]+)\.(?:Item\.)?([A-Za-z0-9]{16})$/.exec(uuid);
        const pack = m ? game.packs.get(m[1]) : null;
        if (pack) queue(pack, m[2], uuid);
        else if (m && twinPack.has(m[2])) queue(twinPack.get(m[2]), m[2], uuid);
        else missing.push(uuid);
      }
      let done = 0;
      const total = [...byPack.values()].reduce((n, ids) => n + ids.length, 0);
      for (const [pack, ids] of byPack) {
        ui.notifications.info(`Умения (${round}): «${pack.metadata.label}» (${ids.length}), готово ${done} из ${total}…`);
        for (let i = 0; i < ids.length; i += 200) {
          const part = ids.slice(i, i + 200);
          let docs = [];
          try {
            docs = await pack.getDocuments({ _id__in: part });
          } catch (e) {
            console.warn('Dnd Hub | batch load failed', pack.collection, e);
          }
          const found = new Set();
          for (const doc of docs) {
            const entry = featureEntry(doc);
            const wantedAs = asked.get(`${pack.collection}.${doc.id}`) ?? [];
            if (!wantedAs.length || wantedAs.some((u) => u.startsWith(`Compendium.${pack.collection}.`))) features.push(entry);
            // a twin from another pack: Foundry will skip the original, the GM adds this one by hand
            for (const u of wantedAs) if (!u.startsWith(`Compendium.${pack.collection}.`)) features.push({ ...entry, uuid: u, foundAt: doc.uuid, foundIn: pack.metadata.label });
            found.add(doc.id);
            for (const adv of safe(() => advancementsOf(doc)) ?? []) for (const uuid of referenced(adv)) next.add(uuid);
          }
          for (const id of part) if (!found.has(id)) missing.push(...(asked.get(`${pack.collection}.${id}`) ?? [`Compendium.${pack.collection}.Item.${id}`]));
          done += part.length;
        }
      }
      return next;
    }
    const offered = await loadFeatures(wanted, 1);
    // Features on the party's characters (granted earlier) offer choices too
    for (const actor of game.actors.filter((a) => a.type === 'character' && a.hasPlayerOwner)) {
      for (const item of actor.items.filter((i) => i.type === 'feat')) {
        for (const adv of advancementsOf(item)) for (const uuid of referenced(adv)) offered.add(uuid);
      }
    }
    await loadFeatures(offered, 2);

    // Choices by item type (eldritch invocations, origin feats): every matching item from the packs
    const restrictions = new Set();
    const advOf = (adv) => {
      const key = restrictionKey(adv);
      if (key) restrictions.add(key);
    };
    for (const c of classes) for (const adv of c.advancement) advOf(adv);
    for (const actor of game.actors.filter((a) => a.type === 'character' && a.hasPlayerOwner)) {
      for (const item of actor.items) for (const adv of safe(() => advancementsOf(item)) ?? []) advOf(adv);
    }
    for (const f of features) for (const adv of f.advancement ?? []) advOf(adv);
    const optionLists = {};
    for (const key of restrictions) {
      const [type, subtype] = key.split(':');
      const uuids = [];
      for (const pack of game.packs) {
        if (pack.documentName !== 'Item') continue;
        const index = await pack.getIndex({ fields: ['system.type.value', 'system.type.subtype'] });
        for (const e of index) {
          if (e.type !== 'feat' || e.system?.type?.value !== type) continue;
          if (subtype && e.system?.type?.subtype !== subtype) continue;
          uuids.push(e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`);
        }
      }
      ui.notifications.info(`Списки выбора: ${key} (${uuids.length})…`);
      optionLists[key] = uuids;
      await loadFeatures(uuids, 3);
    }

    // Weapon mastery, tools, languages: trait choices with labels in the world's language
    const traitLists = {};
    for (const trait of ['weapon', 'armor', 'tool', 'languages']) traitLists[trait] = await traitList(trait);
    // Weapon mastery is only for weapons with a mastery property: read it from each base weapon
    for (const entry of traitLists.weapon) {
      if (!entry.leaf) continue;
      const uuid = safe(() => CONFIG.DND5E.weaponIds[entry.key.split(':').pop()]);
      const base = uuid ? await fromUuid(uuid).catch(() => null) : null;
      entry.mastery = base ? safe(() => base.system.mastery) || '' : null;
    }

    const identifiers = [...new Set(classes.map((c) => c.identifier).filter(Boolean))];
    const spells = await spellLists(identifiers);

    const data = {
      kind: 'dndhub-classes',
      version: 1,
      exportedAt: new Date().toISOString(),
      foundryVersion: game.version,
      systemVersion: game.system.version,
      classes,
      features,
      missing,
      spellLists: spells.lists,
      optionLists,
      traitLists,
      debug: spells.debug,
    };
    const json = JSON.stringify(data);
    const filename = `dndhub-classes-${new Date().toISOString().slice(0, 10)}.json`;
    const megabytes = (json.length / 1024 / 1024).toFixed(1);
    console.log('Dnd Hub | classes export ready', { classes: classes.length, features: features.length, missing: missing.length, megabytes });
    const save = () => (foundry.utils?.saveDataToFile ?? globalThis.saveDataToFile)(json, 'application/json', filename);
    // The browser may block a download that does not follow a click: save from the dialog button
    await foundry.applications.api.DialogV2.prompt({
      window: { title: 'Dnd Hub: выгрузка классов готова' },
      content:
        `<p>Классов и подклассов: ${classes.length}, умений: ${features.length}, списков заклинаний: ${Object.keys(spells.lists).length}` +
        `, списков выбора: ${Object.entries(optionLists).map(([k, v]) => `${k} — ${v.length}`).join(', ') || 'нет'}` +
        `, оружия со свойством мастерства: ${traitLists.weapon.filter((t) => t.leaf && t.mastery).length} из ${traitLists.weapon.filter((t) => t.leaf).length}` +
        `${missing.length ? `, не найдено ссылок: ${missing.length}` : ''}.</p><p>Файл ${filename}, ${megabytes} МБ.</p>`,
      ok: { label: 'Скачать файл', callback: () => save() },
      rejectClose: false,
    });
  } catch (e) {
    console.error('Dnd Hub | classes export failed', e);
    ui.notifications.error(`Dnd Hub: выгрузка не получилась — ${e?.message ?? e}`, { permanent: true });
  }
})();
