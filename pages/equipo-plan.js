/* Fortune's Weave · team planner, the plan: who can be in the team, priority, one unit's build
   (class path, bridge, weapon), roles, the recruitment timeline, recruit states, selector edits and teamPlan.
   Deterministic and explained choice by choice: equipo.js, capitulo.js and personajes.js read it. Chapters, source conditions and
   item sources (routeChapters, srcOpen, payOk, itemSources…) live in core.js. */
'use strict';

/* ---------------- chapters ---------------- */
/** first chapter index ≥ `from` matching `pred`, or -1 */
const teamFirst = (route, from, pred) => { const ch = routeChapters(route); for (let i = Math.max(0, from); i < ch.length; i++) if (pred(ch[i])) return i; return -1; };

/* ---------------- who can be in the team ---------------- */
/** {auto: pids that join by story, recruit: pids recruitable on `route`}, each in chapter order */
function teamCandidates(route) {
  const at = c => chapIdx(route, c.routes[route].join_key || c.routes[route].recruit_key);
  const by = f => Object.values(CHARS).filter(c => c.routes?.[route] && f(c.routes[route])).sort((a, b) => at(a) - at(b) || a.es.localeCompare(b.es, 'es')).map(c => c.id);
  return { auto: by(x => x.join_key), recruit: by(x => x.recruit_key && !x.join_key) };
}
/** lords of the flame (route lords and the other lords): never chips; the route's own lord always counts */
const TEAM_LORDS = new Set(Object.values(CHARS).filter(c => Object.values(LORD_JP).includes(c.es)).map(c => c.id));
/** chips of the planner: everyone who joins or can be recruited on `route` except the lords, in the game's roster order (serial) */
function teamChips(route, key) {
  const { auto, recruit } = teamCandidates(route);
  // with a chapter key: only units of that part or earlier; prologue-only units (part 0) only in the prologue
  const cur = key ? +String(key).split('-')[1] : null;
  const ok = p => { if (cur == null) return true; const r = CHARS[p].routes[route], n = +String(r.join_key || r.recruit_key || '').split('-')[1];
    return Number.isNaN(n) || (n <= cur && (n > 0 || cur === 0)); };
  return [...auto, ...recruit].filter(p => !TEAM_LORDS.has(p) && ok(p)).sort(bySerial);
}
/** team on `route` at chapter `key`: story joiners up to the end of Part 1 (later ones once `key` reaches them) except the unticked
    ones (`drop`; never the route's lord) + the picked recruits */
function teamMembers(route, key, recruits, drop = []) {
  const { auto, recruit } = teamCandidates(route), ch = routeChapters(route);
  const lastP1 = ch.map(c => c.part).lastIndexOf(1), upTo = Math.max(lastP1, chapIdx(route, key));
  const inPart0 = CAPS[key]?.part === 0;  // prologue joiners only count in the prologue
  return [...auto.filter(p => { const k = CHARS[p].routes[route].join_key; return (p === LORDS[route] || !drop.includes(p)) && chapIdx(route, k) <= upTo && (CAPS[k]?.part !== 0 || inPart0); }),
    ...recruit.filter(p => (recruits || []).includes(p))];
}

/* ---------------- priority ---------------- */
const TEAM_TIER = (() => {  // first published tier table: name → S/A/B/C («el resto» = B)
  const t = ((window.WIKI_EXT || {}).minmax?.tiers || []).find(x => x.rows?.length), out = {};
  (t?.rows || []).forEach(([tier, names]) => String(names).split(/,\s*/).forEach(n => { out[n.trim()] = tier; }));
  return out;
})();
/** part of a chapter key («leda-1-6» → 1, «comun-3-2» → 3); 1 without a key */
const teamPartOf = key => (key ? +String(key).split('-')[1] : 1);
/** priority order: the route's lord, then tier (S > A > B > C), then who joins first, then name; each with its reason */
function teamPriority(route, pids, key) {
  const tb = (window.WIKI_EXT || {}).builds?.tiers || {}, rt = (teamPartOf(key) >= 2 ? tb.final : tb[route]) || {};  // Part 1: the route's own community consensus; Parts 2-3: the end-game one
  const tierOf = p => (p === LORDS[route] ? 'Señor' : rt[p] || TEAM_TIER[CHARS[p].es] || 'B');
  const rank = p => (tierOf(p) === 'Señor' ? -1 : buildRank(tierOf(p)));  // the same order as the tier list and Builds (split grades, D and F included)
  const at = p => chapIdx(route, CHARS[p].routes?.[route]?.join_key || CHARS[p].routes?.[route]?.recruit_key);
  return [...pids].sort((a, b) => rank(a) - rank(b) || at(a) - at(b) || CHARS[a].es.localeCompare(CHARS[b].es, 'es'))
    .map((pid, i) => ({ pid, n: i + 1, why: tierOf(pid) === 'Señor' ? t('señor de la ruta') : t('valoración {t}', { t: tierOf(pid) }) }));  // i18n-ignore ('Señor': the rank key)
}

/* ---------------- one unit's build ---------------- */
const BRIDGES = ['Crescendo', 'Técnica entrenada', 'Siempre alerta', 'Contra mayor'];  // bridge masteries worth collecting  // i18n-ignore (Spanish game names: lookup keys)
const STAT_KEYS = Object.keys(STAT_ES).filter(s => s !== 'Mov');  // Mov has no growth
const teamCombat = pid => CHARS[pid]?.p?.combat || CHARS[pid]?.combat || {};
const teamJid = es => Object.keys(CLASSES).find(k => CLASSES[k].es === es);
/** false when the class bans this unit (forbidden list or women-only) */
const teamCan = (pid, jid, part) => !!CLASSES[jid] && classBan(pid, jid, part) !== true;  // the shared rule (core.js classBan); part '1' also bans tier ≥ 4
/** growth while in the class: personal (class base when 0) + class modifier */
const teamGrowth = (pid, jid) => {
  const g = teamCombat(pid).growth || {}, k = CLASSES[jid] || {};
  return Object.fromEntries(STAT_KEYS.map(s => [s, (g[s] || k.class_base_growth?.[s] || 0) + (k.growth_modifiers?.[s] || 0)]));
};
const teamTop = (g, n = 3) => STAT_KEYS.filter(s => s !== 'Lck' && s !== 'Cha').sort((a, b) => g[b] - g[a] || STAT_KEYS.indexOf(a) - STAT_KEYS.indexOf(b)).slice(0, n);
/** target class options in order: published best class → its alternative → the unit's recommended advanced class */
function teamTargets(pid, route, key) {
  // the published builds first (this route and part, then the end game), the web's suggestion last: one source with Builds and the ficha
  const units = (window.WIKI_EXT || {}).builds?.units?.[pid] || [], part = teamPartOf(key);
  const own = units.filter(o => (!o.routes || o.routes.includes(route)) && (!o.parts || o.parts.includes(part >= 2 ? 2 : 1) || o.parts.includes(part)) && o.routes);
  const end = units.filter(o => !o.routes);
  const fin = o => teamJid(o.path?.at(-1));
  const mm = ((window.WIKI_EXT || {}).minmax?.chars || []).find(x => x.pid === pid), rec = teamCombat(pid).recommended;
  return [...own.map(o => [fin(o), t('de la build «{n}»', { n: tx(o, 'name') })]), ...(part >= 2 ? end : []).map(o => [fin(o), t('de la build «{n}»', { n: tx(o, 'name') })]),
    [mm?.best?.[0], t('clase recomendada')], [mm?.alt?.[0], t('alternativa a la recomendada')], [rec?.jid, t('clase avanzada recomendada')]]
    .filter(([j], i, a) => j && CLASSES[j] && teamCan(pid, j, partBlk(key)) && a.findIndex(x => x[0] === j) === i);
}
/** a Part 1 recruit joining at `key` on `route`: the level the game gives them, BattleField 勧誘 − 1 of the chapter's last battle
    (preparacion_batallas nivel.recluta; progresion.md §7, checked with Mikaela Nv17 and Alexandra Nv23), and the class of their
    Growth list at that level. The autolevel takes that class straight from the list, with no route check (progresion.md D3), so a
    route-locked class can be the one they arrive in. null for story joins, lords and Parts 2–3 */
