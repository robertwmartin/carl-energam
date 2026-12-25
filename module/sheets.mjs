import { SYSTEM_ID, STATS, SIZES, DAMAGE_TYPES, GEAR_KINDS, LOOT_TIERS, floorNumber } from "./data.mjs";
import { rollCheck, rollCrawlerAttack, rollMobAttack } from "./rolls.mjs";
import { useGear } from "./gear.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2, ItemSheetV2 } = foundry.applications.sheets;
const T = `systems/${SYSTEM_ID}/templates`;

/* ---------------- Shared actor sheet ---------------- */

class CarlActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["carl", "sheet", "actor"],
    position: { width: 640, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      rollStat: CarlActorSheet.#rollStat,
      rollSkill: CarlActorSheet.#rollSkill,
      rollAttack: CarlActorSheet.#rollAttack,
      itemCreate: CarlActorSheet.#itemCreate,
      itemEdit: CarlActorSheet.#itemEdit,
      itemDelete: CarlActorSheet.#itemDelete,
      hbAdjust: CarlActorSheet.#hbAdjust,
      castHeal: CarlActorSheet.#castHeal,
      untrained: CarlActorSheet.#untrained,
      toggleUsed: CarlActorSheet.#toggleUsed,
      toggleEquip: CarlActorSheet.#toggleEquip,
      useGear: CarlActorSheet.#useGear
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const sys = actor.system;
    const sorted = type => actor.items.filter(i => i.type === type).sort((a, b) => a.name.localeCompare(b.name));
    return Object.assign(context, {
      actor,
      system: sys,
      editable: this.isEditable,
      F: floorNumber(),
      stats: Object.entries(STATS).map(([key, label]) => ({ key, label, abbr: label.slice(0, 3), ...sys.stats[key] })),
      sizes: SIZES,
      sizeSelected: String(sys.size),
      skills: sorted("skill").map(i => ({ id: i.id, name: i.name, rank: i.system.rank, passive: i.system.passive, used: i.system.used,
        stat: i.system.stat, abbr: i.system.stat === "none" ? "—" : STATS[i.system.stat].slice(0, 3),
        total: (i.system.stat === "none" ? 0 : sys.stats[i.system.stat].mod) + i.system.rank })),
      attacks: sorted("attack").map(i => ({ id: i.id, name: i.name, ...i.system,
        toHitTotal: i.system.toHit + floorNumber(),
        hitBonus: (sys.stats[i.system.hitStat]?.mod ?? 0) + i.system.rank })),
      hbSlots: Array.from({ length: sys.hb.max }, (_, n) => ({ filled: n < sys.hb.value, value: sys.hb.slot })),
      gear: sorted("gear").map(i => ({ id: i.id, name: i.name, img: i.img, ...i.system,
        kindLabel: i.system.kind === "lootbox" ? `${LOOT_TIERS[i.system.tier]} ${i.system.boxType} Box` : GEAR_KINDS[i.system.kind],
        usable: i.system.usable, useLabel: i.system.kind === "lootbox" ? "Open" : "Use",
        wearable: ["weapon", "armor", "clothing", "accessory"].includes(i.system.kind) }))
    });
  }

  /* ---- Drag and drop: Skills and Attacks from the sidebar or a compendium ---- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    // Foundry may also route drops to _onDrop itself; the handled flag below stops double adds.
    if (!this._carlDropBound) {
      this.element.addEventListener("dragover", ev => ev.preventDefault());
      this.element.addEventListener("drop", ev => this._onDrop(ev));
      this._carlDropBound = true;
    }
  }

  async _onDrop(event) {
    if (!this.isEditable || event._carlHandled) return;
    event._carlHandled = true;
    const TE = foundry.applications.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE.getDragEventData(event);
    if (data?.type !== "Item") return super._onDrop?.(event);
    event.preventDefault();
    const item = await Item.implementation.fromDropData(data);
    if (!item || item.parent?.uuid === this.actor.uuid) return;
    if (!["skill", "attack", "gear"].includes(item.type)) return;
    if (item.type === "gear" && this.actor.type === "mob") return;
    const same = this.actor.items.find(i => i.type === item.type && i.name === item.name);
    // Gear stacks; a Skill or Attack the crawler already has is left alone.
    if (same && item.type === "gear") return same.update({ "system.quantity": same.system.quantity + (item.system.quantity || 1) });
    if (same) return ui.notifications.info(`${this.actor.name} already has ${item.name}.`);
    const src = item.toObject();
    delete src._id;
    return this.actor.createEmbeddedDocuments("Item", [src]);
  }

  static #rollStat(event, target) {
    const stat = target.dataset.stat;
    return rollCheck(this.actor, { label: `${STATS[stat]} Check`, stat });
  }

  static #untrained(event, target) {
    const stat = target.dataset.stat ?? "str";
    return rollCheck(this.actor, { label: `Untrained ${STATS[stat]} Skill`, stat, untrained: true });
  }

  static #rollSkill(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (item.system.passive) return ui.notifications.info(`${item.name} is Passive: it doesn't need a roll.`);
    return rollCheck(this.actor, { label: item.name, stat: item.system.stat, rank: item.system.rank, item });
  }

  static #rollAttack(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    return this.actor.type === "mob" ? rollMobAttack(this.actor, item) : rollCrawlerAttack(this.actor, item);
  }

  static async #itemCreate(event, target) {
    const type = target.dataset.type;
    const data = { name: { skill: "New Skill", attack: "New Attack", gear: "New Item" }[type], type };
    if (type === "attack" && this.actor.type === "mob") Object.assign(data, { system: { damage: "1d4+1", toHit: 12, damageType: "Piercing" } });
    const [item] = await this.actor.createEmbeddedDocuments("Item", [data]);
    item?.sheet.render(true);
  }

  static #itemEdit(event, target) {
    this.actor.items.get(target.closest("[data-item-id]").dataset.itemId)?.sheet.render(true);
  }

  static async #itemDelete(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: `Delete ${item.name}?` }, content: `<p>Delete <b>${item.name}</b>?</p>` });
    if (ok) item.delete();
  }

  static #hbAdjust(event, target) {
    const hb = this.actor.system.hb;
    const value = Math.clamp(hb.value + Number(target.dataset.delta), 0, hb.max);
    return this.actor.update({ "system.hb.value": value });
  }

  /** Tick or clear a Skill's Advancement mark by hand. */
  static #toggleUsed(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    return item?.update({ "system.used": !item.system.used });
  }

  /** Equip or unequip a piece of gear: equipped gear adds its DR. */
  static #toggleEquip(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    return item?.update({ "system.equipped": !item.system.equipped });
  }

  static #useGear(event, target) {
    const item = this.actor.items.get(target.closest("[data-item-id]").dataset.itemId);
    if (item) return useGear(this.actor, item);
  }

  /** Every crawler's Heal Spell: 2 Mana, heals 2 Health Bar slots, self only. */
  static async #castHeal() {
    const sys = this.actor.system;
    if (sys.mana.value < 2) return ui.notifications.warn("Heal needs 2 Mana.");
    const value = Math.min(sys.hb.max, sys.hb.value + 2);
    await this.actor.update({ "system.mana.value": sys.mana.value - 2, "system.hb.value": value });
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="carl-card"><b>${this.actor.name}</b> casts Heal: +2 Health Bar slots (now ${Math.round(value / sys.hb.max * 100)}%).</div>` });
  }
}

export class CrawlerSheet extends CarlActorSheet {
  // A fixed height, so a long sheet scrolls. scrollable [""] keeps the scroll position when the sheet re-renders.
  static DEFAULT_OPTIONS = { classes: ["crawler"], position: { height: 760 } };
  static PARTS = { body: { template: `${T}/crawler.hbs`, scrollable: [""] } };
}

export class MobSheet extends CarlActorSheet {
  static DEFAULT_OPTIONS = { classes: ["mob"], position: { width: 560 } };
  static PARTS = { body: { template: `${T}/mob.hbs`, scrollable: [""] } };
}

/* ---------------- Items ---------------- */

class CarlItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["carl", "sheet", "item"],
    position: { width: 420, height: "auto" },
    form: { submitOnChange: true, closeOnSubmit: false }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, {
      item: this.item,
      system: this.item.system,
      editable: this.isEditable,
      isMob: this.item.parent?.type === "mob",
      stats: { ...STATS, none: "None" },
      hitStats: { str: "Str", dex: "Dex", int: "Int" },
      damageStats: { str: "Str", dex: "Dex", int: "Int", con: "Con", none: "None" },
      damageTypes: Object.fromEntries(DAMAGE_TYPES.map(t => [t, t])),
      gearKinds: GEAR_KINDS,
      lootTiers: LOOT_TIERS,
      isLootbox: this.item.system.kind === "lootbox"
    });
  }
}

export class SkillSheet extends CarlItemSheet {
  static PARTS = { body: { template: `${T}/skill.hbs` } };
}

export class AttackSheet extends CarlItemSheet {
  static PARTS = { body: { template: `${T}/attack.hbs` } };
}

export class GearSheet extends CarlItemSheet {
  static PARTS = { body: { template: `${T}/gear.hbs` } };
}
