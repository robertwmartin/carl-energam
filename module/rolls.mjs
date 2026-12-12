import { SYSTEM_ID, STATS, floorNumber } from "./data.mjs";
import { highlightReel, showLocal } from "./announce.mjs";
import { difficulty, degree, DEGREES, hbDamage, d20Formula, doubleDice, rankDie } from "./rules.mjs";

const { DialogV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "");

/* ---------------- Dialog ---------------- */

/**
 * Ask for roll options.
 * @param {object} o
 * @param {string} o.title
 * @param {boolean} [o.withDifficulty] show the Difficulty picker (checks only)
 * @param {string} [o.mode] preselected mode
 * @returns {Promise<{mode:string, bonus:number, diffType:string, diffValue:number}|null>}
 */
async function rollDialog({ title, withDifficulty = false, mode = "normal", note = "" }) {
  const F = floorNumber();
  const sel = v => (v === mode ? "selected" : "");
  const diff = withDifficulty ? `
    <div class="form-group"><label>Difficulty</label>
      <select name="diffType">
        <option value="none">Don't know / GM will say</option>
        <option value="unopposed">Unopposed (10 + 2×F = ${10 + 2 * F})</option>
        <option value="opposed">Opposed (10 + their mod + F)</option>
        <option value="stat">Stat Check (10 + F = ${10 + F})</option>
        <option value="custom">Custom number</option>
      </select></div>
    <div class="form-group"><label>Their mod / custom number</label>
      <input type="number" name="diffValue" value="0"></div>` : "";
  const content = `<form class="carl-dialog">
    ${note ? `<p class="hint">${esc(note)}</p>` : ""}
    <div class="form-group"><label>Roll</label>
      <select name="mode">
        <option value="normal" ${sel("normal")}>Normal</option>
        <option value="adv" ${sel("adv")}>Advantage</option>
        <option value="dis" ${sel("dis")}>Disadvantage</option>
      </select></div>
    <div class="form-group"><label>Other bonus or penalty</label>
      <input type="number" name="bonus" value="0"></div>
    ${diff}
  </form>`;
  return DialogV2.wait({
    window: { title },
    position: { width: 380 },
    content,
    buttons: [{
      action: "roll", label: "Roll", default: true,
      callback: (event, button, dialog) => {
        const f = dialog.element.querySelector("form");
        const get = n => f.elements[n]?.value;
        return {
          mode: get("mode") ?? "normal",
          bonus: Number(get("bonus")) || 0,
          diffType: get("diffType") ?? "none",
          diffValue: Number(get("diffValue")) || 0
        };
      }
    }],
    rejectClose: false
  });
}

/* ---------------- Helpers ---------------- */

/** The kept d20 result of a roll whose first term is the d20. */
function naturalD20(roll) {
  const die = roll.dice[0];
  return die?.results.find(r => r.active && !r.discarded)?.result ?? die?.total;
}

function modeLabel(mode) {
  return mode === "adv" ? " (Advantage)" : mode === "dis" ? " (Disadvantage)" : "";
}

function degreeHTML(key, target) {
  if (!key) return target === null ? `<div class="carl-degree none">No Difficulty set</div>` : "";
  const d = DEGREES[key];
  return `<div class="carl-degree ${d.success ? "good" : "bad"} ${key}">${d.label}${target !== null ? ` <span class="vs">vs ${target}</span>` : ""}</div>`;
}

function fmt(n) { return n >= 0 ? `+ ${n}` : `- ${Math.abs(n)}`; }