function teamJoin(pid, route, key) {
  const jk = route ? joinKeyFor(pid, route, key) : null, cap = CAPS[jk];
  if (!cap || cap.part !== 1 || !scoutedOn(pid, route)) return null;
  const bs = ((window.WIKI_EXT || {}).preparacion_batallas?.rutas?.[route] || []).filter(x => x.cap === cap.n && x.nivel?.recluta);
  // 勧誘 0: the army's base level − 1 (main 0x717ee0), base = the mean of the 10 highest unit levels, truncated, clamped to the chapter's
  // BattleField レベル range (0x122fbc0). shortcut: the page does not know your army, so it sits at the range's floor (teamLv)
  const lv = bs.at(-1)?.nivel.recluta || (cap.level?.[0] ? Math.max(1, cap.level[0] - 1) : 0);
  const at = lvPath(pid).filter(([l]) => l <= lv).pop();
  return lv && at ? { lv, key: jk, jid: at[1], es: at[2] } : null;
}
/** starting class: a recruit's class at the level they join with (teamJoin); otherwise the last of the game's default Part 1
    classes (or the data class when it is higher) */
function teamStart(pid, route, key) {
  const jj = teamJoin(pid, route, key)?.jid;
  if (jj && CLASSES[jj]) return jj;
  const cb = teamCombat(pid), defs = (cb.default_classes_p1 || []).map(teamJid).filter(Boolean), d = defs[defs.length - 1];
  return d && (CLASSES[d].tier || 0) >= (CLASSES[cb.class]?.tier || 0) ? d : cb.class;
}
const WEAPON_NAMES = ARMAS.map(([, es]) => es);
const SUPPORT_SKILLS = ['Equitación', 'Vuelo', 'Coraza'];
const WEAPON_BY_ES = Object.fromEntries(Object.values(ITEMS).filter(i => i.weapon?.type).map(i => [i.es, WEAPON_NAMES.find(w => armaKey(w) === armaKey(i.weapon.type))]));
/** candidate main weapons among the target's, in order: published weapon lines → starting weapons → shared with the starting class → magic → the rest */
function teamMainWeapons(pid, target, route, key) {
  const tw = CLASSES[target]?.weapons_usable || [], st = CLASSES[teamStart(pid, route, key)];
  const lines = ((window.WIKI_EXT || {}).minmax?.lines || []).filter(l => WEAPON_NAMES.includes(l.line) && (l.units || []).some(u => u[0] === pid)).map(l => l.line);
  const items = (teamCombat(pid).start_items || []).map(x => WEAPON_BY_ES[x]);
  const shared = st?.tier ? tw.filter(w => (st.weapons_usable || []).includes(w)) : [];
  return [...new Set([...lines, ...items, ...shared, ...tw.filter(w => w.startsWith('Magia')), ...tw])].filter(w => w && tw.includes(w));
}
const teamMainWeapon = (pid, target, route, key) => teamMainWeapons(pid, target, route, key)[0] || null;
/** first chapter index where the class can be taken on `route`: classes behind an unlock flag only in the routes/parts that unlock them
    (a lord's name → that route; another unit's name → Part 3 on any route); the flag is shared, so later parts keep it. -1 = never */
function teamClassIdx(jid, route) {
  const k = CLASSES[jid]; if (!k) return -1;
  const rp = k.route_part_conditions || {}, need = rp.need_flags || [];
  let from = need.includes('3部以降') || k.part3_only ? 3 : 0;
  if (need.some(f => /^共有_兵種解放_/.test(f))) {
    const lords = Object.values(ROUTE_NAME);
    const parts = (rp.hidden_routes || []).filter(([who]) => who === ROUTE_NAME[route] || !lords.includes(who)).map(([, p]) => parseInt(p, 10)).filter(n => n >= 1);
    if (!parts.length) return -1;
    from = Math.max(from, Math.min(...parts));
  }
  return teamFirst(route, 0, c => c.part >= Math.max(from, 1));
}
/** first chapter index where `jid` can be taken on `route`: the class exists there, exams are open and its licence is on sale; -1 = never */
function classFromIdx(jid, route) {
  const c = teamClassIdx(jid, route); if (c < 0) return -1;
  return Math.max(c, teamFirst(route, 0, ch => (ch.unlocks || []).includes('Examen de aptitud')), teamLicenceIdx(route, CLASSES[jid].licence));  // i18n-ignore (data value)
}
/** exam reachable with the trained skills: every fixed requirement trained, and one of the «o» group */
const teamExamOk = (jid, trained) => {
  const req = CLASSES[jid]?.exam_requirements || [], fixed = req.filter(r => !r.choice_group), any = req.filter(r => r.choice_group);
  return fixed.every(r => trained.has(r.es)) && (!any.length || any.some(r => trained.has(r.es)));
};
const supportOf = jid => SUPPORT_SKILLS.filter(sk => (CLASSES[jid]?.skills_trainable_q?.[sk] || 0) > 0);
const trainsOf = jid => Object.keys(CLASSES[jid]?.skills_trainable_q || {}).filter(sk => CLASSES[jid].skills_trainable_q[sk] > 0);
/** exam skills of `jid` the unit can still raise before the exam: Riding, Flying and Armor (manuals and the drill ground, as in teamChain)
    and a fixed (not «o») second weapon the start or an earlier class trains (Monje soldado, La Mano Divina, La Apsará) */
const examExtra = (jid, trained, canTrain) => (CLASSES[jid]?.exam_requirements || []).filter(r => !trained.has(r.es) && (SUPPORT_SKILLS.includes(r.es) || (!r.choice_group && canTrain.has(r.es)))).map(r => r.es);
const MAST_LIST = Object.fromEntries(((window.WIKI_EXT || {}).minmax?.masteries || []).map(m => [m.skill, m.rec ? 2 : 1]));
const MAST_REC = new Set(Object.keys(MAST_LIST).filter(k => MAST_LIST[k] === 2));
const masteryOf = jid => CLASSES[jid]?.mastery_skill?.[0]?.es || '';
/** a class the unit can take on `route` with its main weapon `w` and trained skills */
const teamUsable = (pid, jid, route, w, trained, part) => teamCan(pid, jid, part) && teamClassIdx(jid, route) >= 0 &&
  (CLASSES[jid].weapons_usable || []).includes(w) && teamExamOk(jid, trained);
/** the Cuadriguero class: its mount bonus (growth and flat) counts twice */
const CUADRI = Object.keys(CLASSES).find(k => CLASSES[k].es === 'Cuadriguero');
/** best bond-5 growth per stat among catchable horses: what a Cuadriguero stage adds twice (used by the class path search) */
const CUADRI_HORSE = Object.fromEntries(STAT_KEYS.map(k => [k, Math.max(0, ...Object.values(MOUNTS).filter(m => m.kind === 'Caballo' && !m.unique_q).map(m => m.growth_by_bond?.['5']?.[k] || 0))]));
/** best class path from the start class to `target` (one class per tier, each usable when reached). Order, from strongest:
    fewest mount-type changes, current mount kept longest, listed masteries, the game's class tree, then — for a build that attacks (any main
    weapon but white magic) — Spd growth along the path (the double attack: VA ≥ enemy Vel + 4 is the biggest damage jump), then growth in
    the target's top stats. `all`: every valid path with its score [{path, sc}] (tests) */
