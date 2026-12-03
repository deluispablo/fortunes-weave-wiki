/* Fortune's Weave · wiki2 · Builds catalog: every unit with community builds for a route and part, each class step with the chapter
   it opens on that route (classFromIdx), sorted by the route's tier. Rendered by builds() in minmax.js. */
'use strict';
const BUILD_RANK = ['S+', 'S', 'S-', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];  // every grade the tiers use: an unknown one sorts last
/** «S/A+» → mean index of its parts; no tier → last */
const buildRank = t => { const xs = t ? String(t).split('/').map(x => BUILD_RANK.indexOf(x.trim())).filter(i => i >= 0) : []; return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 99; };
const buildPart = p => (p >= 2 ? 2 : 1);
/** the chapter the catalog reads: Mi partida's when it is on that route and part (Parts 2–3 count as one), else the first one */
function buildsKey(route, part) {
  const c = ctxGet(), ck = CAPS[c.key];
  if (ctxChosen() && ck && c.route === route && buildPart(ck.part) === buildPart(part)) return c.key;
  const ch = (route ? routeChapters(route) : Object.keys(CAPS).filter(k => CAPS[k].route === 'comun').map(k => ({ key: k, ...CAPS[k] }))).find(x => buildPart(x.part) === buildPart(part) && x.part >= 1);
  return ch ? ch.key : '';
}
/** one unit's builds for `route` and `part` (route '' → the end-game builds): {pid, tier, order, team, builds: [{...build, jids, ok, issue,
    steps: [{jid, tier, req, idx, now}]}]} — the same object for the Builds catalog and the character ficha. `ctx` caches what the catalog computes once */