async function postMessage(actor, html, rolls, flags = {}) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="carl-card">${html}</div>`,
    rolls,
    sound: CONFIG.sounds.dice,
    flags: { [SYSTEM_ID]: flags }
  });
}

function targetUuids() {
  return [...game.user.targets].map(t => t.document.uuid);
}

/** Tick a Skill's Advancement box the first time it's used (C&C p. 42). Passive Skills don't get marks. */
async function markUsed(item) {
  if (!item?.isOwner || item.system.used || item.system.passive) return;
  await item.update({ "system.used": true });
}

/**
 * A natural 1 earns the Highlight Reel banner, shown once the 3D dice (if any) have landed.
 * Returns the message so callers can keep returning it.
 */
async function fumbleCheck(key, actor, label, message) {
  if (key !== "critFail") return message;
  const wait = game.dice3d?.waitFor3DAnimationByMessageID;
  if (wait && message) await game.dice3d.waitFor3DAnimationByMessageID(message.id).catch(() => null);
  highlightReel(actor, label);
  return message;
}

/* ---------------- Checks ---------------- */

/**
 * A Stat or Skill Check for a crawler.
 * @param {Actor} actor
 * @param {object} o
 * @param {string} o.label
 * @param {string} o.stat  stat key or "none"
 * @param {number} [o.rank]
 * @param {boolean} [o.untrained] forces Disadvantage and no Rank
 */
export async function rollCheck(actor, { label, stat, rank = 0, untrained = false, item = null }) {
  const opts = await rollDialog({
    title: `${actor.name}: ${label}`,
    withDifficulty: true,
    mode: untrained ? "dis" : "normal",
    note: untrained ? "Untrained: roll with Disadvantage and no Rank." : ""
  });
  if (!opts) return;
  const sys = actor.system;
  const mod = stat && stat !== "none" ? sys.stats[stat].mod : 0;
  const penalty = sys.checkPenalty ?? 0;
  const parts = [d20Formula(opts.mode)];
  if (mod) parts.push(fmt(mod));
  if (rank && !untrained) parts.push(fmt(rank));
  if (penalty) parts.push(fmt(penalty));
  if (opts.bonus) parts.push(fmt(opts.bonus));
  const roll = await new Roll(parts.join(" ")).evaluate();
  const target = difficulty(opts.diffType, floorNumber(), opts.diffValue);
  const key = degree(roll.total, target, naturalD20(roll));
  const statLbl = stat && stat !== "none" ? ` (${STATS[stat].slice(0, 3)})` : "";
  const html = `<h3>${esc(label)}${statLbl}${modeLabel(opts.mode)}</h3>
    ${await roll.render()}
    ${degreeHTML(key, target)}`;
  await markUsed(item);
  return fumbleCheck(key, actor, label, await postMessage(actor, html, [roll], { type: "check" }));
}

/* ---------------- Crawler attacks ---------------- */

export async function rollCrawlerAttack(actor, item) {
  const sys = actor.system;
  const a = item.system;
  const F = floorNumber();
  const targets = targetUuids();
  let target = null;
  let targetName = "";
  if (targets.length === 1) {
    const t = await fromUuid(targets[0]);
    if (t?.actor?.type === "mob") { target = t.actor.system.evade; targetName = t.name; }
  }
  if (a.manaCost) {
    if (sys.mana.value < a.manaCost) return ui.notifications.warn(`${actor.name} needs ${a.manaCost} Mana for ${item.name}.`);
  }
  const opts = await rollDialog({
    title: `${actor.name}: ${item.name}`,
    note: target !== null ? `Target: ${targetName}, Evade ${target}` : "No Mob targeted: the GM will say if it hits."
  });
  if (!opts) return;
  if (a.manaCost) await actor.update({ "system.mana.value": sys.mana.value - a.manaCost });

  const hitMod = sys.stats[a.hitStat]?.mod ?? 0;
  const penalty = sys.checkPenalty ?? 0;
  const parts = [d20Formula(opts.mode), fmt(a.rank), fmt(hitMod)];
  if (penalty) parts.push(fmt(penalty));
  if (opts.bonus) parts.push(fmt(opts.bonus));
  const roll = await new Roll(parts.join(" ")).evaluate();
  const key = degree(roll.total, target, naturalD20(roll));
  await markUsed(item);

  const rolls = [roll];
  let dmgHTML = "";
  let flags = { type: "attack", targets, damageType: a.damageType };
  const hit = key ? DEGREES[key].success : null;
  if (hit) {
    const dmg = await rollCrawlerDamage(actor, item, key);
    rolls.push(dmg);
    flags.damage = dmg.total;
    dmgHTML = damageBlock(dmg, a.damageType, key, F, targets);
  } else if (key === "nearMiss" || key === null) {
    dmgHTML = `<button type="button" class="carl-btn" data-carl="damage" data-item="${item.uuid}">Roll damage${key === "nearMiss" ? " (if Intervened)" : ""}</button>`;
  }
  const html = `<h3>${esc(item.name)}${modeLabel(opts.mode)}${targetName ? ` → ${esc(targetName)}` : ""}</h3>
    ${await roll.render()}
    ${degreeHTML(key, target)}
    ${a.effect ? `<p class="carl-effect">${esc(a.effect)}</p>` : ""}
    ${dmgHTML}`;
  return fumbleCheck(key, actor, `${item.name}${targetName ? ` vs. ${targetName}` : ""}`, await postMessage(actor, html, rolls, flags));
}

async function rollCrawlerDamage(actor, item, key) {
  const a = item.system;
  const F = floorNumber();
  const dMod = a.damageStat === "none" ? 0 : (actor.system.stats[a.damageStat]?.mod ?? 0);
  let formula = key === "crit" ? doubleDice(a.damage) : a.damage;
  if (dMod) formula += ` ${fmt(dMod)}`;
  const rd = a.rankDie ? rankDie(a.rank) : null;
  if (rd) formula += ` + ${rd}`;
  if (key === "amazing") formula += ` + ${F}`;
  return new Roll(formula).evaluate();
}

function damageBlock(roll, type, key, F, targets) {
  const note = key === "crit" ? "Critical Hit: damage dice doubled." : key === "amazing" ? `Amazing Success: +${F} damage.` : "";
  return `<div class="carl-damage">
      <div class="carl-damage-total">${roll.total} <span>${esc(type)}</span></div>
      ${note ? `<p class="hint">${note}</p>` : ""}
      <button type="button" class="carl-btn" data-carl="apply" data-amount="${roll.total}" data-targets="${targets.join(",")}">Apply ${roll.total} damage${targets.length ? " to target" : " to selected"}</button>
    </div>`;
}

/** "Roll damage" button on a Near Miss or untargeted attack. */
async function damageFromButton(message, itemUuid) {
  const item = await fromUuid(itemUuid);
  if (!item?.actor) return;
  const roll = await rollCrawlerDamage(item.actor, item, "success");
  const targets = message.getFlag(SYSTEM_ID, "targets") ?? [];
  const html = `<h3>${esc(item.name)}: damage</h3>${await roll.render()}${damageBlock(roll, item.system.damageType, "success", floorNumber(), targets)}`;
  return postMessage(item.actor, html, [roll], { type: "damage", targets });
}

/* ---------------- Mob attacks ---------------- */

export async function rollMobAttack(actor, item) {
  const a = item.system;
  const F = floorNumber();
  const toHit = a.toHit + F;
  const dmg = await new Roll(a.damage || "0").evaluate();
  const targets = targetUuids();
  const rows = [];
  for (const uuid of targets) {
    const t = await fromUuid(uuid);
    rows.push(`<button type="button" class="carl-btn" data-carl="evade" data-target="${uuid}">Evade: ${esc(t?.name ?? "target")}</button>`);
  }
  if (!rows.length) rows.push(`<button type="button" class="carl-btn" data-carl="evade">Evade</button>`);
  const html = `<h3>${esc(actor.name)}: ${esc(item.name)}</h3>
    <div class="carl-mob-attack">
      <div><b>Evade ${toHit}</b> or take <b>${dmg.total}</b> ${esc(a.damageType)} <span class="hint">(${esc(a.damage)}, ${esc(a.range)})</span></div>
      ${a.effect ? `<p class="carl-effect">${esc(a.effect)}</p>` : ""}
      ${rows.join("")}
      <button type="button" class="carl-btn subtle" data-carl="apply" data-amount="${dmg.total}" data-targets="${targets.join(",")}">No Evade: apply ${dmg.total}</button>
    </div>`;
  return postMessage(actor, html, [dmg], { type: "mobAttack", toHit, damage: dmg.total, damageType: a.damageType, targets });
}

/** A crawler rolls Evade against a Mob attack card. */
async function evadeFromButton(message, targetUuid) {
  let actor = null;
  let tokenUuid = targetUuid;
  if (targetUuid) actor = (await fromUuid(targetUuid))?.actor;
  else {
    const tok = canvas.tokens.controlled.find(t => t.actor?.type === "crawler");
    actor = tok?.actor ?? game.user.character;
    tokenUuid = tok?.document.uuid ?? actor?.uuid;
  }
  if (!actor) return ui.notifications.warn("Select your crawler's token first.");
  if (!actor.isOwner) return ui.notifications.warn(`You don't control ${actor.name}.`);
  const f = message.flags[SYSTEM_ID];
  const opts = await rollDialog({ title: `${actor.name}: Evade (vs ${f.toHit})` });
  if (!opts) return;
  const F = floorNumber();
  const parts = [d20Formula(opts.mode), fmt(actor.system.stats.dex.mod)];
  if (actor.system.checkPenalty) parts.push(fmt(actor.system.checkPenalty));
  if (opts.bonus) parts.push(fmt(opts.bonus));
  const roll = await new Roll(parts.join(" ")).evaluate();
  const key = degree(roll.total, f.toHit, naturalD20(roll));
  let taken = 0;
  let note = "";
  switch (key) {
    case "crit": note = "Gain Advantage on your next attack against that foe."; break;
    case "amazing": note = "Gain Advantage on your next attack against that foe."; break;
    case "success": break;
    case "nearMiss": case "fail": taken = f.damage; break;
    case "major": taken = f.damage + F; note = `Extra ${F} damage. Gain a Minor Injury after combat.`; break;
    case "critFail": taken = f.damage * 2; note = "Double damage. Gain a Major Injury after combat."; break;
  }
  const apply = taken > 0
    ? `<button type="button" class="carl-btn" data-carl="apply" data-amount="${taken}" data-targets="${tokenUuid}">Apply ${taken} damage to ${esc(actor.name)}</button>`
    : "";
  const html = `<h3>Evade${modeLabel(opts.mode)}</h3>
    ${await roll.render()}
    ${degreeHTML(key, f.toHit)}
    ${note ? `<p class="hint">${note}</p>` : ""}
    ${apply}`;
  return fumbleCheck(key, actor, "Evade", await postMessage(actor, html, [roll], { type: "evade" }));
}