function teamPath(pid, target, route, weapon, key, all = false) {
  if (!weapon) {  // the first candidate weapon with a valid path is the build's main weapon
    for (const w of teamMainWeapons(pid, target, route, key)) { const p = teamPath(pid, target, route, w, key); if (p) return p; }
    return null;
  }
  const found = [];
  const start = teamStart(pid, route, key), w = weapon, t0 = CLASSES[start]?.tier || 0, tT = CLASSES[target].tier;
  if (target === start)  // a recruit who arrives in the target class (teamJoin): the build is reached, nothing to take
    return !(CLASSES[start].weapons_usable || []).includes(w) ? null : all ? [{ path: [], sc: [0, 1, 0, 0, 0, 0] }] : { path: [], weapon: w };
  if (tT < t0) return null;
  if (tT === t0) {  // a unit that joins at the target's tier (Part 3) changes class sideways: one exam, never a lower class
    const ok = teamUsable(pid, target, route, w, new Set([w, ...supportOf(start), ...examExtra(target, new Set([w, ...supportOf(start)]), new Set(trainsOf(start)))]), partBlk(key));
    return !ok ? null : all ? [{ path: [target], sc: [0, 1, 0, 0, 0, 0] }] : { path: [target], weapon: w };
  }
  const top = teamTop(teamGrowth(pid, target));
  const byTier = t => Object.keys(CLASSES).filter(j => CLASSES[j].tier === t).sort();
  const base = new Set([w, ...supportOf(start)]);
  let best = null;
  const score = path => {
    const kinds = [start, ...path].map(j => CLASSES[j].mount_kind || null);
    let changes = 0, kept = path.length;
    for (let i = 1; i < kinds.length; i++) if (kinds[i] !== kinds[i - 1]) { changes++; kept = Math.min(kept, i - 1); }
    const mast = path.reduce((a, j) => a + (MAST_LIST[masteryOf(j)] || 0), 0);
    const tree = path.reduce((a, j, i) => a + (CLASSES[j].tree_prev === (i ? path[i - 1] : start) ? 1 : 0), 0);
    const g = (j, st) => teamGrowth(pid, j)[st] + (j === CUADRI ? 2 * CUADRI_HORSE[st] : 0);
    const grow = path.reduce((a, j) => a + top.reduce((x, st) => x + g(j, st), 0), 0), spd = w === 'Magia blanca' ? 0 : path.reduce((a, j) => a + g(j, 'Spd'), 0);  // i18n-ignore (data value)
    return [-changes, kept, mast, tree, spd, grow];
  };
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
  const canAll = trainsOf(start);
  const plus = (j, path, trained) => { const can = new Set([...canAll, ...path.flatMap(trainsOf)]); return new Set([...trained, ...examExtra(j, trained, can)]); };  // trained before the exam: the start and the classes already taken
  const walk = (t, path, trained) => {
    if (t === tT) {
      if (!teamUsable(pid, target, route, w, plus(target, path, trained), partBlk(key))) return;
      const full = [...path, target], sc = score(full);
      if (all) found.push({ path: full, sc });
      if (!best || better(sc, best.sc)) best = { path: full, sc };
      return;
    }
    for (const j of byTier(t)) if (teamUsable(pid, j, route, w, plus(j, path, trained), partBlk(key))) walk(t + 1, [...path, j], new Set([...plus(j, path, trained), ...supportOf(j)]));
  };
  walk(t0 + 1, [], base);
  if (all) return found;
  return best ? { path: best.path, weapon: w } : null;
}
/* ---------------- skills and arts to equip for a build (game data: masteries, the unit's learn table, class Técnicas+N) ---------------- */
// Slots are constants of the executable, the same for every level, class and rank: an equipped skill (種類 1) is added only while the
// unit holds ≤ 4 (Unit equip, main 0x6ce4f4; the auto-equip passes 5, 0x6cf944; a list of ≥ 6 is trimmed, 0x6d0158). Arts (種類 2):
// 3 + the highest 値 of the unit's Skill 効果 5 (UnitSkillList::GetMaxValue, 0x6ce0ac / 0x6cfbd0; the menu repeats it at 0x15ecec8):
// Técnicas+1/+2/+3 (SID_戦技装備＋N), held only as a class skill (Job 所持スキル), do not stack — the best one counts, so 6 at most.
const SKILL_SLOTS = 5, ART_SLOTS = 3;
const PROF_RANK = { E: 1, 'E+': 2, D: 3, 'D+': 4, C: 5, 'C+': 6, B: 7, 'B+': 8, A: 9, 'A+': 10, S: 10, 'S+': 11 };
/** stats a skill text raises or uses: the words the goals look for (game text) */
const SKILL_TAG = { spd: /Vel \+|VA \+|ataque doble/, def: /Def \+|Res \+|Esq \+|Evit \+|daño sufrido|reducir a la mitad el daño/, atk: /Fue \+|Mag \+|Ata \+|Crí \+|Gol \+|multiplicar por [\d.]+ el daño|Pot/, heal: /Curar|cura|restaura .*PV/ };
/** skills and arts unit `pid` should equip in build `b` (gear `s`) for `goal` ('doble' | 'pasivas' | a role list): every candidate the data
    gives — the masteries of its class path (equipped once the class is mastered), the passive skills and arts of its learn table for the
    build's weapon and what its target class trains, an art its weapon grants — ranked: what the goal looks for first (doble: speed; pasivas:
    damage (the synergy lives in its weapons); a tank: defence; a healer: healing; else damage), a recommended mastery next, then rank reached by the
    chapter's cap (a rank above it after). Text marked «Infantería.» needs an unmounted class and «Acorazados.» an armoured one. → {skills, arts, artSlots}: up to the
    slots, each {id, why, from: {jid} | {prof, rank} | {iid}} */
function teamKit(pid, b, s, goal, key) {
  const tgt = CLASSES[b.target] || {}, cap = teamRankCap(key), roles = Array.isArray(goal) ? goal : [];
  const fits = d => !(/^Infantería\./.test(d) && tgt.mounted) && !(/^Acorazados\./.test(d) && !((tgt.skills_trainable_q?.Coraza || 0) > 0));  // i18n-ignore (game text)
  // pasivas: the weapons carry the personal-skill synergy; a skill is never said to «match» a personal skill by a shared word (Ata) alone
  const want = goal === 'doble' ? ['spd', 'atk'] : goal === 'pasivas' ? ['atk', 'spd'] : roles.includes('tanque') ? ['def', 'atk'] : roles.includes('sanador') ? ['heal', 'def'] : ['atk', 'spd'];
  const why = (d, rec) => { const tag = want.find(k => SKILL_TAG[k].test(d));
    return [tag && { spd: t('acerca el ataque doble'), def: t('aguanta más'), atk: t('más daño'), heal: t('cura más') }[tag], rec && t('maestría recomendada')].filter(Boolean).join(' · '); };
  const score = (d, rk, rec) => { const i = want.findIndex(k => SKILL_TAG[k].test(d)); return (rk <= cap ? 1000 : 0) + (i < 0 ? 0 : (want.length - i) * 100) + (rec ? 50 : 0) + rk; };  // reached by the chapter's rank cap first
  const profs = new Set([b.weapon, ...trainsOf(b.target)].filter(Boolean)), learn = (((window.WIKI_EXT || {}).detalle || {}).learn || {})[pid] || [];
  const cand = [];
  [...new Set([b.start, ...b.steps.map(x => x.jid), b.bridge?.jid].filter(Boolean))].forEach(j => { const m = CLASSES[j]?.mastery_skill?.[0]; if (!m?.id) return;
    const d = m.desc_es || '', rec = MAST_REC.has(m.es); if (fits(d) && (CLASSES[j].tier || 0) > 1) cand.push({ id: m.id, art: false, d, sc: score(d, 5, rec), from: { jid: j }, rec }); });  // a tier-1 mastery (+1 to a stat) is never worth a slot
  // arts only for a weapon type it carries (weapon 1 or 2): a lance build gets no sword art because its class could hold a sword
  const carried = new Set([s.w0, s.w1].filter(Boolean).map(x => (ARMAS.find(a => a[0] === armaKey(ITEMS[x].weapon.type)) || [])[1]).filter(Boolean));
  learn.filter(([pr]) => profs.has(pr)).forEach(([pr, rk, sid]) => { const k = SKILLS[sid]?.kind_es, d = SKILLS[sid]?.desc_es || '';
    if ((k === 'pasiva' || (k === 'técnica de combate' && (carried.has(pr) || !WEAPON_NAMES.includes(pr)))) && fits(d)) cand.push({ id: sid, art: k !== 'pasiva', d, sc: score(d, PROF_RANK[rk] || 0, false), from: { prof: pr, rank: rk, later: (PROF_RANK[rk] || 0) > cap } }); });  // i18n-ignore (data values)
  const byName = Object.fromEntries(Object.entries(SKILLS).filter(([, x]) => x.kind_es === 'técnica de combate').map(([id, x]) => [x.es, id]));  // i18n-ignore (data value)
  [s.w0, s.w1].filter(Boolean).forEach(iid => { const n = /Otorga(?: a [^ ]+)? la técnica ([^.]+)\./.exec(ITEMS[iid]?.effect_es || '')?.[1], id = n && byName[n];
    if (id && !(itemOwner(iid) && itemOwner(iid) !== pid)) cand.push({ id, art: true, d: SKILLS[id].desc_es || '', sc: 1e4, from: { iid }, own: true }); });
  const uniq = xs => xs.filter((x, i) => xs.findIndex(y => y.id === x.id) === i).sort((a, z) => z.sc - a.sc || a.id.localeCompare(z.id));
  // the stage's own class (Técnicas+N are class skills; the best one counts); the data writes N as a full-width digit
  const artSlots = Math.min(6, ART_SLOTS + Math.max(0, ...((CLASSES[s.c] || tgt).skills || []).map(x => ({ '１': 1, '２': 2, '３': 3, 1: 1, 2: 2, 3: 3 })[/^SID_戦技装備[＋+](.)/.exec(x.id)?.[1]] || 0)));
  const out = x => ({ id: x.id, from: x.from, why: x.own ? t('la otorga su arma') : why(x.d, x.rec) || (!x.art ? '' : WEAPON_NAMES.includes(x.from.prof) ? t('técnica del arma que lleva') : t('técnica de {p}', { p: t(x.from.prof) })) });
  // only what serves the goal (a skill with no reason is no recommendation: the slot stays free); arts always fill their slots
  return { skills: uniq(cand.filter(x => !x.art)).map(out).filter(x => x.why).slice(0, SKILL_SLOTS), arts: uniq(cand.filter(x => x.art)).slice(0, artSlots).map(out), artSlots };
}
/** «Cómo usarlo» for a variant card `c` (game data: its weapons' effectiveness skills, its target class's unit type, its Def/Res and attack speed
    against the chapter's typical enemy, its personal skills and roles): {good, avoid, pair}, each a short list (2 items at most) */