function buildsUnit(pid, route, part, ctx = {}) {
  const B = (window.WIKI_EXT || {}).builds || {}, end = buildPart(part) === 2;
  const key = ctx.key ?? buildsKey(route, part), mine = ctx.mine ?? (ctxChosen() && key === ctxGet().key), here = ctx.here ?? (route ? chapIdx(route, key) : -1);
  const tiers = ctx.tiers ?? ((end ? B.tiers?.final : B.tiers?.[route]) || {}), team = ctx.team !== undefined ? ctx.team : route ? teamNow(route) : null;
  const pp = ctx.pp ?? (end ? [2, 3] : [1]), p2 = ctx.p2 ?? (route && end ? routeChapters(route).findIndex(c => c.part >= 2) : -1);
  const x = route ? CHARS[pid].routes?.[route] || {} : {}, arrive = route ? Math.max(0, p2, chapIdx(route, x.join_key || x.recruit_key)) : -1;
  const rows = route ? teamOptions(pid, route, key)
    : (B.units[pid] || []).filter(o => !o.routes && (!o.parts || o.parts.some(n => pp.includes(n)))).map(o => ({ ...o, jids: o.path.map(es => teamJid(es) || null), ok: true, issue: '' }));
  const start = route ? teamStart(pid, route, key) : null;
  const builds = rows.map(o => {
    // the unit's real start class first (a late recruit joins already promoted), then only the build's classes above it: never a class it is past
    const t0 = CLASSES[start]?.tier || 0, jids = start ? [start, ...o.jids.filter(j => j && j !== start && (CLASSES[j]?.tier || 0) >= t0)] : o.jids.filter(Boolean);
    // on a route the steps and their chapters are the plan's (teamBuild), as Equipo and the ficha's variant cards show them
    const tb = route && o.ok ? teamBuild(pid, route, key, o) : null, row = jid => { const k = CLASSES[jid]; return { jid, tier: +k.tier || 0, req: k.exam_requirements_es || '', idx: -1, now: false }; };
    const steps = tb?.target ? [{ ...row(tb.start), start: true }, ...tb.steps.map(x => ({ ...row(x.jid), idx: x.key ? chapIdx(route, teamStepKey(route, key, x.key)) : -1 }))]
      : jids.map(jid => { const g = route && o.ok ? classFromIdx(jid, route) : -1; return { ...row(jid), idx: g < 0 ? -1 : Math.max(g, arrive) }; });
    if (mine) { const n = steps.map((s, i) => (s.start && i === 0) || (s.idx >= 0 && s.idx <= here)).lastIndexOf(true); if (n >= 0) steps[n].now = true; }
    return { ...o, steps };
  }).sort((a, b) => b.ok - a.ok);
  return { pid, tier: tiers[pid] || null, order: route ? arrive : CHARS[pid].serial ?? 0, team: !!team?.has(pid), builds, key };
}
/** [{pid, tier, order, team, builds: [{...build, jids, ok, issue, steps: [{jid, tier, req, idx, now}]}]}]; route '' → only Parts 2–3 (Part 1 is shown per route) */
function buildsCatalog(route, part) {
  const B = (window.WIKI_EXT || {}).builds || {}, end = buildPart(part) === 2;
  if (!route && !end) return [];
  const key = buildsKey(route, part), mine = ctxChosen() && key === ctxGet().key, here = route ? chapIdx(route, key) : -1;
  const tiers = (end ? B.tiers?.final : B.tiers?.[route]) || {}, team = route ? teamNow(route) : null;
  const pp = end ? [2, 3] : [1];
  const p2 = route && end ? routeChapters(route).findIndex(c => c.part >= 2) : -1;  // Parts 2–3: a class step never opens in a Part 1 chapter
  const out = [];
  const inPart1 = p => { const x = CHARS[p].routes?.[route], k = x && (x.join_key || x.recruit_key); return !!k && CAPS[k]?.part === 1; };
  const pids = [...new Set([...Object.keys(B.units || {}), ...(route && !end ? Object.keys(CHARS).filter(inPart1) : [])])].filter(p => CHARS[p]).sort();
  for (const pid of pids) {
    const u = buildsUnit(pid, route, part, { key, mine, here, tiers, team, p2, pp });
    if (u.builds.length || (route && !end && inPart1(pid))) out.push(u);  // a Part 1 unit of the route stays, «no build proposed»
  }
  return out.sort((a, b) => buildRank(a.tier) - buildRank(b.tier) || a.order - b.order || a.pid.localeCompare(b.pid));
}
/** the 8 Divine classes (one unit each): item, candidates from the end-game builds and each one's other end-game build */
function buildsDivine() {
  const units = ((window.WIKI_EXT || {}).builds || {}).units || {};
  const endOf = pid => (units[pid] || []).filter(o => !o.routes && (!o.parts || o.parts.some(n => n >= 2))).map(o => ({ ...o, jids: o.path.map(es => teamJid(es) || null) }));
  return Object.keys(CLASSES).filter(j => +CLASSES[j].tier === 5).map(jid => ({
    jid, item: CLASSES[jid].licence,
    cands: Object.keys(units).filter(p => CHARS[p]).sort().flatMap(pid => { const e = endOf(pid), b = e.find(o => o.jids.at(-1) === jid);
      return b ? [{ pid, build: b, alt: e.find(o => o.jids.at(-1) !== jid) || null }] : []; }),
  }));
}

/* ---------------- a build's mounts: one block for the catalog, the character ficha and the tier list ---------------- */
const mountStatLine = o => STAT_KEYS.filter(k => o?.[k]).map(k => `${statName(k)} +${o[k]}`).join(', ');
/** an earlier mounted step for build `b` (same tier, usable with its weapon, later steps still reachable) that grows more in the target's
    top 4 stats once the best mount there is counted: {i, from, to, rid, gain} or null. Only where mounts can be had (teamCatchOpen) */
