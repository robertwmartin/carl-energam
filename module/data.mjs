import { statMod, hbBand } from "./rules.mjs";
export { hbBand };

const { SchemaField, NumberField, StringField, BooleanField } = foundry.data.fields;

export const SYSTEM_ID = "carl-energam";

export const STATS = {
  str: "Strength",
  int: "Intelligence",
  con: "Constitution",
  dex: "Dexterity",
  cha: "Charisma"
};

export const SIZES = {
  1: "Tiny (1)", 2: "Small (2)", 3: "Petite (3)", 4: "Medium (4)",
  5: "Large (5)", 6: "Huge (6)", 7: "Colossal (7)", 8: "Gargantuan (8)"
};

export const GEAR_KINDS = {
  consumable: "Consumable", weapon: "Weapon", armor: "Armor", clothing: "Clothing",
  accessory: "Accessory", lootbox: "Loot box", misc: "Misc. Junk"
};

export const LOOT_TIERS = {
  bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", legendary: "Legendary", celestial: "Celestial"
};

export const DAMAGE_TYPES = [
  "Acid", "Bludgeoning", "Electric", "Fire", "Force", "Holy", "Ice",
  "Necrotic", "Piercing", "Poison", "Psychic", "Slashing", "Sonic"
];

const int = (initial = 0, opts = {}) => new NumberField({ required: true, integer: true, initial, ...opts });

/** Current Floor Number, from the world setting. */
export function floorNumber() {
  return game.settings.get(SYSTEM_ID, "floor") ?? 1;
}

/* -------------------------------------------- */

export class CrawlerData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const stat = () => new SchemaField({
      value: int(3, { min: 0 }), // Enhanced
      base: int(3, { min: 0 })   // Unenhanced
    });
    return {
      level: int(1, { min: 0 }),
      stats: new SchemaField(Object.fromEntries(Object.keys(STATS).map(k => [k, stat()]))),
      hb: new SchemaField({ value: int(10, { min: 0 }), max: int(10, { min: 1 }) }),
      mana: new SchemaField({ value: int(3, { min: 0 }) }),
      dr: int(0, { min: 0 }),
      aiFavor: int(1, { min: 0 }),
      size: int(4, { min: 1, max: 8 }),
      move: int(20, { min: 0 }),
      step: int(10, { min: 0 }),
      checkPenalty: int(0),
      gold: int(0, { min: 0 }),
      dyingRounds: int(0, { min: 0 }), // countdown while Dying (starts at the Con mod)
      notes: new StringField({ initial: "" })
    };
  }

  prepareDerivedData() {
    for (const s of Object.values(this.stats)) s.mod = statMod(s.value);
    this.hb.slot = Math.max(1, this.stats.con.mod);
    this.hb.value = Math.min(this.hb.value, this.hb.max);
    this.hb.pct = Math.round((this.hb.value / this.hb.max) * 100);
    this.hb.band = hbBand(this.hb.pct);
    this.mana.max = this.stats.int.value;
    this.evade = this.stats.dex.mod;
    this.dying = this.hb.value <= 0;
    // Damage Resistance from equipped gear stacks on the base value typed on the sheet.
    const gear = this.parent?.items?.filter(i => i.type === "gear" && i.system.equipped) ?? [];
    this.gearDR = gear.reduce((t, i) => t + (i.system.dr || 0), 0);
    this.drTotal = this.dr + this.gearDR;
  }
}

export class MobData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const stat = () => new SchemaField({ value: int(1, { min: 0 }) });
    return {
      level: int(1, { min: 0 }),
      creatureType: new StringField({ initial: "Mob" }),
      size: int(4, { min: 1, max: 8 }),
      stats: new SchemaField(Object.fromEntries(Object.keys(STATS).map(k => [k, stat()]))),
      hb: new SchemaField({ value: int(1, { min: 0 }), max: int(1, { min: 1 }) }),
      surprise: int(11),   // shown as 11+F
      evadeBase: int(11),  // shown as 11+F
      move: int(20, { min: 0 }),
      dr: int(0, { min: 0 }),
      notes: new StringField({ initial: "" })
    };
  }

  prepareDerivedData() {
    for (const s of Object.values(this.stats)) s.mod = statMod(s.value);
    this.hb.slot = Math.max(1, this.stats.con.mod);
    this.hb.value = Math.min(this.hb.value, this.hb.max);
    this.hb.pct = Math.round((this.hb.value / this.hb.max) * 100);
    this.hb.band = hbBand(this.hb.pct);
    this.drTotal = this.dr;
  }

  /** Evade and Surprise including the Floor Number. Computed on read so a Floor change applies at once. */
  get evade() { return this.evadeBase + floorNumber(); }
  get surpriseTotal() { return this.surprise + floorNumber(); }
}

/* -------------------------------------------- */

export class SkillData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      stat: new StringField({ initial: "str", choices: { ...STATS, none: "None" } }),
      rank: int(1, { min: 0, max: 20 }),
      passive: new BooleanField({ initial: false }),
      used: new BooleanField({ initial: false }), // marked for Skill Advancement
      notes: new StringField({ initial: "" })
    };
  }
}

export class AttackData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      // Crawler side
      hitStat: new StringField({ initial: "str", choices: { str: "Str", dex: "Dex", int: "Int" } }),
      damageStat: new StringField({ initial: "str", choices: { str: "Str", dex: "Dex", int: "Int", con: "Con", none: "None" } }),
      rankDie: new BooleanField({ initial: false }), // add the Rank damage die (from upgrades)
      used: new BooleanField({ initial: false }), // marked for Skill Advancement
      rank: int(1, { min: 0, max: 20 }),
      manaCost: int(0, { min: 0 }),
      // Mob side: the stat block's "to hit" before +F
      toHit: int(12),
      // Both: crawlers enter base dice ("1d4"); Mobs enter the full stat block value ("1d4+2")
      damage: new StringField({ initial: "1d4" }),
      damageType: new StringField({ initial: "Bludgeoning" }),
      range: new StringField({ initial: "5ft" }),
      effect: new StringField({ initial: "" })
    };
  }
}

export class GearData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      kind: new StringField({ initial: "misc", choices: GEAR_KINDS }),
      quantity: int(1, { min: 0 }),
      slot: new StringField({ initial: "" }),        // gear slot, e.g. Head, Hands/Holding, Accessory
      equipped: new BooleanField({ initial: false }),
      dr: int(0, { min: 0 }),                          // Damage Resistance while equipped
      heal: int(0, { min: 0 }),                        // Health Bar slots restored when used
      mana: int(0, { min: 0 }),                        // Mana restored when used
      manaFull: new BooleanField({ initial: false }),  // restores all Mana
      tier: new StringField({ initial: "bronze", choices: LOOT_TIERS }),
      boxType: new StringField({ initial: "Adventurer" }),
      draws: int(2, { min: 1, max: 10 }),              // table results drawn when a box is opened
      effect: new StringField({ initial: "" })
    };
  }

  get usable() {
    return this.kind === "lootbox" || this.heal > 0 || this.mana > 0 || this.manaFull || this.kind === "consumable";
  }
}