/** unit types some weapon is effective against (W.items weapon.effective) */
let EFF_VS_ = null;
const EFF_VS = () => (EFF_VS_ ??= new Set(Object.values(ITEMS).flatMap(i => (i.weapon?.effective || []).map(e => e.type))));
function teamUse(pid, c, key) {
  const s = c.s, tgt = c.b.target, f = teamFight(pid, s.c, key, teamCon(pid, key, s.c)), w = teamWants(pid), roles = c.b.roles || [];
  const eff = [...new Set([s.w0, s.w1].filter(Boolean).flatMap(x => (ITEMS[x].weapon.effective || []).map(e => e.type)))];  // items.json weapon.effective
  const def = teamStat(pid, tgt, key, 'Def'), res = teamStat(pid, tgt, key, 'Res'), va = Math.floor(f.spd) - (s.w0 ? Math.max(0, teamWt(pid, s.w0) - f.con) : 0);
  const good = [eff.length && t('sus armas son eficaces contra {k}', { k: list(eff.map(utName)) }), c.dbl >= 0 && t('dobla al enemigo típico del capítulo'),
    w.nodbl && c.dbl < 0 && t('los enemigos que tampoco doblan: su habilidad personal le da Ata +{n}', { n: w.nodbl }),
    def >= res + 5 && t('aguanta mejor los golpes físicos'), res >= def + 5 && t('aguanta mejor la magia')].filter(Boolean);
  // its class's unit types (game data) that some weapon is effective against
  const avoid = [...(CLASSES[tgt]?.unit_types || []).filter(k => EFF_VS().has(k)).map(k => t('las armas eficaces contra {t}', { t: utName(k) })),
    def >= res + 5 && t('los magos (Res baja)'), Math.ceil(f.foeSpd) >= va + 4 && t('los enemigos rápidos: le doblan')].filter(Boolean);
  const pair = [w.status && t('junto a quien inflija estados alterados, que su habilidad personal aprovecha'), w.throw && !roles.includes('tanque') && t('detrás de la primera línea: lanza a 2 casillas'),
    roles.includes('tanque') && t('delante, cubriendo a arqueros y magos'), roles.includes('sanador') && !roles.includes('tanque') && t('detrás del tanque'),
    def >= res + 5 && !roles.includes('tanque') && t('cerca de un sanador o de alguien con Res alta'), c.dbl < 0 && !w.nodbl && !roles.includes('tanque') && !roles.includes('sanador') && t('con quien remate: no dobla')].filter(Boolean);
  return { good: good.slice(0, 2), avoid: avoid.slice(0, 2), pair: pair.slice(0, 2) };
}
/* ---------------- build variants: the same unit built four ways, side by side ---------------- */
const VARIANT_KINDS = ['doble', 'cerca', 'pasivas', 'natural', 'equipo'];  // ids; labels and the legend in builds.js
/** build `b` cut at class `cls` (its start or one of its steps): what the unit has by then, for the kit of that class */
const teamBuildAt = (b, cls) => { const i = b.steps.findIndex(x => x.jid === cls), steps = i < 0 ? [] : b.steps.slice(0, i + 1);
  return { ...b, target: cls, steps, bridge: b.bridge && steps.some(x => x.jid === b.bridge.jid) ? b.bridge : null }; };
/** one stage of a variant: class `cls` at chapter `k` (gear on hand there, the double attack against that chapter's typical enemy, the
    skills and arts to equip and how to use it). `goal`: teamKit's goal */
function teamStage(pid, b, cls, route, k, goal) {
  const bb = teamBuildAt(b, cls), s = teamSlots(bb, null, route, k, cls), f = teamFight(pid, cls, k, teamCon(pid, k, cls));
  const dbl = s.dbl ?? teamDblGap(f, '', s.g);  // spells: no weapon weight; the equipment's Vel/Con count
  const st = { c: cls, key: k, b: bb, s, dbl, dmg: s.w0 ? teamRoundDmg(f, s.w0) : 0 };
  st.use = teamUse(pid, st, k);
  st.kit = teamKit(pid, bb, s, goal, k);
  return st;
}
/** `pid`'s build variants on `route` at `key`: every valid published build (or the computed one when none) as a card {id, o, b, jids, now,
    goal, final, kinds, why: {kind: text}, trade}. now: the stage of the class reached at `key` (teamStage); goal: the stage of the build's
    last class with an exam chapter, at that chapter, when not reached yet (a divine class: Part 3 chapter 4, teamBuild); final: a later
    class whose recommended level no chapter reaches — no numbers for it. s, dbl, kit and use alias `now`. kinds (all about `now`): «doble»
    (it doubles the chapter's typical enemy, most margin), else «cerca» (closest to doubling), «pasivas» (most weapons its personal skills
    or own weapon reward), «natural» (the first published build), «equipo» (what teamChoose recommends around `plan`'s team). Cards with
    none are the other published builds. Order: doble/cerca, pasivas, natural, equipo, the rest */
