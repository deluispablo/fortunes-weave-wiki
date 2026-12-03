/* Fortune's Weave · team planner, equipment per «tengo» unit («Builds y equipamiento» in Equipo). */
'use strict';

/* ---------------- equipment per unit («Equipamiento» in Equipo) ---------------- */
const RANK_OF = { espada: 'Sword', lanza: 'Lance', hacha: 'Axe', arco: 'Bow', punos: 'Brawl', 'magia-negra': 'BlackMagic', 'magia-blanca': 'WhiteMagic' };
/** shortcut: a unit's weapon rank is its own proficiency EXP; the game has no per-chapter rank gate (the one limit, Variable
    成長制限_技能 = 4 (D+), is set only for Theodora's chapter 1 battle SC13_00 and cleared at its end) and an exam passes with ranks
    missing (Job 不合格係数), so neither the chapter nor the class fixes it. The page reads no save, so the chapter caps it (game scale
    1 E, 3 D, 5 C, 7 B, 9 A): 3 (D, iron) in the prologue and before Part 1 chapter 6, 5 (C) for the rest of Part 1, 7 (B, silver) from
    Part 2; upgrade if the page ever reads the save's ranks. */
const teamRankCap = key => { const c = CAPS[key]; return !c ? 5 : c.part >= 2 ? 7 : c.part === 0 || c.n < 6 ? 3 : 5; };
/** a weapon's rating in Mejores armas for the chapter's part (S 0, A 1, B 2, unrated 9) */
const teamTierN = (iid, key) => { const r = armsTier(iid, CAPS[key]?.part || 1); return r ? ARMS_RANK[r.tier] ?? 9 : 9; };
/** the class `b` is in at chapter `key`: the last step of its build whose exam chapter is reached */
const teamClassAt = (b, route, key) => { const i = chapIdx(route, key); let j = b.start; (b.steps || []).forEach(s => { if (s.key && chapIdx(route, s.key) <= i) j = s.jid; }); return j; };
/** Con at the chapter's lowest recommended level: ⌊Fue ÷ 5⌋ + the «Con +N» reductions (Skill 効果 21, here a personal one: Peso pesado),
    as the game's attack speed does (main 0x6e0aac); Fue is teamStat's estimate (personal base and growth, class growth and flat modifiers) */
const teamCon = (pid, key, cls) => Math.floor(teamStat(pid, cls, key, 'Str') / 5) + teamWants(pid).con;

/* ---------------- synergy: what a unit's personal skills ask of its gear and what each piece gives (game text and weapon data) ---------------- */
const STATUS = 'Veneno|Confusión|Silencio|Sueño', TEAM_WANTS = {};  // i18n-ignore — game status names, matched in Spanish item text
/** what the unit's personal skills ask, read from their game text: throw 'lanza'|'hacha' (a bonus when throwing one: Brazo lanzador),
    status (a bonus on a foe with a status: Despotismo), wmul (its equipment weighs ×wmul: Músculo), con (Con +N: Peso pesado) */
const teamWants = pid => (TEAM_WANTS[pid] ??= (() => { const d = (teamCombat(pid).personal_skills || []).map(s => s.desc || '').join(' ');
  return { throw: /al arrojar una lanza/.test(d) ? 'lanza' : /al arrojar un hacha/.test(d) ? 'hacha' : '', status: /padece un estado alterado/.test(d),
    wmul: +(/peso del equipo de la unidad al (\d+) %/.exec(d)?.[1] || 100) / 100, con: +(/Otorga Con \+(\d+)/.exec(d)?.[1] || 0),
    nodbl: +(/ni la unidad ni el enemigo pueden realizar ataques dobles, otorga Ata \+(\d+)/.exec(d)?.[1] || 0) }; })());  // Todo a una carta: Atk when nobody doubles