function buildEarlyMount(pid, b, route, key) {
  if (!route || !b.ok || !teamCatchOpen(route, key)) return null;
  const ch = teamChain(pid, b.jids, route, b.weapon, key); if (!ch) return null;
  const start = teamStart(pid, route, key), seq = [start, ...ch.chain], top = teamTop(teamGrowth(pid, b.target), 4);
  const val = (j, rid, mul) => top.reduce((a, s) => a + teamGrowth(pid, j)[s] + (rid ? (MOUNTS[rid].growth_by_bond?.['5']?.[s] || 0) * mul : 0), 0);
  const firstM = seq.findIndex(j => CLASSES[j].mount_kind);
  let best = null;
  seq.forEach((j, i) => {
    if (CLASSES[j].mount_kind || (firstM >= 0 && i > firstM)) return;
    const before = [b.weapon, ...supportOf(start), ...seq.slice(0, i).flatMap(supportOf)];
    for (const alt of Object.keys(CLASSES).filter(a => a !== j && CLASSES[a].tier === CLASSES[j].tier && CLASSES[a].mount_kind)) {
      if (!teamUsable(pid, alt, route, b.weapon, new Set([...before, ...SUPPORT_SKILLS]), partBlk(key))) continue;
      const after = new Set([...before, ...supportOf(alt), ...seq.slice(i + 1).flatMap(supportOf)]);
      if (!seq.slice(i + 1).every(n => teamExamOk(n, after))) continue;
      const rid = teamMountWants(pid, CLASSES[alt].mount_kind, teamGrowth(pid, b.target), route, key).find(r => !MOUNTS[r].default_class_mount);
      if (!rid) continue;
      const gain = val(alt, rid, alt === CUADRI ? 2 : 1) - val(j, null, 1);
      if (gain > 0 && (!best || gain > best.gain)) best = { i, from: j, to: alt, rid, gain };
    }
  });
  return best;
}
/** where to lure a mount (a teamMountSpots row) at `key`: the place, its rare/common chance, the Prestigio it asks for and how to reveal
    it first (spotAccess on Cai's route: capture is Cai's). Equipo's team mounts and every build card say it the same way */
function mountSpotHtml(spot, key) {
  const a = spotAccess(spot.spot, 'cai', key);
  return [`${L('lugar', spot.spot, spot.es)} ${pct(spot.pct)}`, a.renown && t('Prestigio {n}', { n: a.renown }),
    a.reveal?.length && t('antes hay que descubrirlo ({how})', { how: esc(a.reveal.slice(0, 2).join(t(' o '))) })].filter(Boolean).join(' · ');
}
/** the mounts of build `b` (its class path b.jids from the unit's start class): per mount type the mount in use and why (the build names
    it, or it adds the most to the unit's growths in the target class), where to lure it, from when, and how to feed it */