/** «{w} (su arma propia)»: English needs the unit's pronoun, Spanish «su» covers both */
const ownWeapon = (pid, w) => (LANG === 'en' ? t(CHARS[pid]?.gender === 'f' ? '{w} (su arma propia, de ella)' : '{w} (su arma propia, de él)', { w }) : t('{w} (su arma propia)', { w }));
/** the chapter a build step shows at `key`: in Parts 2–3 a step reached in Part 1 opens at the part's first chapter (one rule for every surface) */
const teamStepKey = (route, key, k) => { if (!k || (CAPS[key]?.part || 1) < 2 || (CAPS[k]?.part || 1) >= 2) return k; return routeChapters(route).find(c => c.part >= 2)?.key || k; };
function teamVariants(pid, route, key, plan = null) {
  if (TEAM_LORDS.has(pid) && LORDS[route] !== pid && CAPS[key]?.part === 1) return [];  // a lord is never on another lord's Part 1 route
  const opts = teamOptions(pid, route, key).filter(o => o.ok), w = teamWants(pid), here = chapIdx(route, key);
  const cards = (opts.length ? opts : [null]).map(o => {
    const b = teamBuild(pid, route, key, o || undefined); if (!b?.target) return null;
    const jids = [b.start, ...b.steps.map(x => x.jid)], nowC = teamClassAt(b, route, key);
    const last = b.steps.filter(x => x.key).at(-1), goalS = last && chapIdx(route, last.key) > here ? last : null;
    const fin = b.steps.filter(x => !x.key).at(-1) || null;
    const mounts = teamMountPlan(pid, jids, route, key, b.mounts_pref || {}).map(m => m.rid).filter(Boolean);
    return { id: o?.id || '', o, b, jids, mounts, nowC, goalS, final: fin ? { jid: fin.jid } : null, kinds: [], why: {} };
  }).filter(Boolean);
  if (!cards.length) return [];
  // kinds come from the stage the build aims at (its «Objetivo», else «Ahora»), with that stage's gear (one pass, without the kit)
  for (const c of cards) { const st = teamStage(pid, c.b, c.nowC, route, key, []), gl = c.goalS ? teamStage(pid, c.b, c.goalS.jid, route, c.goalS.key, []) : null, tg = gl || st;
    Object.assign(c, { pre: st, preGoal: gl, tgt: tg, dbl: tg.dbl, dmg: tg.dmg, syn: [tg.s.w0, tg.s.w1].filter(x => x && teamSyn(pid, x)) });
    c.synSc = (tg.s.w0 && teamSyn(pid, tg.s.w0) ? 2 : 0) + (tg.s.w1 && teamSyn(pid, tg.s.w1) ? 1 : 0); }
  const top = (xs, f) => xs.reduce((a, x) => (f(x) > f(a) ? x : a), xs[0]);
  const skillOf = re => gt((teamCombat(pid).personal_skills || []).find(x => re.test(x.desc || ''))?.es || '');
  const name = x => nm(ITEMS[x]), cls = c => nm(CLASSES[c.tgt.c]);
  const dbl = top(cards, x => x.dbl * 1000 + x.dmg);
  if (dbl.dbl >= 0) { dbl.kinds.push('doble'); dbl.why.doble = t('como {c} dobla al enemigo típico de su capítulo, con {n} de VA de sobra (la que más)', { c: cls(dbl), n: dbl.dbl }); }
  else { dbl.kinds.push('cerca'); dbl.why.cerca = t('ninguna dobla en su clase objetivo; como {c} es la que menos VA necesita: le faltan {n}', { c: cls(dbl), n: -dbl.dbl }); }
  const syn = cards.some(x => x.synSc) ? top(cards, x => x.synSc * 1000 + x.dmg) : null;
  if (syn) {
    const own = syn.syn.find(x => itemOwner(x) === pid), why = w.throw && syn.syn.some(itemThrow) ? skillOf(/al arrojar/) : w.status && syn.syn.some(itemInflicts) ? skillOf(/estado alterado/) : '';
    syn.kinds.push('pasivas'); const ws = list(syn.syn.map(x => (x === own ? ownWeapon(pid, name(x)) : name(x))));
    syn.why.pasivas = why ? t('lleva {w}, que aprovecha {s}', { w: ws, s: why }) : t('lleva {w}', { w: ws });
  }
  const nat = cards[0];
  nat.kinds.push('natural'); nat.why.natural = nat.o ? t('la build publicada principal para la unidad') : t('sin build publicada: la calcula la wiki con sus crecimientos y el árbol de clases');
  const ch = plan?.choice?.[pid], eq = ch && cards.find(x => x.id === ch.rec);
  if (eq) { eq.kinds.push('equipo'); const why = ch.opts.find(x => x.id === ch.rec)?.why || []; eq.why.equipo = why.length ? list(why) : t('la que mejor encaja con el resto de tu equipo'); }
  const best = dbl.kinds.includes('doble') ? 'doble' : 'cerca';
  for (const c of cards) {
    const tr = [];
    if (!c.kinds.includes(best) && dbl.dbl - c.dbl > 0) tr.push(t('en su clase objetivo, {n} de VA menos que la que más se acerca al ataque doble', { n: dbl.dbl - c.dbl }));
    if (syn && !c.kinds.includes('pasivas') && !c.synSc) tr.push(t('sin arma que aproveche sus habilidades personales'));
    if (!c.kinds.includes('natural') && nat.o) tr.push(t('se aparta de la build publicada principal'));
    if (eq && !c.kinds.includes('equipo')) tr.push(t('no es la que mejor encaja con tu equipo'));
    c.trade = tr.length ? list(tr) : t('no renuncia a nada frente a las otras');
  }
  // the stages with their kit, for the card's first goal (doble, pasivas, else its roles)
  for (const c of cards) {
    const goal = c.kinds.includes('doble') || c.kinds.includes('cerca') ? 'doble' : c.kinds.includes('pasivas') ? 'pasivas' : c.b.roles || [];
    c.now = { ...c.pre, kit: teamKit(pid, c.pre.b, c.pre.s, goal, key) }; delete c.pre;
    c.goal = c.preGoal ? { ...c.preGoal, kit: teamKit(pid, c.preGoal.b, c.preGoal.s, goal, c.preGoal.key) } : null;
    c.tgtLab = c.goal ? 'goal' : 'now'; delete c.goalS; delete c.preGoal; delete c.tgt;
    Object.assign(c, { s: c.now.s, kit: c.now.kit, use: c.now.use });  // c.dbl stays the target stage's: the one the label is about
  }
  const rank = c => { const i = VARIANT_KINDS.findIndex(k => c.kinds.includes(k)); return i < 0 ? 9 : i; };
  return cards.sort((a, z) => rank(a) - rank(z));
}
/** first chapter from which a licence can be bought on `route` (index, -1 when unknown) */
const teamLicenceIdx = (route, lic) => {
  const shops = (W.classes?.licences || {})[lic]?.shops;
  return shops ? teamFirst(route, 0, c => shops.some(s => condOk(s.conditions, route, c) && spotAccess(shopSpot(s.shop_jp), route, c.key).ok)) : -1;
};
/** best shop weapon of a type open from `key` on (highest might, then cheaper) */
function teamWeapon(type, route, key) {
  const k = armaKey(type);
  return Object.entries(ITEMS).filter(([, i]) => i.weapon && armaKey(i.weapon.type) === k &&
    (i.obtain || []).some(o => (o.type === 'tienda' || o.type === 'ambulante') && (o.rows || []).some(w => srcOpen(w.conds, route, key)) && spotAccess(sourceSpot(o), route, key).ok))
    .sort((a, b) => (b[1].weapon.might || 0) - (a[1].weapon.might || 0) || (a[1].price || 0) - (b[1].price || 0) || a[0].localeCompare(b[0]))[0]?.[0] || null;
}

/* ---------------- community builds: several per unit, the pick depends on the rest of the team ---------------- */
/** a community path as one class per tier above the start, each usable with `w` and what the earlier ones train; null otherwise.
    Riding, Flying and Armor also rise with manuals and the drill ground, so they never block: {chain, needs} lists the ones to raise that way. */
function teamChain(pid, jids, route, w, key) {
  const start = teamStart(pid, route, key), t0 = CLASSES[start]?.tier || 0, chain = jids.filter(j => CLASSES[j].tier > t0);
  let trained = new Set([w, ...supportOf(start)]);
  const needs = new Set();
  // a second weapon skill an exam asks for (Monje soldado, La Mano Divina, La Apsará) counts when the start or an earlier class trains it
  for (let i = 0; i < chain.length; i++) {
    const canTrain = new Set([start, ...chain.slice(0, i)].flatMap(trainsOf));  // trained before this exam
    const extra = (CLASSES[chain[i]].exam_requirements || []).filter(r => !trained.has(r.es) && (SUPPORT_SKILLS.includes(r.es) || (!r.choice_group && canTrain.has(r.es)))).map(r => r.es);
    extra.forEach(sk => needs.add(sk));
    if (CLASSES[chain[i]].tier !== t0 + 1 + i || !teamUsable(pid, chain[i], route, w, new Set([...trained, ...SUPPORT_SKILLS, ...extra]), partBlk(key))) return null;
    trained = new Set([...trained, ...supportOf(chain[i])]);
  }
  if (!chain.length && !jids.includes(start)) {  // joining at the build's last tier (Part 3): a sideways change to its class, nothing below
    const last = jids.at(-1);
    return CLASSES[last]?.tier === t0 && teamUsable(pid, last, route, w, new Set([...trained, ...SUPPORT_SKILLS]), partBlk(key)) ? { chain: [last], needs: [...needs] } : null;
  }
  return { chain, needs: [...needs] };  // joining already in the build's class: nothing left to climb
}
/** the unit's community builds (WIKI_EXT.builds.units[pid]) for `route`, in the published order; each {…, jids, target, ok, issue}.
    A build is ok when every class exists, the unit may take its target on this route and the target uses the build's weapon. */
