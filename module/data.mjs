import { statMod } from "./rules.mjs";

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
      notes: new StringField({ initial: "" })
    };
  }

  prepareDerivedData() {
    for (const s of Object.values(this.stats)) s.mod = statMod(s.value);
    this.hb.slot = Math.max(1, this.stats.con.mod);
    this.hb.value = Math.min(this.hb.value, this.hb.max);
    this.hb.pct = Math.round((this.hb.value / this.hb.max) * 100);
    this.mana.max = this.stats.int.value;
    this.evade = this.stats.dex.mod;
    this.dying = this.hb.value <= 0;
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
