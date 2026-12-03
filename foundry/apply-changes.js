// Dnd Hub: "Применить правки" (apply player edits). Foundry VTT 14.370, dnd5e 6.1.2. GM script macro.
// Reads dndhub-changes-<date>.json downloaded from the GM screen, shows a preview per character
// and, after confirmation, writes the values to the actors and adds library items from compendiums.
// Level-ups are only listed: the GM levels the character in Foundry's own advancement dialog.

(async () => {
  // Same list as public.is_editable_path() in the app database
  const EDITABLE = [
    /^system\.attributes\.hp\.(value|temp)$/,
    /^system\.attributes\.death\.(success|failure)$/,
    /^system\.attributes\.(exhaustion|inspiration)$/,
    /^system\.spells\.(spell[1-9]|pact)\.value$/,
    /^system\.currency\.(pp|gp|ep|sp|cp)$/,
    /^items\.[A-Za-z0-9]{16}\.system\.(quantity|equipped|uses\.spent|hd\.spent)$/,
  ];
  const ITEM_PATH = /^items\.([A-Za-z0-9]{16})\.(system\..+)$/;
  const BOOLEAN = /(equipped|inspiration)$/;
  const COUNTABLE = new Set(['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container']);
  const ADD_LABEL = { spell: 'Добавить заклинание', feat: 'Добавить черту' };
  const LABEL = {
    'system.attributes.hp.value': 'Хиты',
    'system.attributes.hp.temp': 'Временные хиты',
    'system.attributes.death.success': 'Спасброски от смерти: успехи',
    'system.attributes.death.failure': 'Спасброски от смерти: провалы',
    'system.attributes.exhaustion': 'Истощение',
    'system.attributes.inspiration': 'Вдохновение',
  };
  const ITEM_FIELD = { 'system.quantity': 'количество', 'system.equipped': 'надето', 'system.uses.spent': 'потрачено зарядов', 'system.hd.spent': 'потрачено костей хитов' };
  const esc = (s) => foundry.utils.escapeHTML?.(String(s)) ?? String(s).replace(/[&<>"]/g, '');
  const show = (v) => (v === true ? 'да' : v === false ? 'нет' : v === null || v === undefined ? '—' : String(v));

  function pickFile() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
      input.click();
    });
  }

  /** Where a change goes in Foundry: { doc, key, label } or { error }. */
  function target(actor, path) {
    if (!EDITABLE.some((re) => re.test(path))) return { error: 'поле нельзя менять из приложения' };
    const m = ITEM_PATH.exec(path);
    if (m) {
      const item = actor.items.get(m[1]);
      if (!item) return { error: 'предмета больше нет у персонажа' };
      return { doc: item, key: m[2], label: `${item.name}: ${ITEM_FIELD[m[2]] ?? m[2]}` };
    }
    const spell = /^system\.spells\.(spell(\d)|pact)\.value$/.exec(path);
    const coin = /^system\.currency\.(\w+)$/.exec(path);
    const label = LABEL[path] ?? (spell ? (spell[1] === 'pact' ? 'Ячейки договора' : `Ячейки ${spell[2]} круга`) : coin ? `Монеты: ${coin[1]}` : path);
    return { doc: actor, key: path, label };
  }

  try {
    if (!game.user.isGM) {
      ui.notifications.warn('Макрос запускает только мастер.');
      return;
    }
    const file = await pickFile();
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error('файл не читается как JSON');
    }
    if (data?.kind !== 'dndhub-changes' || !Array.isArray(data.characters)) throw new Error('это не файл правок Dnd Hub');

    // ---- plan ----
    const plan = [];
    for (const ch of data.characters) {
      const actor = game.actors.get(ch.actorId);
      const rows = [];
      for (const c of ch.changes ?? []) {
        if (c.kind === 'level_up') {
          // Done by hand in Foundry's advancement dialog: here only the player's choices and a check
          const cls = actor?.items.get(c.classItemId);
          const level = cls?.system?.levels ?? null;
          const steps = Array.isArray(c.steps) ? c.steps.map(String) : [];
          rows.push({ kind: 'levelup', className: String(c.className ?? cls?.name ?? 'класс'), toLevel: Number(c.toLevel), level, missing: !cls, steps });
          continue;
        }
        if (c.kind === 'add_homebrew') {
          const ok = typeof c.name === 'string' && c.data && typeof c.data === 'object';
          rows.push(ok ? { kind: 'homebrew', name: c.name, base: c.base ?? null, data: c.data, addProperties: Array.isArray(c.addProperties) ? c.addProperties : [] } : { error: 'свой предмет: повреждённые данные' });
          continue;
        }
        if (c.kind === 'add_item') {
          const quantity = Math.trunc(Number(c.quantity));
          rows.push(quantity >= 1 ? { kind: 'add', uuid: c.uuid, name: c.name, quantity, type: c.type ?? null } : { error: `${c.name}: неверное количество` });
          continue;
        }
        if (!actor) continue;
        const t = target(actor, c.path);
        if (t.error) {
          rows.push({ error: `${c.path}: ${t.error}` });
          continue;
        }
        const wantBoolean = BOOLEAN.test(c.path);
        if (wantBoolean ? typeof c.value !== 'boolean' : typeof c.value !== 'number') {
          rows.push({ error: `${t.label}: неверное значение` });
          continue;
        }
        const current = foundry.utils.getProperty(t.doc, t.key);
        rows.push({ kind: 'set', ...t, value: c.value, was: c.was, current, conflict: c.was !== null && c.was !== undefined && current !== c.was });
      }
      plan.push({ name: ch.name, actor, rows });
    }

    // ---- preview ----
    const html = plan
      .map((p) => {
        if (!p.actor) return `<h3>${esc(p.name)}</h3><p style="color:#b3261e">Актёр не найден в этом мире — пропускаю.</p>`;
        const lines = p.rows
          .map((r) =>
            r.error
              ? `<tr><td colspan="4" style="color:#b3261e">Пропуск: ${esc(r.error)}</td></tr>`
              : r.kind === 'levelup'
                ? `<tr><td>Повышение уровня</td><td colspan="3"><b>${esc(r.className)} → ${esc(r.toLevel)}</b>${r.missing ? ' <span style="color:#b3261e">(класса нет у персонажа)</span>' : r.level >= r.toLevel ? ' <span style="color:#b3261e">(уже этот уровень)</span>' : ''}<br>${r.steps.map(esc).join('<br>')}<br><i>Сделай сам в окне повышения уровня, макрос его не применяет.</i></td></tr>`
              : r.kind === 'homebrew'
                ? `<tr><td>Свой предмет</td><td colspan="3"><b>${esc(r.name)}</b>${r.base ? ' — на основе предмета из компендиума' : ''}</td></tr>`
              : r.kind === 'add'
                ? `<tr><td>${esc(ADD_LABEL[r.type] ?? 'Добавить предмет')}</td><td colspan="3"><b>${esc(r.name)}</b>${COUNTABLE.has(r.type ?? 'loot') ? ` ×${r.quantity}` : ''}</td></tr>`
                : `<tr${r.conflict ? ' style="background:rgba(179,38,30,0.15)"' : ''}><td>${esc(r.label)}</td><td>${esc(show(r.was))}</td><td>${esc(show(r.current))}</td><td><b>${esc(show(r.value))}</b></td></tr>`,
          )
          .join('');
        return `<h3>${esc(p.name)}</h3><table><tr><th>Поле</th><th>В снимке</th><th>Сейчас</th><th>Станет</th></tr>${lines}</table>`;
      })
      .join('');
    const conflicts = plan.flatMap((p) => p.rows).filter((r) => r.conflict).length;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'Dnd Hub: применить правки' },
      position: { width: 560 },
      content:
        (conflicts
          ? `<p style="color:#b3261e">Выделено строк: ${conflicts}. Значение в Foundry уже отличается от снимка — правка игрока его перезапишет.</p>`
          : '') + html,
      rejectClose: false,
    });
    if (!ok) return;

    // ---- apply ----
    let applied = 0;
    const problems = [];
    for (const p of plan) {
      if (!p.actor) {
        problems.push(`${p.name}: актёр не найден`);
        continue;
      }
      const actorUpdate = {};
      const itemUpdates = new Map();
      for (const r of p.rows) {
        if (r.error) {
          problems.push(`${p.name}: ${r.error}`);
          continue;
        }
        if (r.kind === 'set') {
          if (r.doc === p.actor) actorUpdate[r.key] = r.value;
          else itemUpdates.set(r.doc.id, { ...(itemUpdates.get(r.doc.id) ?? { _id: r.doc.id }), [r.key]: r.value });
          applied++;
        }
      }
      if (Object.keys(actorUpdate).length) await p.actor.update(actorUpdate);
      if (itemUpdates.size) await p.actor.updateEmbeddedDocuments('Item', [...itemUpdates.values()]);

      // Homebrew: the player's changes over the compendium base (or a brand-new item)
      for (const r of p.rows.filter((x) => x.kind === 'homebrew')) {
        try {
          let itemData = {};
          if (r.base) {
            const source = await fromUuid(r.base);
            if (!source) throw new Error('основы нет в компендиуме');
            itemData = source.toObject();
            delete itemData._id;
            foundry.utils.setProperty(itemData, '_stats.compendiumSource', r.base);
          }
          const baseProperties = Array.from(itemData.system?.properties ?? []);
          // mergeObject replaces arrays: keep the base's own effects and add the homebrew ones
          const baseEffects = itemData.effects ?? [];
          const merged = foundry.utils.mergeObject(itemData, foundry.utils.deepClone(r.data), { inplace: false });
          merged.effects = [...baseEffects, ...foundry.utils.deepClone(r.data.effects ?? [])];
          const properties = new Set([...(merged.system?.properties ?? []), ...baseProperties, ...r.addProperties]);
          foundry.utils.setProperty(merged, 'system.properties', [...properties]);
          await p.actor.createEmbeddedDocuments('Item', [merged]);
          applied++;
        } catch (e) {
          problems.push(`${p.name}: ${r.name} — ${e?.message ?? e}`);
        }
      }

      for (const r of p.rows.filter((x) => x.kind === 'add')) {
        try {
          // Same item from the same compendium already carried: just increase the quantity
          const fromSource = (i) => i._stats?.compendiumSource === r.uuid || i.flags?.core?.sourceId === r.uuid;
          const source = p.actor.items.find(fromSource) ? null : await fromUuid(r.uuid);
          // Spells and feats come one copy each; only physical items have a quantity.
          // The same spell may come from another compendium: compare the dnd5e identifier too.
          const sameRule = (i) => !!source?.system?.identifier && i.type === source.type && i.system?.identifier === source.system.identifier;
          const existing = p.actor.items.find((i) => fromSource(i) || (!COUNTABLE.has(i.type) && sameRule(i)));
          const countable = COUNTABLE.has(existing?.type ?? source?.type ?? r.type ?? 'loot');
          if (existing && !countable) {
            problems.push(`${p.name}: ${r.name} — уже есть у персонажа, пропускаю`);
            continue;
          } else if (existing) {
            await existing.update({ 'system.quantity': (existing.system.quantity ?? 1) + r.quantity });
          } else {
            if (!source) throw new Error('нет в компендиуме');
            const itemData = source.toObject();
            delete itemData._id;
            if (countable) foundry.utils.setProperty(itemData, 'system.quantity', r.quantity);
            foundry.utils.setProperty(itemData, '_stats.compendiumSource', r.uuid);
            await p.actor.createEmbeddedDocuments('Item', [itemData]);
          }
          applied++;
        } catch (e) {
          problems.push(`${p.name}: ${r.name} — ${e?.message ?? e}`);
        }
      }
    }

    const levelUps = plan.filter((p) => p.actor).flatMap((p) => p.rows.filter((r) => r.kind === 'levelup' && !r.missing).map((r) => ({ name: p.name, ...r })));
    const todo = levelUps.length
      ? `<p><b>Осталось сделать вручную — повышение уровня</b> (лист персонажа → класс → уровень +1, в окне выбери так):</p><ul>${levelUps
          .map((r) => `<li><b>${esc(r.name)}: ${esc(r.className)} → ${esc(r.toLevel)}</b><br>${r.steps.map(esc).join('<br>')}</li>`)
          .join('')}</ul>`
      : '';
    const summary = `Применено правок: ${applied}.${problems.length ? ` Не применено: ${problems.length}.` : ''}`;
    if (problems.length) console.warn('Dnd Hub | not applied', problems);
    await foundry.applications.api.DialogV2.prompt({
      window: { title: 'Dnd Hub: готово' },
      content: `<p>${esc(summary)}</p>${problems.length ? `<ul>${problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${todo}<p>Когда всё сделано, в приложении нажми «Всё перенесено — отметить применёнными».</p>`,
      rejectClose: false,
    });
  } catch (e) {
    console.error('Dnd Hub | apply changes failed', e);
    ui.notifications.error(`Dnd Hub: правки не применились — ${e?.message ?? e}`, { permanent: true });
  }
})();