function buildMountHtml(pid, b, route, key, hl = 5, seen = null) {  // seen: {m: Map(row detail → card name), v: this card's name}
  const jids = (b.jids || []).filter(Boolean), start = route ? teamStart(pid, route, key) : null, i = start ? jids.indexOf(start) : -1;
  const path = start && i < 0 && !jids.length ? [] : start && i < 0 ? [start, ...jids.filter(j => CLASSES[j].tier > CLASSES[start].tier)] : i > 0 ? jids.slice(i) : jids;
  const pref = teamBuildMounts(b), plan = teamMountPlan(pid, path, route, key, pref), part = CAPS[key]?.part || 1;
  const early = buildEarlyMount(pid, b, route, key);
  if (!plan.length && !early) return '';
  const open = route && teamCatchOpen(route, key);
  const rows = plan.map(st => {
    const who = st.classes.map(j => L('clase', j)).join(', ');
    if (!st.rid) return `<li><b>${esc(t(st.kind))}</b> (${who}): <span class="mut">${t(open ? 'ninguna montura de este tipo se captura aquí' : 'la montura de clase, sin bonos')}</span></li>`;
    const o = st.opts.find(x => x.rid === st.rid), owner = o?.owner, tag = owner ? t('propia de {p}', { p: L('personaje', owner) }) : o?.rare ? t('rara') : t('común');
    const rides = new Set(MOUNTS[st.rid]?.riding_classes || []), ride = [...st.classes].reverse().find(j => rides.has(CLASSES[j]?.es));  // only a class this mount carries
    const named = pref[st.kind] && pref[st.kind] !== st.rid && MOUNTS[pref[st.kind]]?.unique_q ? pref[st.kind] : null;  // a personal mount the build names, for another unit
    const why = pref[st.kind] === st.rid ? t('la nombra la build') : named ? t('la build nombra {m}, montura personal de {p}; aquí no se cuenta como cedible: esta', { m: L('montura', named), p: L('personaje', ownerOf(MOUNTS[named])) })
      : ride ? t('la que más suma a sus crecimientos en {c}', { c: L('clase', ride) }) : t('la que más suma a sus crecimientos');
    const spot = st.opts.find(o => o.rid === st.rid)?.spot, f = st.feed;
    const capIdx = route === 'cai' && part === 1 ? Math.max(teamCaptureIdx('cai'), chapIdx('cai', CHARS[pid].routes?.cai?.join_key || CHARS[pid].routes?.cai?.recruit_key || '')) : -1;
    const when = owner ? '' : part === 1 && capIdx >= 0 ? t('se captura desde el {c}', { c: chapMid(routeChapters('cai')[capIdx].key) }) : part >= 2 ? t('en la Parte 3 se captura desde la sección 2 con Cai en el ejército') : '';
    const feed = f ? t('comida: {ty} de sabor {ta} ★★★ ({fs}), {n} puntos; vínculo 5 en {d} días ({d2} con su plato favorito)', { ty: esc(t(f.type)), ta: esc(t(f.taste)), fs: f.foods.map(x => L('objeto', x.iid, x.es)).join(', ') || '—', n: f.meal, d: f.days, d2: f.days_fav }) : '';
    const bits = [why, mountStatLine(st.g5) && t(st.double ? '{g} con vínculo 5 (doble en Cuadriguero)' : '{g} con vínculo 5', { g: mountStatLine(st.g5) }), !st.double && st.classes.includes(CUADRI) && t('el doble mientras sea Cuadriguero'),
      spot && mountSpotHtml(spot, key), when, st.early && st.at >= 0 && t('aliméntala antes del examen de {c}', { c: L('clase', path[st.at + 1] || st.classes[0]) }), feed].filter(Boolean);
    const head = `<li><b>${esc(t(st.kind))}</b> (${who}): ${L('montura', st.rid)} <span class="mm-tag">${tag}</span>`, rest = bits.slice(1).join(' · '), was = seen?.m.get(st.rid + rest);  // the why can change with the class; the rest is the mount's own
    if (seen && !was) seen.m.set(st.rid + rest, seen.v);
    return head + `<br><small class="mut">${was ? why + ' · ' + t('el resto, como en «{v}»', { v: was }) : bits.join(' · ')}</small></li>`;
  });
  const earlyHtml = early ? `<li>${t('Montura temprana: {to} en vez de {from}, con {m}: +{g} en sus atributos clave.', { to: L('clase', early.to), from: L('clase', early.from), m: L('montura', early.rid), g: early.gain })}</li>` : '';
  const none = !open && plan.some(st => !st.rid) ? `<p class="mut">${t(part === 1 ? 'En esta ruta no se capturan monturas en la Parte 1: la clase va con su montura de clase, sin bonos.' : 'En la Parte 2 no hay monturas; en la Parte 3 se capturan con Cai en el ejército.')}</p>` : '';  // said once per card
  return `<div class="bd-m"><h${hl}>${t('Monturas')}</h${hl}><ul class="mm-ol">${rows.join('')}${earlyHtml}</ul>${none}</div>`;
}