function teamOptions(pid, route, key) {
  const part = teamPartOf(key);  // Part 1 builds in Part 1, end-game builds (any route) from Part 2 on
  return (((window.WIKI_EXT || {}).builds?.units || {})[pid] || []).filter(o => (!o.routes || o.routes.includes(route)) && (!o.parts || o.parts.includes(part))).map(o => {
    const jids = (o.path || []).map(es => teamJid(es) || null), bad = (o.path || []).filter((es, i) => !jids[i]);
    const target = bad.length ? null : jids.at(-1);
    const issue = bad.length ? t('clase desconocida: {c}', { c: bad.join(', ') }) :
      !target || !teamCan(pid, target, partBlk(key)) ? t('no puede ser {c}', { c: nm(CLASSES[target] || {}) }) :
      jids.find(j => !teamCan(pid, j, partBlk(key))) ? t('no puede ser {c}', { c: nm(CLASSES[jids.find(j => !teamCan(pid, j, partBlk(key)))]) }) :  // every class of the path, not only the target
      teamClassIdx(target, route) < 0 && target !== teamStart(pid, route, key) ? t('{c} no existe en esta ruta', { c: nm(CLASSES[target]) }) :  // joining in it counts
      !(CLASSES[target].weapons_usable || []).includes(o.weapon) ? t('{c} no usa {w}', { c: nm(CLASSES[target]), w: t(o.weapon || '?').toLowerCase() }) :
      !teamChain(pid, jids, route, o.weapon, key) && !teamPath(pid, target, route, o.weapon, key) ? t('ningún camino de clases llega a {c} con {w}', { c: nm(CLASSES[target]), w: t(o.weapon).toLowerCase() }) : '';
    const needs = (!issue && teamChain(pid, jids, route, o.weapon, key)?.needs) || [];
    return { ...o, jids, target, needs, roles: [...new Set([...(o.roles || []), ...(target ? teamRolesOf(target).filter(r => ['tanque', 'volador', 'montado'].includes(r)) : [])])], ok: !issue, issue };  // what the build is for, plus what its class makes objectively true
  });
}
/** roles nobody may double up on (one is enough) */
const TEAM_ONE = new Set(['bailarin']);
/** {pid: {pick, opts: [{id, score, why}]}} for the members with a valid community build. Each unit, by priority, takes the build that
    best fits what the others' current picks leave: the published order (first = main), +3 for a needed role nobody else covers,
    +2 or +3 for each «when» rule met, −4 for a one-per-team role someone else already has. Three passes, so later picks can move earlier ones. */
function teamChoose(route, key, members, fixed = {}) {
  const prio = teamPriority(route, members, key).map(x => x.pid), opts = {}, pick = {};
  prio.forEach(p => { const o = teamOptions(p, route, key).filter(x => x.ok); if (o.length) { opts[p] = o; pick[p] = o.find(x => x.id === fixed[p]) || o[0]; } });
  const own = p => !!fixed[p] && pick[p].id === fixed[p];  // a build the player chose: it stays, and the others are chosen around it
  const rolesOf = p => opts[p] ? pick[p].roles : (teamBuild(p, route, key)?.roles || []);
  const base = Object.fromEntries(members.filter(p => !opts[p]).map(p => [p, rolesOf(p)]));  // units with no community build: computed roles
  const others = me => [...Object.entries(base).map(([, r]) => r), ...Object.keys(opts).filter(p => p !== me).map(p => pick[p].roles)].flat();
  const score = (me, o, i) => {
    const rest = others(me), why = [];
    let s = -i * 0.5;
    o.roles.filter(r => ROLE_NEEDED.includes(r) && !rest.includes(r)).forEach(r => { s += 3; why.push(t('cubre el hueco de {r}', { r: roleName(r) })); });
    o.roles.filter(r => TEAM_ONE.has(r) && rest.includes(r)).forEach(r => { s -= 4; why.push(t('ya hay {r} en el equipo', { r: roleName(r) })); });
    (o.when || []).forEach(w => {
      if (w.has && members.includes(w.has)) { s += 2; why.push(t('con {p} en el equipo', { p: nm(CHARS[w.has]) })); }
      if (w.lacks && !members.includes(w.lacks)) { s += 2; why.push(t('sin {p} en el equipo', { p: nm(CHARS[w.lacks]) })); }
      if (w.lacks_role && !rest.includes(w.lacks_role)) { s += 3; if (!o.roles.includes(w.lacks_role) || !ROLE_NEEDED.includes(w.lacks_role)) why.push(t('nadie más hace de {r}', { r: roleName(w.lacks_role) })); }  // a needed role already says «cubre el hueco»
    });
    return { id: o.id, score: s, why };
  };
  const best = p => { const sc = opts[p].map((o, i) => score(p, o, i)); return opts[p][sc.reduce((b, x, i) => (x.score > sc[b].score ? i : b), 0)]; };
  for (let pass = 0; pass < 3; pass++) prio.filter(p => opts[p] && !own(p)).forEach(p => { pick[p] = best(p); });
  // pick: the build in use; rec: the one this rule recommends (for a chosen build, what it would pick around the others)
  return Object.fromEntries(Object.keys(opts).map(p => [p, { pick: pick[p].id, rec: own(p) ? best(p).id : pick[p].id, opts: opts[p].map((o, i) => score(p, o, i)) }]));
}
const ROLE_EXTRA = { bailarin: 'Bailarín', golpe: 'Golpe físico', esquiva: 'Esquiva' };
const roleName = r => t((ROLES.find(x => x[0] === r) || [r, ROLE_EXTRA[r] || r])[1]).toLowerCase();

/** full build of `pid` on `route` from chapter `key` (see the page notes for every rule applied); `pick` = one of teamOptions():
    its class path when valid as written, else the best path to its target with its weapon */
function teamBuild(pid, route, key, pick) {
  const c = CHARS[pid], cb = teamCombat(pid), r = c?.routes?.[route];
  if (!c) return null;
  let target = null, found = null;
  const opts = teamTargets(pid, route, key);
  if (pick?.ok) {
    const chain = teamChain(pid, pick.jids, route, pick.weapon, key);
    found = chain ? { path: chain.chain, weapon: pick.weapon } : teamPath(pid, pick.target, route, pick.weapon, key);
    if (found) target = { jid: pick.target, why: t('de la build «{n}»', { n: tx(pick, 'name') }) };
  }
  const picked = !!found;
  if (!found) for (const [jid, why] of opts) { found = teamPath(pid, jid, route, null, key); if (found) { target = { jid, why }; break; } }
  if (!found && opts.length) {  // no listed target is reachable here: best tier-4 class reachable with the main weapon, by growth in the unit's top stats
    const w0 = teamMainWeapon(pid, opts[0][0], route, key), mine = teamTop(teamCombat(pid).growth || {});
    const sum = j => mine.reduce((a, st) => a + teamGrowth(pid, j)[st], 0);
    for (const j of Object.keys(CLASSES).filter(j => CLASSES[j].tier === 4 && (CLASSES[j].weapons_usable || []).includes(w0)).sort((a, b) => sum(b) - sum(a) || a.localeCompare(b))) {
      found = teamPath(pid, j, route, w0, key);
      if (found) { target = { jid: j, why: t('mejor clase alcanzable con {w} en esta ruta', { w: t(w0).toLowerCase() }) }; break; }
    }
  }
  if (!found) {  // nothing above is reachable from where the unit arrives (a late recruit already in a tier-3 class): it stays in that class
    const st = teamStart(pid, route, key), w0 = (CLASSES[st]?.weapons_usable || []).find(x => WEAPON_NAMES.includes(x));
    found = w0 && teamPath(pid, st, route, w0, key);
    if (found) target = { jid: st, why: t('la clase con la que llega') };
  }
  const chain = found ? found.path : [], w = found?.weapon || null;
  const joinIdx = Math.max(0, chapIdx(route, r?.join_key || joinKeyFor(pid, route, key)));
  const start = teamStart(pid, route, key);
  const examIdx = teamFirst(route, 0, ch => (ch.unlocks || []).includes('Examen de aptitud'));  // i18n-ignore (data value)
  // bridge: first listed mastery not on the path, from a class the unit can take with the build's weapon and trained skills, below the target
  const trained = new Set([w, ...supportOf(start), ...chain.flatMap(supportOf)]);
  const bridge = target && BRIDGES.map(sk => [sk, Object.keys(CLASSES).find(j => masteryOf(j) === sk)])
    .find(([, j]) => j && !chain.includes(j) && j !== start && CLASSES[j].tier < CLASSES[target.jid].tier && CLASSES[j].tier >= Math.max(2, CLASSES[start]?.tier || 0) && teamUsable(pid, j, route, w, trained, partBlk(key)));
  const path = [...chain];
  if (bridge) { const at = path.findIndex(j => CLASSES[j].tier > CLASSES[bridge[1]].tier); path.splice(at < 0 ? path.length : at, 0, bridge[1]); }
  let prevKind = CLASSES[start]?.mount_kind || null, from = joinIdx;
  const ch = routeChapters(route);
  const steps = path.map(jid => {
    const k = CLASSES[jid], g = teamGrowth(pid, jid), lv = k.recommended_level || null;
    const floor = Math.max(from, examIdx, teamLicenceIdx(route, k.licence), teamClassIdx(jid, route));  // = classFromIdx where the class exists; a start class missing on the route still waits for exams
    // a divine class (tier 5) has no recommended level: its object waits in a Templo del Halo room (Dng_022 chests), the spot opens in
    // Part 3 from chapter 4 (game data, «4章以降»; Hub_000_Part3 shows it then) and each room takes one Llave del Halo
    // (Dng_022 AccessOpenDoor), the keys being Part 3 chests (Dng_040, Dng_200_V5, Dng_300_V2/V5, Dng_400_V1)
    const at = k.tier === 5 ? teamFirst(route, floor, x => x.part === 3 && x.n >= 4) : lv ? teamFirst(route, floor, x => x.level && x.level[1] >= lv) : -1;
    if (at >= 0) from = at;
    const floors = STAT_KEYS.filter(s => (k.certification_floors?.[s] || 0) > (cb.base?.[s] || 0)).map(s => [s, k.certification_floors[s]]);
    const kind = k.mount_kind || null, keep = kind && prevKind === kind, lost = kind && prevKind && prevKind !== kind;
    if (kind) prevKind = kind;
    const top = teamTop(g);
    const kn = kind && t(kind);
    const why = [t('Crecimientos en la clase: {g}', { g: top.map(s => `${statName(s)} ${g[s]}`).join(', ') }),
      masteryOf(jid) && t('habilidad maestra {s}', { s: gt(masteryOf(jid)) }),
      kind && (keep ? t('sigue en {k}: conserva el vínculo', { k: kn }) : lost ? t('pasa a {k}: el vínculo empieza de cero', { k: kn }) : t('monta {k}', { k: kn }))].filter(Boolean).join(' · ');
    return { jid, level: lv, key: at >= 0 ? ch[at].key : '', licence: k.licence_es || '', growth: g, top, floors, mastery: masteryOf(jid),
      mastery_rec: MAST_REC.has(masteryOf(jid)), bridge: !!bridge && jid === bridge[1], kind, why };
  });
  const fin = CLASSES[target?.jid] || {};
  const masteries = [...new Set(steps.map(s => s.mastery).filter(Boolean))].sort((a, b) => MAST_REC.has(b) - MAST_REC.has(a));
  return {
    pid, start, target: target?.jid || '', target_why: target?.why || '', steps, bridge: bridge ? { jid: bridge[1], skill: bridge[0] } : null,
    skills: masteries,  // personal skills are always on; only masteries need a slot
    kind: fin.mount_kind || null, weapon: w, weapons: w ? [{ type: w, iid: teamWeapon(w, route, key) }] : [], roles: picked ? pick.roles : teamRolesOf(target?.jid),
    late: !!(r?.recruit_key && !r?.join_key), final_growth: target ? teamGrowth(pid, target.jid) : null,
    ...(picked ? { pick: pick.id, pick_needs: pick.needs || [], mounts_pref: teamBuildMounts(pick) } : {}),
  };
}

