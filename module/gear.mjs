import { SYSTEM_ID, LOOT_TIERS } from "./data.mjs";

const esc = s => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "");

/** Use up one of a stack: a stack that reaches zero is removed. */
async function spendOne(item) {
  const q = item.system.quantity - 1;
  if (q <= 0) return item.delete();
  return item.update({ "system.quantity": q });
}

function say(actor, html) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="carl-card">${html}</div>` });
}

/**
 * Use a gear item: drink a potion, read a scroll, open a loot box.
 * Healing and Mana are applied automatically; anything else is announced so the GM can rule on it.
 */
export async function useGear(actor, item) {
  const g = item.system;
  if (g.quantity <= 0) return ui.notifications.warn(`${actor.name} has no ${item.name} left.`);
  if (g.kind === "lootbox") return openLootBox(actor, item);

  const sys = actor.system;
  const updates = {};
  const effects = [];
  if (g.heal > 0) {
    const value = Math.min(sys.hb.max, sys.hb.value + g.heal);
    updates["system.hb.value"] = value;
    effects.push(`heals ${value - sys.hb.value} Health Bar slot${value - sys.hb.value === 1 ? "" : "s"} (now ${Math.round(value / sys.hb.max * 100)}%)`);
  }
  if (g.manaFull || g.mana > 0) {
    const max = sys.mana.max ?? sys.mana.value;
    const value = g.manaFull ? max : Math.min(max, sys.mana.value + g.mana);
    updates["system.mana.value"] = value;
    effects.push(`restores Mana to ${value}`);
  }
  if (Object.keys(updates).length) await actor.update(updates);
  await spendOne(item);
  const extra = g.effect ? ` <span class="carl-effect">${esc(g.effect)}</span>` : "";
  return say(actor, `<b>${esc(actor.name)}</b> uses <b>${esc(item.name)}</b>${effects.length ? `: ${effects.join(", ")}.` : "."}${extra}`);
}

/**
 * Open a loot box: draw from the world Roll Table set up for its tier, and add any Gold.
 * The tables live in your world (made by your private tables macro), not in this system.
 * A table is matched by the flag carl-energam.lootTier, or failing that by its name ("Bronze Box").
 */
async function openLootBox(actor, item) {
  const g = item.system;
  const tierName = LOOT_TIERS[g.tier] ?? g.tier;
  const table = game.tables.find(t => t.getFlag(SYSTEM_ID, "lootTier") === g.tier)
    ?? game.tables.find(t => t.name.toLowerCase() === `${tierName} box`.toLowerCase());
  await say(actor, `<b>${esc(actor.name)}</b> opens a <b>${esc(tierName)} ${esc(g.boxType)} Box</b>!`);
  if (!table) {
    ui.notifications.info(`No Roll Table for ${tierName} boxes in this world: the GM picks the contents.`);
  } else {
    await table.drawMany(g.draws, { displayChat: true });
    const goldFormula = table.getFlag(SYSTEM_ID, "gold");
    if (goldFormula) {
      const roll = await new Roll(goldFormula).evaluate();
      await actor.update({ "system.gold": actor.system.gold + roll.total });
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `<div class="carl-card"><b>${roll.total} Gold</b> added to ${esc(actor.name)}'s Inventory.</div>`,
        rolls: [roll]
      });
    }
  }
  return spendOne(item);
}