/** a build text (why, fits) escaped, with every weapon or equipment named by its game name linked to its ficha (longest names first) */
let ITEM_RE = null, ITEM_ID = null;
function linkItems(text) {
  if (!ITEM_RE) { ITEM_ID = {}; for (const [k, i] of Object.entries(ITEMS)) if (i.weapon && i.es && i.es.length >= 4 && !ITEM_ID[i.es]) ITEM_ID[i.es] = k;
    ITEM_RE = new RegExp(`(^|[^\\p{L}])(${Object.keys(ITEM_ID).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'gu'); }
  return esc(text || '').replace(ITEM_RE, (m, pre, n) => pre + L('objeto', ITEM_ID[n]));
}
/** a chapter link inside a sentence: «desde el cap. 1-9» (chapLink's label starts a line: «Cap. 1-9») */
const chapMid = k => (chapLink(k) || '').replace('>Cap. ', '>cap. ');
/** a filter as a wrapping row of links (no dropdown): every option visible, the current one marked (aria-current); the Equipo order and
    the Builds catalog filters. URL state as filterCtl: ?key=value, '' clears it */
const chipRow = (path, qs, key, opts, cur, label, tr = tl) => `<div class="chiprow" role="group" aria-label="${esc(t(label))}"><span class="chiprow-k">${esc(t(label))}</span>` +
  opts.map(([v, lb]) => `<a class="chip${v === cur ? ' on' : ''}" href="${esc(qsHref(path, qs, { [key]: v }))}"${v === cur ? ' aria-current="true"' : ''}>${esc(tr(lb))}</a>`).join('') + '</div>';
/* ---------------- build variants (teamVariants): one card renderer for Equipo, the character ficha and the Builds catalog ---------------- */
/** a class icon for unit `pid`: the female sprite (Icon_Job, job_f) for a woman, else the male one */
const jobIco = (jid, pid, cls = 'ico') => img((CHARS[pid]?.gender === 'f' && ico().job_f?.[jid]) || ico().job?.[jid], cls);
/** the double-attack margin of weapon 1 (teamDblGap) on the chapter's typical enemy: a sentence, the short form under an «Ataque doble» label */
const dblText = d => (d == null ? '' : d >= 0 ? t('Ataque doble al enemigo típico: sí (+{n} de VA de margen)', { n: d }) : t('Ataque doble al enemigo típico: no (le faltan {n} de VA)', { n: -d }));
const vaWord = d => (d >= 0 ? t('le sobran {n}', { n: d }) : t('le faltan {n}', { n: -d }));  // a margin in words: a bare sign reads both ways
const dblShort = d => (d >= 0 ? t('sí, con {n} de VA de sobra', { n: d }) : t('no, le faltan {n} de VA', { n: -d }));
const VARIANT_LBL = { doble: 'Ataque doble', cerca: 'Más cerca de doblar', pasivas: 'Pasivas personales', natural: 'Natural', equipo: 'Para tu equipo' };
const VARIANT_DEF = { doble: 'dobla al enemigo típico en su clase objetivo', cerca: 'ninguna dobla; la que menos VA le falta', pasivas: 'armas para sus habilidades personales', natural: 'la build publicada principal', equipo: 'la que pide tu equipo' };
const variantLegend = () => `<p class="mut eq-vleg">${[...Object.keys(VARIANT_DEF).map(k => `<b>${esc(t(VARIANT_LBL[k]))}</b> = ${esc(t(VARIANT_DEF[k]))}`), `<b>${esc(t('Otra build publicada'))}</b> = ${esc(t('otra opción publicada que no destaca en ningún criterio'))}`].join(' · ')}</p>`;
/** where a recommended skill or art comes from (teamKit's `from`): mastering a class, a proficiency rank, or a weapon */
const kitFrom = f => (f.jid ? t('al dominar {c}', { c: L('clase', f.jid) }) : f.iid ? t('con {i}', { i: L('objeto', f.iid) }) : f.prof ? t(f.later ? 'con {p} {r}, más adelante' : 'con {p} {r}', { p: esc(t(f.prof)), r: esc(f.rank) }) : '');
const kitList = xs => xs.map(x => `${L('habilidad', x.id)} <small class="mut">(${[esc(x.why), kitFrom(x.from)].filter(Boolean).join(' · ')})</small>`).join('<br>');  // inline: a kv value is phrasing content
/** a weapon or piece on a card: icon, link, what it is effective against in words (touch has no hover), cursed mark */
const cardItem = x => (x ? itemIco(x, 'ico') + L('objeto', x) + (ITEMS[x].weapon?.effective || []).map(e => ` <small class="eff-w">${effIcons(x, { size: 'inline' }) ? img(ico().factor?.[e.type + e.x], 'eff-i') : ''}×${e.x} ${esc(utName(e.type))}</small>`).join('') +
  (isCursed(x) ? ' · ' + esc(t('Tesoro maldito')) : '') : '');
/** the rows of one stage (teamStage): weapons, equipment, double attack, skills, arts, how to use it */
function stageRows(st, prev = null) {  // `prev` (the «Ahora» stage): the «Objetivo» block shows only what changes
  const s = st.s, u = st.use, kit = st.kit;
  const weap = s.magic && !s.w0 ? esc(t('Hechizos propios')) + (s.spellIds.length ? ': ' + s.spellIds.map(x => L('habilidad', x)).join(', ') : '') : [cardItem(s.w0), cardItem(s.w1)].filter(Boolean).join(' · ') || `<span class="mut">${t('ninguna arma ni hechizo que pueda usar como {c}', { c: L('clase', st.c) })}</span>`;
  const pu = prev?.use, use = [['Bueno contra', u.good, pu?.good], ['Evita', u.avoid, pu?.avoid], ['Junto a', u.pair, pu?.pair]].filter(([, xs, was]) => xs.length && JSON.stringify(xs) !== JSON.stringify(was)).map(([h, xs]) => `<span class="bd-use"><i>${t(h)}:</i> ${esc(xs.join('; '))}</span>`).join('<br>');
  const ps = prev?.s, had = xs => new Set((xs || []).map(x => x.id)), newOf = (xs, old) => xs.filter(x => !old.has(x.id));
  const same = { w: ps && ps.w0 === s.w0 && ps.w1 === s.w1 && ps.magic === s.magic, g: ps && ps.g === s.g };
  const sk = prev ? newOf(kit.skills, had(prev.kit.skills)) : kit.skills, ar = prev ? newOf(kit.arts, had(prev.kit.arts)) : kit.arts;
  const dbl = st.dbl == null ? '' : esc(dblShort(st.dbl)) + (prev?.dbl != null && prev.dbl !== st.dbl ? ` <small class="mut">(${esc(t(st.dbl > prev.dbl ? '{n} VA más cerca que ahora' : '{n} VA más lejos que ahora', { n: Math.abs(st.dbl - prev.dbl) }))})</small>` : '');
  const rows = kvRows([[t('Armas'), same.w ? '' : weap],
    [t('Equipamiento'), same.g ? '' : s.g ? cardItem(s.g) + (s.gWhy ? ` <small class="mut">${esc(s.gWhy)}</small>` : '') : `<span class="mut">${t('ninguno: nada compensa su peso')}</span>`],
    [t('Ataque doble'), dbl],
    [prev ? t('Habilidades nuevas') : t('Habilidades ({n} huecos)', { n: 5 }), kitList(sk) || (prev ? '' : `<span class="mut">${t('ninguna destaca para esta build')}</span>`)],
    [prev ? t('Técnicas nuevas') : t('Técnicas ({n} huecos)', { n: kit.artSlots }), kitList(ar) || (prev ? '' : `<span class="mut">${t('ninguna a su alcance')}</span>`)],
    [t('Cómo usarlo'), use]]);
  return rows + (prev ? `<p class="mut eq-same">${t('Lo demás, como ahora.')}</p>` : '');
}
/** one variant card (teamVariants row `c`): a box with its heading (kinds, name), why, the class steps with their chapter and exam, then two
    blocks that never mix: «Ahora» (the class reached at `key`, what it can use there) and «Objetivo» (the build's last class with a chapter,
    at that chapter); a divine end class with no chapter in the data is named without numbers. Then what it gives up, its mounts and, in
    Equipo, the «Usar esta build» tap (`buttons`; the build in use shows as a state, not a live button) */
function variantCardHtml(pid, c, route, key, { rec = null, pick = null, buttons = false, hl = 4, seen = null } = {}) {
  const h1 = hl + 1, h2 = Math.min(6, hl + 2);  // card title one level under the «Variantes de build» heading, its blocks one more
  const tgtC = (c.goal || c.now).c;
  const chip = k => `<span class="cp-tag eq-vk eq-vk-${k}">${t(VARIANT_LBL[k])}${k === 'cerca' ? ' ' + esc(t(c.dbl >= 0 ? 'le sobran {n} VA en {c}' : 'le faltan {n} VA en {c}', { n: Math.abs(c.dbl), c: nm(CLASSES[tgtC]) })) : ''}</span>`;
  // both margins, so a label about the target never reads as the class held now
  const vaLine = c.goal && c.now.dbl != null && c.goal.dbl != null ? `<p class="mut eq-va">${esc(t('VA para doblar: ahora {a} · objetivo {b}', { a: vaWord(c.now.dbl), b: vaWord(c.goal.dbl) }))}</p>` : '';
  const tags = c.kinds.length ? c.kinds.map(chip).join(' ') : `<span class="cp-tag eq-vk">${t('Otra build publicada')}</span>`;
  const on = buttons && c.id && c.id === pick, ch = k => chapLink(k) || '';
  const nowAt = [c.b.start, ...c.b.steps.map(x => x.jid)].lastIndexOf(c.nowC), nowB = i => (i === nowAt ? ` <b class="bd-now">${t('ahora')}</b>` : '');  // the «Ahora» class, marked as the catalog marks it
  const steps = [`<li>${jobIco(c.b.start, pid)}${L('clase', c.b.start)} <span class="mut">· ${t('clase de inicio')}</span>${nowB(0)}</li>`, ...c.b.steps.map((x, i) => `<li>${jobIco(x.jid, pid)}${L('clase', x.jid)} <span class="mut">· ${
    [esc(tx(CLASSES[x.jid], 'tier')), CLASSES[x.jid].exam_requirements_es && t('examen: {r}', { r: esc(dataTx(CLASSES[x.jid].exam_requirements_es)) }), x.key ? t('desde el {c}', { c: chapMid(teamStepKey(route, key, x.key)) }) : t('sin capítulo en los datos')].filter(Boolean).join(' · ')}</span>${nowB(i + 1)}</li>`)].join('');
  const fin = c.final && (c.final.divine ? t('Objetivo final: {c}, clase divina. Su objeto está en una sala del Templo del Halo, que se abre con las cinco Llaves del Halo; los datos no fijan el capítulo, así que aquí no hay números para ella.', { c: L('clase', c.final.jid) })
    : t('Objetivo final: {c}; su nivel recomendado no se alcanza en esta parte, así que aquí no hay números para ella.', { c: L('clase', c.final.jid) }));
  // a block already drawn on an earlier card of this unit (`seen`: html → that card's name) is named, not repeated
  const name = esc(c.o ? tx(c.o, 'name') : t('Build calculada')), once = (html, msg) => {
    if (!seen || !html) return html; const o = seen.get(html); if (!o) { seen.set(html, name); return html; }
    return `<p class="mut eq-same">${t(msg, { v: o })}</p>`; };
  const nowH = `<h${h2} class="eq-blk">${t('Ahora ({c}): {k}', { c: ch(key), k: jobIco(c.now.c, pid) + L('clase', c.now.c) })}</h${h2}>`;
  return `<li class="card eq-var${on ? ' eq-cur' : ''}"><h${h1} class="eq-vt">${tags} <span>${esc(c.o ? tx(c.o, 'name') : t('Build calculada'))}</span>${c.id && c.id === rec ? ` <span class="cp-tag">${t('Recomendada')}</span>` : ''}</h${h1}>` +
    vaLine + kvRows([...c.kinds.map(k => [t('Por qué: {k}', { k: t(VARIANT_LBL[k]) }), esc(c.why[k])]), [t('La build'), c.o && tx(c.o, 'why') ? linkItems(tx(c.o, 'why')) : ''], [t('Elígela si'), c.o && tx(c.o, 'fits') ? linkItems(tx(c.o, 'fits')) : '']]) +
    `<ol class="mm-ol bd-steps">${steps}</ol>` +
    nowH + once(stageRows(c.now), 'Igual que en «{v}».') +
    (c.goal ? `<h${h2} class="eq-blk">${t('Objetivo: {k}, desde el {c}', { k: jobIco(c.goal.c, pid) + L('clase', c.goal.c), c: chapMid(c.goal.key) })}</h${h2}>` + stageRows(c.goal, c.now) : '') +
    (fin ? `<p class="mut">${fin}</p>` : '') + kvRows([[t('Renuncia a'), esc(c.trade)]]) +
    buildMountHtml(pid, { jids: c.jids, ok: true, name: c.o?.name, why: c.o?.why }, route, key, h2, seen && { m: seen, v: name }) +
    (buttons && c.id ? (on ? `<p class="eq-inuse" role="status"><span class="cp-tag">${t('Build en uso')}</span></p>`
      : `<button type="button" class="txtbtn txtbtn-2 eq-b" data-eq-b="${esc(pid)}|${esc(c.id)}" aria-pressed="false">${t('Usar esta build')}</button>`) : '') + '</li>';
}
/** `pid`'s build variants on `route` at `key` as one list of cards (variantCardHtml); `plan` (teamPlan) adds «Para tu equipo» and the
    recommended build; `pick`/`buttons` as in variantCardHtml. Every surface draws its variants through here */
function buildVariantsHtml(pid, route, key, plan = null, { pick = null, buttons = false, hl = 4, head = true } = {}) {
  const cards = teamVariants(pid, route, key, plan), rec = plan?.choice?.[pid]?.rec || null;
  if (!cards.length) return '';
  return `<div class="eq-vars">${head ? `<h${hl}>${t('Variantes de build')}</h${hl}>` : ''}${variantLegend()}<ul class="eq-bs" aria-label="${esc(t('Builds de {p}', { p: nm(CHARS[pid]) }))}">` +
    (seen => cards.map(c => variantCardHtml(pid, c, route, key, { rec, pick, buttons, hl, seen })).join(''))(new Map()) + '</ul></div>';
}

/** the team plan when `pid` is in your team on `rt` at `key` (as Equipo counts it: teamMembers), else null: «Para tu equipo» needs it */
const variantPlan = (rt, key, pid) => (teamMembers(rt, key, ctxRecruits(rt), ctxDrop(rt)).includes(pid) ? teamPlan(rt, key, ctxRecruits(rt), ctxDrop(rt)) : null);
/** the Builds catalog's variant block for `pid` on `rt` at `key` */
const bdVariants = (rt, pid, key) => buildVariantsHtml(pid, rt, key, variantPlan(rt, key, pid), { hl: 3 });  // beside the h3 build cards
// the catalog's variant blocks fill when they scroll near the screen (one unit's cards cost a plan; the page renders without them)
if (typeof window !== 'undefined' && window.IntersectionObserver && window.MutationObserver && document.body) {
  const fill = v => { if (v.childElementCount) return; const [rt, pid, key] = v.dataset.bdV.split('|'); v.innerHTML = bdVariants(rt, pid, key); };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }), { rootMargin: '800px 0px' });
  // the rest fill one at a time while the browser is idle, so a jump down the page never lands on an empty block
  const idle = window.requestIdleCallback || (f => setTimeout(f, 50)); let busy = false;
  const next = () => { const v = document.querySelector('[data-bd-v]:empty'); if (!v) { busy = false; return; } io.unobserve(v); fill(v); if (!v.childElementCount) v.removeAttribute('data-bd-v'); idle(next); };
  new MutationObserver(() => { document.querySelectorAll('[data-bd-v]:empty').forEach(v => io.observe(v)); if (!busy && document.querySelector('[data-bd-v]:empty')) { busy = true; idle(next); } }).observe(document.body, { childList: true, subtree: true });
}

/** one build as a card: name, community mark, «en disputa», availability, why/fits, the class steps with the chapter each opens on
    `rt` (or «ahora»), and its mounts (`mounts` false: the ficha, whose variant cards carry them). The Builds catalog and the character ficha draw the same card */
function buildCardHtml(rt, b, pid, key, mounts = true, hl = 3) {
  const P = h => `<p>${h}</p>`, com = `<span class="gu-com" role="img" title="${esc(t('Dato de la comunidad'))}" aria-label="${esc(t('Dato de la comunidad'))}"></span>`;
  const step = s => `<li>${L('clase', s.jid)} <span class="mut">· ${esc(tx(CLASSES[s.jid], 'tier'))}${s.req ? ' · ' + esc(dataTx(s.req)) : ''}</span>` +
    (s.start ? ` <span class="mut">· ${t('clase de inicio')}</span>` : '') +
    (s.idx >= 0 && rt ? ` <span class="mut">· ${t('desde el {c}', { c: chapMid(routeChapters(rt)[s.idx].key) })}</span>` : '') + (s.now ? ` <b class="bd-now">${t('ahora')}</b>` : '') + '</li>';
  return `<div class="bd-b"><h${hl}>${esc(tx(b, 'name'))} ${com}${b.debate ? `<span class="mm-tag bd-deb">${t('En disputa')}</span>` : ''}</h${hl}>` +
    (b.ok ? '' : P(`<b>${t('No disponible en esta ruta')}</b>: ${esc(b.issue)}`)) +
    (tx(b, 'why') ? P(linkItems(tx(b, 'why'))) : '') + (tx(b, 'fits') ? P(t('Elígela si: {f}', { f: linkItems(tx(b, 'fits')) })) : '') +
    (b.debate ? P(`<span class="mut">${esc(LANG === 'en' ? b.debate.en : b.debate.es)}</span>`) : '') +
    `<ol class="mm-ol bd-steps">${b.steps.map(step).join('')}</ol>` + (b.ok && mounts ? buildMountHtml(pid, b, rt, key, hl + 1) : '') + '</div>';
}