/* ---------------- roles ---------------- */
const ROLES = [['tanque', 'Tanque'], ['sanador', 'Sanador'], ['volador', 'Volador'], ['mago', 'Mago'], ['arquero', 'Arquero'], ['montado', 'Montado']];
const ROLE_NEEDED = ['tanque', 'sanador', 'volador', 'mago', 'arquero'];
/** roles a class covers: white magic heals, black magic casts, bow shoots, Pegaso/Bau fly, Def modifier ≥ 5 tanks */
function teamRolesOf(jid) {
  const k = CLASSES[jid]; if (!k) return [];
  const w = k.weapons_usable || [];
  return [(k.flat_modifiers?.Def || 0) >= 5 && 'tanque', w.includes('Magia blanca') && 'sanador', ['Pegaso', 'Bau'].includes(k.mount_kind) && 'volador',
    w.includes('Magia negra') && 'mago', w.includes('Arco') && 'arquero', k.mounted && 'montado'].filter(Boolean);
}
/** {cover: {role: [pid]}, gaps: [role], fix: {role: [[pid, jid]]}} — fix lists members whose alternative class would fill a gap */
function teamRoles(builds, route) {
  const cover = Object.fromEntries(ROLES.map(([r]) => [r, builds.filter(b => b.roles.includes(r)).map(b => b.pid)]));
  const gaps = ROLE_NEEDED.filter(r => !cover[r].length);
  const alts = builds.map(b => [b.pid, ((window.WIKI_EXT || {}).minmax?.chars || []).find(x => x.pid === b.pid)?.alt?.[0], b.target]).filter(([p, j, t]) => j && j !== t && teamCan(p, j) && (!route || teamClassIdx(j, route) >= 0)).map(([p, j]) => [p, j]);
  const fix = Object.fromEntries(gaps.map(r => [r, alts.filter(([, j]) => teamRolesOf(j).includes(r))]));
  return { cover, gaps, fix };
}

/** what to train for the exams of a build (teamBuild result): per skill the highest rank any exam on its steps asks, with the class that
    asks it. In a choice group («Espada C o Lanza C») only one side counts: the build weapon when it is one, else the first. [{skill, rank, rank_n, for}] */
function teamFocus(b) {
  const best = {};
  for (const st of b?.steps || []) {
    const req = CLASSES[st.jid]?.exam_requirements || [], grp = req.filter(r => r.choice_group);
    const pick = grp.find(r => r.es === b.weapon) || grp[0];
    for (const r of req.filter(x => !x.choice_group || x === pick))
      if (!best[r.es] || r.rank_n > best[r.es].rank_n) best[r.es] = { skill: r.es, rank: r.rank, rank_n: r.rank_n, for: st.jid };
  }
  return Object.values(best).sort((a, b) => b.rank_n - a.rank_n);
}
/** «Armas y equipo»: the weapons worth having for the team builds, by weapon type (ARMAS order), from the plan's gear (what each unit
    can carry now and the alternatives), its shopping list and its forge rows. [{type, items: [{iid, why, where, spot, price, pay, who, note, refine}]}];
    why: «comprar» (shop or barter), «conseguir» (chest, quest, starting gear) or «refinar» (only the forge step is new) */
function teamArms(plan) {
  const by = new Map(), add = (iid, o) => { const w = ITEMS[iid]?.weapon; if (!w) return;
    const cur = by.get(iid) || { iid, type: w.type, who: [], why: o.why, where: o.where || '', spot: o.spot || null, price: o.price || 0, pay: o.pay || [], note: o.note || '', refine: null };
    cur.who = [...new Set([...cur.who, ...(o.who || [])])]; if (o.note && (!cur.note || cur.note === 'arma eficaz')) cur.note = o.note;  // a buy note (the battle, who) says more than «arma eficaz» if (!cur.where && o.where) Object.assign(cur, { where: o.where, spot: o.spot, price: o.price || 0, why: o.why });
    by.set(iid, cur); return cur; };
  const how = k => (k === 'tienda' || k === 'ambulante' || k === 'barter' ? 'comprar' : 'conseguir');
  for (const g of plan.gear || []) {
    if (g.now) add(g.now.iid, { why: how(g.now.kind), where: g.now.where, spot: g.now.spot, price: g.now.price, pay: g.now.pay, who: [g.pid] });
    (g.options || []).forEach(o => add(o.iid, { why: 'comprar', where: o.where, spot: o.spot, price: o.price, who: [g.pid], note: o.effective ? 'arma eficaz' : '' }));
  }
  for (const sp of plan.shop?.buy || []) for (const x of sp.items) add(x.iid, { why: 'comprar', where: x.offer.where, spot: x.offer.spot, price: x.offer.price, pay: x.offer.pay, who: [], note: x.why });
  for (const r of plan.forge?.rows || []) if (!r.repair) { const c = add(r.iid, { why: 'refinar', who: r.users || [] }); if (c) c.refine = { to: r.to, n: r.n, gold: r.gold, mats: r.mats }; }
  const order = ARMAS.map(a => a[0]);
  return order.map(type => ({ type, items: [...by.values()].filter(i => i.type === type && i.who.length).sort((a, b) => (b.refine ? 1 : 0) - (a.refine ? 1 : 0) || b.who.length - a.who.length || (ITEMS[b.iid].weapon.might - ITEMS[a.iid].weapon.might)) }))
    .filter(g => g.items.length);
}
/** roles a unit gives on `route` at `key`: its valid builds' roles, or the computed build's when it has none */
function teamUnitRoles(pid, route, key) {
  const o = teamOptions(pid, route, key).filter(x => x.ok);
  return [...new Set(o.length ? o.flatMap(x => x.roles || []) : teamBuild(pid, route, key)?.roles || [])];
}
/** basic roles with nobody in `members` (pids, lord included) and up to 3 recruits of the route who could fill each, best first
    (route or part rating, then the chapter they can join): [{role, count, picks: [{pid, ch}]}]. `builds`: the plan's, so the roles agree */
