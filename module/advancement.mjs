import { SYSTEM_ID } from "./data.mjs";

/** Skill Ranks top out at 15 on Floors 1–5 (C&C p. 42). */
const RANK_CAP = 15;

const esc = s => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "");

/**
 * Skill Advancement for every player-owned crawler (C&C p. 42–43).
 * Each marked Skill rolls 1d20; a result equal to or higher than its Rank adds 1 Rank. Marks are then cleared.
 *
 * - End of session (every 2 hours of play): only Skills at Rank 4 or lower roll, and every crawler gains 1 level.
 *   Marks on Rank 5+ Skills are kept for the end of the floor.
 * - End of floor: every marked Skill rolls, whatever its Rank. No level is added.
 *
 * @param {object} [o]
 * @param {boolean} [o.floorEnd=false]
 * @param {boolean} [o.addLevel] defaults to true at the end of a session, false at the end of a floor
 */
export async function advanceSkills({ floorEnd = false, addLevel = !floorEnd } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("Only the GM can run Skill Advancement.");
  const crawlers = game.actors.filter(a => a.type === "crawler" && a.hasPlayerOwner);
  if (!crawlers.length) return ui.notifications.warn("No player-owned crawlers found.");

  const sections = [];
  for (const actor of crawlers) {
    const updates = [];
    const lines = [];
    const marked = actor.items.filter(i => ["skill", "attack"].includes(i.type) && i.system.used);
    for (const item of marked) {
      const rank = item.system.rank;
      if (!floorEnd && rank >= 5) {
        lines.push(`<li>${esc(item.name)} (Rank ${rank}): waits for the end of the floor</li>`);
        continue;
      }
      const roll = await new Roll("1d20").evaluate();
      const up = rank < RANK_CAP && roll.total >= rank;
      const update = { _id: item.id, "system.used": false };
      if (up) update["system.rank"] = rank + 1;
      updates.push(update);
      lines.push(`<li>${esc(item.name)} (Rank ${rank}): rolled ${roll.total}, ${up ? `<b>now Rank ${rank + 1}</b>` : "no change"}</li>`);
    }
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    let levelNote = "";
    if (addLevel) {
      await actor.update({ "system.level": actor.system.level + 1 });
      levelNote = ` <span class="carl-level">Level ${actor.system.level}</span>`;
    }
    sections.push(`<h4>${esc(actor.name)}${levelNote}</h4>${lines.length ? `<ul>${lines.join("")}</ul>` : "<p class=\"hint\">No marked Skills.</p>"}`);
  }

  const title = floorEnd ? "End of floor: Skill Advancement" : "End of session: +1 level and Skill Advancement";
  return ChatMessage.create({
    content: `<div class="carl-card carl-advance"><h3>${title}</h3>${sections.join("")}</div>`,
    flags: { [SYSTEM_ID]: { type: "advancement" } }
  });
}