/** Atk bonuses of the unit's personal skills learnt by level `lv` (game text «Ata +N»): throw (lance|hacha) and throwAtk, statusAtk */
const teamSkillAtk = (pid, lv) => { const ps = (teamCombat(pid).personal_skills || []).filter(x => (x.level || 1) <= lv), atk = re => Math.max(0, ...ps.filter(x => re.test(x.desc || '')).map(x => +(/Ata \+(\d+)/.exec(x.desc)?.[1] || 0)));
  return { throw: teamWants(pid).throw, throwAtk: atk(/al arrojar un/), statusAtk: atk(/padece un estado alterado/) }; };
/** the weight unit `pid` carries with pieces `iids` (weapon + equipped accessories, shields included: Unit::GetWeight sums every equipped
    種類 13 piece, main 0x6e9dc0). Músculo multiplies the sum by 値/100 = 0.8 (0x85ee58) and the game truncates it once (fcvtzs, 0x6e0abc) */
const teamWt = (pid, ...iids) => Math.floor(iids.reduce((n, x) => n + (ITEMS[x]?.weapon?.weight || 0), 0) * teamWants(pid).wmul);
/** a thrown weapon: a lance or axe that also reaches 2 squares (the game's throwing lances, 所持スキル 投擲槍, are exactly the lances with range 1–2) */
const itemThrow = iid => { const w = ITEMS[iid]?.weapon, ty = w && armaKey(w.type || ''); return (ty === 'lanza' || ty === 'hacha') && (w.range?.[1] || 1) >= 2 ? ty : ''; };
/** the status a piece inflicts, from its game text («inflige Veneno», «puede infligir Confusión»; a weapon «envenenado/a» poisons through its art) */
const itemInflicts = iid => { const e = ITEMS[iid]?.effect_es || ''; return new RegExp(`\\b(?:inflige|infligir) (${STATUS})`).exec(e)?.[1] || (/\benvenenad[oa]\b/.test(e) ? 'Veneno' : ''); };
/** the status a piece pays off against (more damage dealt or less taken when the foe has it): Gema tóxica, Gema medicinal, Máscara demencial */
const itemPays = iid => { const e = ITEMS[iid]?.effect_es || ''; return /enemigos envenenados|enemigo padece Veneno/.test(e) ? 'Veneno' : /enemigos confundidos/.test(e) ? 'Confusión' : ''; };
let ITEM_OWNER = null;
/** the unit a weapon belongs to, from its game text: «Otorga a Esmeralda…» (Grasitha, Respondedora), «…del padre de Esmeralda» (Tridente de Sinza) */
const itemOwner = iid => { ITEM_OWNER ??= Object.fromEntries(Object.entries(CHARS).map(([p, c]) => [c.es, p]));
  const m = /(?:Otorga a|padre de|madre de) ([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)/.exec(ITEMS[iid]?.weapon?.type ? ITEMS[iid].effect_es || '' : ''); return (m && ITEM_OWNER[m[1]]) || ''; };
/** a weapon fits unit `pid` beyond raw power: its own weapon, a thrown one for a thrower, one that inflicts a status for a status hunter */
const teamSyn = (pid, iid) => itemOwner(iid) === pid || (!!teamWants(pid).throw && itemThrow(iid) === teamWants(pid).throw) || (teamWants(pid).status && !!itemInflicts(iid));
/** weapon order before power: its own weapon, then a synergy weapon (a cursed one after a clean one); a weapon of another unit or a cursed one
    with no synergy is never handed out (→ 9) */
const teamSynRank = (pid, iid) => { const o = itemOwner(iid); if (o && o !== pid) return 9; if (o) return 0;
  return teamSyn(pid, iid) ? (isCursed(iid) ? 2 : 1) : isCursed(iid) ? 9 : 3; };
/** the class does not live on dodging: a tank, an armoured class (trains Coraza) or the Cuadriguero (the game's own heavy cavalry) */
const teamNoDodge = (cls, roles = []) => roles.includes('tanque') || (CLASSES[cls]?.skills_trainable_q?.Coraza || 0) > 0 || CLASSES[cls]?.es === 'Cuadriguero';  // i18n-ignore
/** why equipment piece `iid` is worth carrying for a unit (c: {pid, cls, roles, key, w0, magic: the build's spell type or null, inflicts: Set}), '' when it only costs.
    Weight adds to weapon 1's (Mejor equipamiento rules); Con / Vel bonuses and the avoid change from the item data. → [order, why] | null */
function teamEquipWhy(iid, c) {
  const it = ITEMS[iid], w = it?.weapon || {}, e = it?.effect_es || '', sec = it?.section || '';
  const con = teamCon(c.pid, c.key, c.cls), base = c.w0 ? teamWt(c.pid, c.w0) : 0, conB = +(/Con \+(\d+)/.exec(e)?.[1] || 0), spdB = w.stat_bonus?.Spd || 0;
  const loss0 = Math.max(0, base - con), loss1 = Math.max(0, teamWt(c.pid, c.w0, iid) - con - conB), dAS = spdB - (loss1 - loss0);
  const f = teamFight(c.pid, c.cls, c.key, con), dbl0 = teamDblGap(f, c.w0) >= 0, dbl1 = teamDblGap(f, c.w0, iid) >= 0, noDodge = teamNoDodge(c.cls, c.roles);  // the one double-attack rounding
  const hand = ACC_RULES.find(r => r.name === it?.es && r.test(c.cls, { pid: c.pid, key: c.key, loss: loss0, roles: c.roles, magic: c.magic }));
  if (dbl0 && !dbl1) return null;  // it would cost the double attack (a shield weighs like any accessory: Unit::GetWeight)
  if (conB && loss0 > 0 && !dbl0 && dbl1) return [1, t('Con +{n}: sin el peso que le sobra llega al ataque doble', { n: conB })];
  if (spdB && !dbl0 && dbl1) return [1, t('Vel +{n}: llega al ataque doble', { n: spdB })];
  const pay = itemPays(iid);
  if (pay && c.inflicts.has(pay) && dAS >= 0) return [2, t('sus armas infligen {s} y esta pieza rinde contra ese estado', { s: t(pay) })];
  if (itemInflicts(iid) && /ataque mágico/.test(e) && c.magic && teamWants(c.pid).status && dAS >= 0) return [2, t('inflige {s} y su habilidad personal rinde más contra un enemigo con un estado alterado', { s: t(itemInflicts(iid)) })];
  if (isCursed(iid)) return null;  // a cursed treasure only for the synergies above
  if (hand) return [3, t(hand.why)];
  if (conB && loss0 > 0 && noDodge) return [4, t('Con +{n}: recupera {m} de velocidad de ataque y no vive de la esquiva', { n: conB, m: Math.min(conB, loss0) })];
  if (/ataque doble/.test(e) && dbl1 && dAS >= 0) return [5, t('ya ataca dos veces: el segundo golpe pega más')];
  if (/^Escudos/.test(sec) && c.roles.includes('tanque')) return [6, t('tanque: más defensa')];
  return null;
}
/** the equipment for a unit (c as teamEquipWhy) among `cands` (iids open here, best rated first): the one with the strongest reason, or none */
const teamEquip = (c, cands) => cands.map(iid => [iid, teamEquipWhy(iid, c)]).filter(x => x[1]).sort((a, z) => a[1][0] - z[1][0])[0] || null;
const teamLv = key => CAPS[key]?.level?.[0] || 1;
const teamStatAt = (base, growth, flat, lv) => base + growth * (lv - 1) / 100 + flat;
/** estimated stat `st` of the unit at the chapter's lowest recommended level in class `cls` (personal base and growth, class growth and flat modifiers) */
/** `pid`'s level at `key`: the chapter's (teamLv), or higher when a recruit joining there arrives above it (teamJoin) */
const teamUnitLv = (pid, key) => {  // the join chapter is judged from where Mi partida is (a later stage of a unit recruited now is your own level)
  const r = CAPS[key]?.route, c = ctxGet(), from = c.route === r && chapIdx(r, c.key) >= 0 && chapIdx(r, c.key) <= chapIdx(r, key) ? c.key : key;
  const j = r && CAPS[key].part === 1 && teamJoin(pid, r, from); return Math.max(teamLv(key), j && j.key === key ? j.lv : 0); };
const teamStat = (pid, cls, key, st) => teamStatAt(teamCombat(pid).base?.[st] || 0, teamGrowth(pid, cls)[st], CLASSES[cls]?.flat_modifiers?.[st] || 0, teamUnitLv(pid, key));
/** stat `st` of a typical enemy of the chapter: the mean over the highest class tier whose recommended level is reached (tier 1 before that) */
const teamFoe = (key, st) => {
  const lv = teamLv(key), all = Object.values(CLASSES).filter(c => c.tier >= 1 && c.recommended_level && c.class_base_stats);
  const top = Math.max(1, ...all.filter(c => c.recommended_level <= lv).map(c => c.tier)), pick = all.filter(c => c.tier === top);
  return pick.reduce((a, c) => a + teamStatAt(c.class_base_stats[st] || 0, c.class_base_growth?.[st] || 0, c.flat_modifiers?.[st] || 0, lv), 0) / (pick.length || 1);
};
/** the unit and the chapter's typical enemy for teamWeaponCmp (lv: the chapter's lowest recommended level, for skills learnt by level) */
const teamFight = (pid, cls, key, con) => ({ pid, con, lv: teamUnitLv(pid, key), spd: teamStat(pid, cls, key, 'Spd'), str: teamStat(pid, cls, key, 'Str'), foeSpd: teamFoe(key, 'Spd'), foeDef: teamFoe(key, 'Def') });
/** attack speed above the double-attack line with weapon `iid` (≥ 0: doubles the typical enemy; < 0: how much it falls short). VA = Vel −
    max(0, weight − Con) (main 0x6e0970); double at VA − enemy VA > 3, i.e. ≥ 4 (0x7a00dc). shortcut: the typical enemy's weapon is unknown,
    so its VA is taken as its Vel (its weight can only lower it, so a double shown here holds). Only a sure double counts (Vel rounded
    down, the enemy's rounded up).
    `g`: an equipment piece carried too (its weight adds; its Con +N and Vel bonus count) */
const teamDblGap = (f, iid, g = '') => { const conB = g ? +(/Con \+(\d+)/.exec(ITEMS[g]?.effect_es || '')?.[1] || 0) : 0, spdB = g ? ITEMS[g]?.weapon?.stat_bonus?.Spd || 0 : 0;
  return Math.floor(f.spd + spdB) - Math.max(0, teamWt(f.pid, iid, g) - f.con - conB) - Math.ceil(f.foeSpd + 4); };
/** the double-attack margin of unit `pid` in class `cls` at `key` with weapon `iid` and equipment `g` (the number Equipo and the ficha show) */
const teamDouble = (pid, cls, key, iid, g = '') => teamDblGap(teamFight(pid, cls, key, teamCon(pid, key, cls)), iid, g);
/** damage per round of weapon `iid` on the chapter's typical enemy: first hit + the double's second hit when it is sure, minus one point per
    attack speed lost. Bonuses from the data: Brazo lanzador's Atk on a thrown lance and Despotismo's Atk on the hits after a status weapon's
    first one (their personal skill texts, from the skill's level), a sword's second hit ×1.2 (SID_剣スキル) */
function teamRoundDmg(f, iid) {
  const w = ITEMS[iid].weapon, loss = Math.max(0, teamWt(f.pid, iid) - f.con), sk = teamSkillAtk(f.pid, f.lv);
  const atk = (w.might || 0) + f.str + (sk.throw && itemThrow(iid) === sk.throw ? sk.throwAtk : 0), st = itemInflicts(iid) ? sk.statusAtk : 0;
  const two = teamDblGap(f, iid) >= 0 ? Math.max(1, Math.floor(atk * ((w.equip_skills || []).includes('SID_剣スキル') ? 1.2 : 1)) + st - f.foeDef) : 0;
  return Math.max(1, atk - f.foeDef) + two - loss;
}
/** weapon order for a unit (`f` from teamFight, `main` its build type): first the build type; then the damage per round (teamRoundDmg): a
    weapon that loses the double falls behind a lighter one that keeps it unless it out-damages it, synergy bonuses included; then the unit's
    own weapon and its synergy weapons (teamSynRank), hit, id. A unit that cannot double the enemy with any weapon puts its own and synergy
    weapons before the damage */
function teamWeaponCmp(f, main) {
  const w = iid => ITEMS[iid].weapon, memo = {}, score = iid => (memo[iid] ??= teamRoundDmg(f, iid));
  // a unit too slow to double this enemy even with no weight lost: the double is out of reach, so its own and synergy weapons go first
  const reach = teamDblGap(f, '') >= 0, syn = (a, z) => teamSynRank(f.pid, a) - teamSynRank(f.pid, z);
  return (a, z) => (armaKey(w(z).type) === main) - (armaKey(w(a).type) === main) || (reach ? 0 : syn(a, z)) || score(z) - score(a) || syn(a, z) || w(z).hit - w(a).hit || a.localeCompare(z);
}
/** every weapon that can be had at chapter `key`: {iid: [{kind, where, spot, price, once}]} — quest rewards up to the chapter,
    chests at reachable places, shops and merchants open now (shops never run out: shortcut, stock is not tracked) */
function teamGearPool(route, key) {
  const c = CAPS[key] || {}, idx = chapIdx(route, key), pool = {};
  const put = (iid, s) => { if (ITEMS[iid]?.weapon && !QUEST_DELIVER.has(ITEMS[iid].es)) (pool[iid] ??= []).push(s); };
  for (const [iid, it] of Object.entries(ITEMS)) {
    if (!it.weapon) continue;
    for (const o of it.obtain || []) {
      if (o.type !== 'recompensa' || !o.quest) continue;
      const first = QUEST_FIRST[o.quest]?.[route];
      if (first && chapIdx(route, first) <= idx && rewardOpen(o.when, route, first) && questAvail(o.quest, route)) put(iid, { kind: 'mision', where: QUEST[o.quest]?.es || '', quest: o.quest, once: true });
    }
    for (const o of it.obtain || []) {  // a weapon the story hands over (Tridente de Sinza, Grasitha): from that chapter of that route on
      if (!o.story) continue;
      const [rn, pt, n] = o.story, at = chapIdx(route, rn ? `${route}-${pt}-${n}` : `comun-${pt}-${n}`);
      if ((!rn || rn === ROUTE_NUM[route]) && at >= 0 && at <= idx) put(iid, { kind: 'historia', where: o.what, once: true });
    }
    for (const o of teamOffers(iid, route, key)) if (o.type !== 'barter' || barterOk(o, route, key))
      put(iid, { kind: o.type, where: o.where, spot: o.spot || o.home, price: o.type === 'barter' ? 0 : o.price, pay: o.pay, once: false });
  }
  Object.entries((window.WIKI_EXT || {}).detalle?.chests || {}).forEach(([sp, rows]) => {
    if (!spotAccess(sp, route, key).ok) return;
    rows.forEach(r => put(r.length < 2 || c.part !== 3 ? r[0] : r[1], { kind: 'cofre', where: SPOTS[sp]?.es || '', spot: sp, once: true }));
  });
  return pool;
}
/** equipment pieces open on `route` at `key` (shields, accessories, equipment staves the player can have), the best rated in Mejor
    equipamiento first: [{iid, src}] with src a pool source ({where, spot, price}) or the catalog's */
function teamEquipOpen(route, key) {
  const pool = slotPool(route, key), cat = slotCat(route, planPt(key)), here = chapIdx(route, key), eq = new Set(planEquip()), out = new Map();
  for (const ty of GEAR_TYPES) for (const x of cat[ty] || []) if (x.idx >= 0 && x.idx <= here && eq.has(x.iid)) out.set(x.iid, pool[x.iid]?.[0] || x.src || {});
  for (const iid of eq) if (pool[iid] && !out.has(iid)) out.set(iid, pool[iid][0]);
  return [...out].map(([iid, src]) => ({ iid, src }));
}
/** the equipment teamEquip picks for unit `c` with what is open here → {iid, where, spot, price, why} | null */
function teamEquipFor(c, route, key) {
  const open = teamEquipOpen(route, key), hit = teamEquip(c, open.map(x => x.iid)); if (!hit) return null;
  const src = open.find(x => x.iid === hit[0]).src || {}, o = teamOffers(hit[0], route, key)[0];
  return { iid: hit[0], where: o?.where || src.where || '', spot: o ? o.spot || o.home : src.spot, price: o ? o.price : src.price, why: hit[1][1] };
}
/** equipment for the «tengo» units `have` on `route` at `key` (builds: the team builds). Per unit, in priority order:
    now: the strongest weapon of the build's main weapon type when the class at `key` can use it; otherwise of a type the class can use
    and the build's classes also use (a healer never gets a sword because Augur happens to allow one), within the chapter's rank cap,
    ranked by teamWeaponCmp (attack speed lost and the double attack on a typical enemy count); one-off pieces (chest, quest reward) go to one unit.
    options: up to 3 other weapons sold now at a reachable place, with the price. acc: the equipment with a reason for this unit (teamEquipFor), or none.
    Order: damage per round with the double attack and the synergy bonuses (teamWeaponCmp), then the unit's own weapon and its synergy
    weapons; never another unit's weapon nor a cursed one without a synergy. */
function teamGear(route, key, have, builds) {
  const pool = teamGearPool(route, key), taken = new Set(), cap = teamRankCap(key), out = [];
  const effective = iid => Object.values(EFF_ITEMS).some(a => a.includes(iid));  // the specialised effective weapons Compras also uses
  for (const { pid } of teamPriority(route, have, key)) {
    const b = builds.find(x => x.pid === pid); if (!b) continue;
    const cls = teamSlotClass(b, route, key).c, usable = (CLASSES[cls]?.weapons_usable || []).map(armaKey).filter(t => RANK_OF[t]);
    const main = armaKey(b.weapon || ''), con = teamCon(pid, key, cls);
    const build = new Set([b.start, ...(b.steps || []).map(s => s.jid)].flatMap(j => (CLASSES[j]?.weapons_usable || []).map(armaKey)));
    const caster = /^magia-/.test(main) && (CLASSES[cls]?.weapons_usable || []).some(x => armaKey(x) === main);  // spells are each unit's own: a caster never gets a physical weapon; a caster build in a class that cannot cast yet fights with what that class uses (teamSlots)
    const types = caster ? [] : usable.includes(main) ? [main] : usable.filter(t => build.has(t));
    const ok = iid => { const w = ITEMS[iid]?.weapon; return w && teamSynRank(pid, iid) < 9 && types.includes(armaKey(w.type || '')) && (w.rank?.[RANK_OF[armaKey(w.type)]] || 1) <= cap && !(CAPS[key]?.part === 1 && isSilver(iid)); };
    const heavy = iid => Math.max(0, teamWt(pid, iid) - con) >= 2;  // −2 attack speed or worse: a lighter option is worth showing
    const rank = teamWeaponCmp(teamFight(pid, cls, key, con), main);
    const own = (teamCombat(pid).start_items || []).map(n => ITEM_BY_ES[n]).filter(i => i && ok(i)).map(iid => ({ iid, src: { kind: 'inicial', where: '', once: false } }));
    const tag = (iid, s) => `${iid}|${s.kind}|${s.where}`, free = iid => s => !s.once || !taken.has(tag(iid, s));
    const cands = [...own, ...Object.entries(pool).filter(([iid]) => ok(iid)).flatMap(([iid, ss]) => { const s = ss.find(free(iid)); return s ? [{ iid, src: s }] : []; })];
    cands.sort((x, y) => rank(x.iid, y.iid) || teamTierN(x.iid, key) - teamTierN(y.iid, key) || (x.src.price || 0) - (y.src.price || 0));  // a tie: the one Mejores armas rates
    const best = cands[0] || null;
    if (best?.src.once) taken.add(tag(best.iid, best.src));
    const nowW = best ? ITEMS[best.iid].weapon : null;
    // options: same weapon type, sold now at a reachable place, and worth it: stronger, effective, or about as strong and lighter
    const t0 = armaKey(ITEMS[best?.iid]?.weapon.type || b.weapon || ''), m0 = nowW?.might || 0;
    const worth = iid => ITEMS[iid].weapon.might > m0 || effective(iid) || (best && heavy(best.iid) && !heavy(iid) && ITEMS[iid].weapon.might >= m0 - 3);
    const opts = [];
    for (const x of cands.filter(x => x.iid !== best?.iid && armaKey(ITEMS[x.iid].weapon.type) === t0 && worth(x.iid))) {
      if (opts.length >= 3) break;
      if (opts.some(o => o.iid === x.iid)) continue;
      const o = (pool[x.iid] || []).filter(s => (s.kind === 'tienda' || s.kind === 'ambulante') && s.price > 0 && s.spot && spotAccess(s.spot, route, key).ok).sort((a, z) => a.price - z.price)[0];
      if (o) opts.push({ iid: x.iid, where: o.where, spot: o.spot, price: o.price, effective: effective(x.iid) });
    }
    const acc = teamEquipFor({ pid, cls, roles: b.roles || [], key, w0: best?.iid || '', magic: caster ? main : null, inflicts: new Set([itemInflicts(best?.iid)].filter(Boolean)) }, route, key);
    // a stronger weapon of the same type that asks for more rank than the cap: an option for when the unit gets there
    const hi = Object.entries(pool).filter(([iid]) => { const w = ITEMS[iid]?.weapon, rk = w && (w.rank?.[RANK_OF[armaKey(w.type || '')]] || 1);
      return w && armaKey(w.type) === (nowW ? armaKey(nowW.type) : main) && rk > cap && rk <= 9 && (!nowW || armsScore(w) > armsScore(nowW) + 0.5) && !(CAPS[key]?.part === 1 && isSilver(iid)); })
      .sort(([a], [z]) => armsScore(ITEMS[z].weapon) - armsScore(ITEMS[a].weapon) || a.localeCompare(z))[0];  // better = higher weapon score (might, hit, crit, weight)
    const higher = hi ? (() => { const w = ITEMS[hi[0]].weapon, rk = w.rank[RANK_OF[armaKey(w.type)]], s = hi[1][0];
      return { iid: hi[0], rank: rk >= 9 ? 'A' : rk >= 7 ? 'B' : 'C', type: armaKey(w.type), where: s.where, spot: s.spot }; })() : null;
    // spells are each unit's own list (no tome is sold or found): a magic build gets no weapon to buy, never a fallback sword
    const spells = caster ? main : null;
    out.push({ pid, cls, con, spells, higher, now: best && { iid: best.iid, ...best.src, heavy: heavy(best.iid), loss: Math.max(0, teamWt(pid, best.iid) - con) }, options: opts, acc });
  }
  return out.sort((a, z) => bySerial(a.pid, z.pid));
}