function teamGaps(route, key, members, builds = teamPlan(route, key, members.filter(p => CHARS[p]?.routes?.[route]?.recruit_key)).builds) {
  const roleOf = p => builds.find(b => b.pid === p)?.roles || [];
  const count = Object.fromEntries(ROLE_NEEDED.map(r => [r, members.filter(p => roleOf(p).includes(r)).length]));
  const pool = teamChips(route, key).filter(p => CHARS[p].routes[route].recruit_key && !members.includes(p));
  const order = teamPriority(route, pool, key).map(x => x.pid);
  return ROLE_NEEDED.filter(r => !count[r]).map(r => ({ role: r, count: 0,
    picks: order.filter(p => teamUnitRoles(p, route, key).includes(r)).slice(0, 3).map(p => ({ pid: p, ch: CHARS[p].routes[route].recruit_key })) }));
}

/* ---------------- recruitment timeline (was the recruit planner) ---------------- */
/** plan for `route`: one step per pid recruitable there (automatic joins and unknown pids are skipped), sorted by chapter */
function planRecruits(route, pids) {
  const steps = [...new Set(pids || [])].map(pid => [pid, CHARS[pid]?.routes?.[route]]).filter(([, x]) => x?.recruit_key && x.cost)
    .map(([pid, x]) => ({ start_by_key: x.recruit_key, pid, action: t('Reclutar a {p}', { p: nm(CHARS[pid]) }), items: x.cost.items.map(i => ({ ...i })),
      gold: x.cost.gold || 0, support: x.cost.support, renown: x.cost.renown }))
    .sort((a, b) => chapOrder(a.start_by_key) - chapOrder(b.start_by_key) || CHARS[a.pid].es.localeCompare(CHARS[b.pid].es, 'es'));
  const totals = { gold: 0, items: {} };
  steps.forEach(s => { totals.gold += s.gold; s.items.forEach(i => { totals.items[i.id] = (totals.items[i.id] || 0) + i.n; }); });
  return { steps, totals };
}

/** members of the team picked for `route` as a Set, or null when no recruit is picked (pages then behave as before) */
const teamNow = (route = ctxGet().route) => { const rec = ctxRecruits(route); return ROUTE_IDS.includes(route) && rec.length ? new Set(teamMembers(route, ctxGet().key, rec, ctxDrop(route))) : null; };

/* ---------------- recruit states ---------------- */
/** «no», «quiero» (in the team, still to recruit), «tengo» (in the team, recruited) or «llega» for a unit
    of `route` at chapter `key`. Story joiners: «tengo» from their chapter, «llega» before it, «no» when taken out.
    `c` is ctxGet() or any stored ctx ({team | recruits, have, drop}). */
function teamState(pid, route, key, c = ctxGet()) {
  const x = CHARS[pid]?.routes?.[route]; if (!x) return 'no';
  if (x.join_key) return (c.drop || []).includes(pid) ? 'no' : chapIdx(route, x.join_key) <= chapIdx(route, key) ? 'tengo' : 'llega';
  if (!ctxTeamRaw(c).includes(pid)) return 'no';
  return (c.team ? ctxGotRaw(c) : c.have || []).includes(pid) ? 'tengo' : 'quiero';
}
/** the one count of the selection: the chips of `route` at `key` by state (the lord is no chip). Equipo and Ajustes read it. */
function teamCounts(route, key, c = ctxGet()) {
  const out = { tengo: [], quiero: [], llega: [], no: [] };
  teamChips(route, key).forEach(p => out[teamState(p, route, key, c)].push(p));
  return out;
}
/** «9 en el equipo» (the lord counts) */
const teamCountTxt = n => t('{n} en el equipo', { n: 1 + n.tengo.length + n.quiero.length + n.llega.length });

/* ---------------- selector edits: the list never folds mid-edit ---------------- */
/** editing: the selector was touched since the page was entered (session only). Folded = a saved selection, not editing, and
    not stored as unfolded (ctx.fold === false). «Plegar» folds; entering the page again with a selection shows it folded. */
const teamUi = { editing: false, all: false, open: null, fix: null };  // all: «Ver todos» opened; open: the unit being edited; fix: the gap «Arreglar» opened the dialog for
const teamLeave = () => { teamUi.editing = false; teamUi.all = false; };
/** one selector action: {eq: pid} cycles a chip, {fold: bool} folds or unfolds the selector, {add: [pid]} puts units that are out into the
    team («Añadir unidad», «Completar equipo»: a recruit as «quiero», a story joiner taken out back in) without unfolding the selector */
function teamApply(a) {
  if (a.fold != null) { teamUi.editing = !a.fold; if (a.fold) ctxSetFold(true); return; }
  if (Array.isArray(a.add)) { const { route, key } = ctxGet(), out = teamOut(route, key); a.add.forEach(p => { if (typeof p === 'string' && out.includes(p)) ctxToggle(p, route); }); return; }
  teamUi.editing = true;
  if (a.eq) ctxToggle(a.eq);
}

/* ---------------- whole plan ---------------- */
/** everything the page shows, for `route` at chapter `key` with the picked `recruits` («quiero» + «tengo»); gifts only for `want`.
    `picks` (ctxPicks of that route and part): a build the player chose stays and the others are chosen around it (choice[pid].rec is
    the recommended one); the class, weapons and equipment of each unit (slots, teamSlots) follow its build, and the build's main
    weapon and the gear line follow weapon 1, so Equipo, Capítulo (shopping, refining) and the character page say the same */
function teamPlan(route, key, recruits, drop = [], want = recruits, picks = ctxPicks(route, undefined, partBlk(key))) {
  const members = teamMembers(route, key, recruits, drop), prio = teamPriority(route, members, key);
  const choice = teamChoose(route, key, members, Object.fromEntries(Object.entries(picks).filter(([, x]) => x.b).map(([p, x]) => [p, x.b])));
  const pickOf = p => choice[p] && teamOptions(p, route, key).find(o => o.id === choice[p].pick);
  const builds = prio.map(x => teamBuild(x.pid, route, key, pickOf(x.pid)));
  const gearAll = teamGear(route, key, members, builds), slots = {};
  for (const b of builds) {
    if (!b?.start) continue;
    const g = gearAll.find(x => x.pid === b.pid), s = slots[b.pid] = teamSlots(b, g, route, key);
    if (b.weapon) b.weapons = [{ type: b.weapon, iid: s.w0 || null }];
    b.equip = s.g ? { iid: s.g, why: s.gWhy } : null;  // the character ficha shows it with its reason
    b.dbl = s.dbl;  // double-attack margin with weapon 1 on the chapter's typical enemy (null: spells or no weapon)
    if (g) teamGearSync(g, s, route, key);
  }
  const team = new Set(members);
  const mounts = teamAssignMounts(builds.flatMap(b => teamMountStages(b).map(st => { const mg = teamMountGrowth(b.final_growth, b.target), auto = teamMountWants(b.pid, st.kind, mg, route, key, team), pref = b.mounts_pref?.[st.kind];
    const ranked = [...new Set([pref].filter(r => r && auto.includes(r)).concat(auto))];  // the build's own mount first
    return { pid: b.pid, kind: st.kind, ranked, pick: null, score: Object.fromEntries(ranked.map(r => [r, teamMountSc(MOUNTS[r], mg) * teamMountMul(st.classes)])) }; })));
  const wantP = prio.map(x => x.pid).filter(p => want.includes(p) && GIFT_BY_PID[p]);
  const gifts = teamGifts(wantP, route, key);
  const shop = teamShopping(route, key, builds, mounts);
  // «tengo»: picked recruits not in «quiero», story joiners from their chapter, the lord
  const have = members.filter(p => !want.includes(p) && (p === LORDS[route] || !CHARS[p].routes[route].join_key || chapIdx(route, CHARS[p].routes[route].join_key) <= chapIdx(route, key)));
  const gear = gearAll.filter(g => have.includes(g.pid));
  return { route, key, prio, choice, slots, builds, mounts, roles: teamRoles(builds, route), gifts, round: teamGiftRound(want.filter(p => members.includes(p) && CHARS[p]?.routes?.[route]?.recruit_key), route, key, members), week: teamWeek(route, key, want.filter(p => members.includes(p))), shop,
    gear, forge: teamForge(route, key, builds, shop, gear) };
}