/* ---------------- Damage to the Health Bar ---------------- */

/** Apply damage to one actor or token by uuid. Routes through the GM if this user can't edit it. */
export async function applyDamage(uuid, amount) {
  const doc = await fromUuid(uuid);
  const actor = doc?.actor ?? doc;
  if (!actor?.system?.hb) return;
  if (!actor.isOwner) {
    if (!game.users.activeGM) return ui.notifications.warn("No GM is connected to apply that damage.");
    game.socket.emit(`system.${SYSTEM_ID}`, { action: "applyDamage", uuid, amount });
    return;
  }
  const name = esc(doc.name ?? actor.name);
  // A Dying crawler doesn't lose slots: each hit takes a round off the countdown instead (RfS p. 43).
  if (actor.type === "crawler" && actor.system.hb.value <= 0) return tickDying(actor, `${name} is hit while Dying`);

  const hb = actor.system.hb;
  const dr = actor.system.drTotal ?? actor.system.dr;
  const r = hbDamage(amount, dr, hb.slot, hb.value);
  await actor.update({ "system.hb.value": r.remaining });
  const pct = Math.round((r.remaining / hb.max) * 100);
  let status = `${r.slotsLost} slot${r.slotsLost === 1 ? "" : "s"} lost, Health Bar ${pct}%`;
  if (r.remaining === 0) {
    status = actor.type === "mob" ? "Killed." : `${status}. DYING: ${actor.system.dyingRounds} rounds to heal them.`;
  }
  const drNote = dr ? ` (${amount} − ${dr} DR = ${r.afterDR})` : "";
  // Players see a Mob's percentage, never its slot numbers.
  ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="carl-card carl-hb-change"><b>${name}</b> takes ${r.afterDR} damage${actor.type === "crawler" ? drNote : ""}: ${status}</div>`
  });
}

/**
 * Take one round off a Dying crawler's countdown: at the end of each combat round, and whenever they're hit.
 * At zero they die.
 */
export async function tickDying(actor, why) {
  const sys = actor.system;
  if (actor.type !== "crawler" || sys.hb.value > 0 || sys.dyingRounds <= 0) return;
  const left = sys.dyingRounds - 1;
  await actor.update({ "system.dyingRounds": left });
  const text = left > 0
    ? `${why}: <b>${left}</b> round${left === 1 ? "" : "s"} left to heal them.`
    : `${why}. <b>${esc(actor.name)} is dead.</b>`;
  if (left === 0) await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="carl-card carl-dying">${text}</div>`
  });
}

/** Socket handler: only the active GM acts. */
export function onSocket(data) {
  // Banners show on every client that receives them.
  if (data?.action === "announce") return showLocal(data.data);
  // Everything else is done once, by the active GM.
  if (game.user !== game.users.activeGM) return;
  if (data?.action === "applyDamage") applyDamage(data.uuid, data.amount);
}

/* ---------------- Chat buttons ---------------- */

export function onRenderChatMessage(message, html) {
  html.querySelectorAll("[data-carl]").forEach(btn => {
    btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const d = btn.dataset;
      if (d.carl === "evade") return evadeFromButton(message, d.target);
      if (d.carl === "damage") return damageFromButton(message, d.item);
      if (d.carl === "apply") {
        let uuids = (d.targets || "").split(",").filter(Boolean);
        if (!uuids.length) uuids = canvas.tokens.controlled.map(t => t.document.uuid);
        if (!uuids.length) return ui.notifications.warn("Select or target a token to apply damage to.");
        for (const u of uuids) await applyDamage(u, Number(d.amount));
      }
    });
  });
}
