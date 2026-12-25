import { SYSTEM_ID, CrawlerData, MobData, SkillData, AttackData, GearData } from "./module/data.mjs";
import { CrawlerSheet, MobSheet, SkillSheet, AttackSheet, GearSheet } from "./module/sheets.mjs";
import { onRenderChatMessage, onSocket, rollCheck, applyDamage, tickDying } from "./module/rolls.mjs";
import { advanceSkills } from "./module/advancement.mjs";
import { useGear } from "./module/gear.mjs";
import { CarlToken } from "./module/token.mjs";
import { registerAnnounceSettings, achievement, achievementDialog, bossBattle, highlightReel } from "./module/announce.mjs";

/** Token defaults so new actors show their Health Bar straight away. */
class CarlActor extends Actor {
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const crawler = this.type === "crawler";
    this.updateSource({
      "prototypeToken.bar1.attribute": "hb",
      "prototypeToken.bar2.attribute": crawler ? "mana" : null,
      "prototypeToken.displayBars": crawler ? CONST.TOKEN_DISPLAY_MODES.OWNER : CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER,
      "prototypeToken.actorLink": crawler,
      "prototypeToken.disposition": crawler ? CONST.TOKEN_DISPOSITIONS.FRIENDLY : CONST.TOKEN_DISPOSITIONS.HOSTILE
    });
  }

  /** Reaching 0% starts the Dying countdown at the Con mod (RfS p. 43); any healing ends it. */
  async _preUpdate(changed, options, user) {
    if ((await super._preUpdate(changed, options, user)) === false) return false;
    if (this.type !== "crawler") return;
    const next = foundry.utils.getProperty(changed, "system.hb.value");
    if (next === undefined) return;
    const now = this.system.hb.value;
    if (next <= 0 && now > 0) foundry.utils.setProperty(changed, "system.dyingRounds", Math.max(1, this.system.stats.con.mod));
    if (next > 0 && now <= 0) foundry.utils.setProperty(changed, "system.dyingRounds", 0);
  }

  /** Status icons follow the Health Bar, whichever way it changed: damage, the sheet buttons, or a potion. */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if (userId !== game.user.id) return;
    const next = foundry.utils.getProperty(changed, "system.hb.value");
    if (next === undefined) return;
    if (this.type === "mob") {
      this.toggleStatusEffect("dead", { active: next <= 0, overlay: true });
    } else {
      this.toggleStatusEffect("unconscious", { active: next <= 0 });
    }
  }

  getRollData() {
    const data = { ...super.getRollData(), F: game.settings.get(SYSTEM_ID, "floor") };
    for (const [k, s] of Object.entries(this.system.stats ?? {})) data[k] = s.mod;
    return data;
  }
}

Hooks.once("init", () => {
  CONFIG.Actor.documentClass = CarlActor;
  CONFIG.Actor.dataModels = { crawler: CrawlerData, mob: MobData };
  CONFIG.Item.dataModels = { skill: SkillData, attack: AttackData, gear: GearData };
  CONFIG.Token.objectClass = CarlToken;
  CONFIG.Actor.trackableAttributes = {
    crawler: { bar: ["hb", "mana"], value: ["aiFavor"] },
    mob: { bar: ["hb"], value: [] }
  };
  // Carl has no initiative: Mobs declare, crawlers react, Mobs resolve, crawlers act.
  // The combat tracker is only useful for counting rounds.
  CONFIG.Combat.initiative = { formula: "0", decimals: 0 };

  game.settings.register(SYSTEM_ID, "floor", {
    name: "Floor Number",
    hint: "The current dungeon floor. Used for every +F and every Difficulty.",
    scope: "world",
    config: true,
    type: Number,
    default: 1,
    onChange: () => foundry.applications.instances.forEach(app => {
      if (app.document?.documentName === "Actor") app.render();
    })
  });

  registerAnnounceSettings();

  const DSC = foundry.applications.apps.DocumentSheetConfig;
  DSC.registerSheet(Actor, SYSTEM_ID, CrawlerSheet, { types: ["crawler"], makeDefault: true, label: "Crawler" });
  DSC.registerSheet(Actor, SYSTEM_ID, MobSheet, { types: ["mob"], makeDefault: true, label: "Mob" });
  DSC.registerSheet(Item, SYSTEM_ID, SkillSheet, { types: ["skill"], makeDefault: true, label: "Skill" });
  DSC.registerSheet(Item, SYSTEM_ID, AttackSheet, { types: ["attack"], makeDefault: true, label: "Attack" });
  DSC.registerSheet(Item, SYSTEM_ID, GearSheet, { types: ["gear"], makeDefault: true, label: "Gear" });

  // For macros:
  //   game.carl.endOfSession()  +1 level to every crawler and Skill Advancement for marked Rank 1–4 Skills
  //   game.carl.endOfFloor()    Skill Advancement for every marked Skill
  //   game.carl.achievementDialog()  New Achievement! banner, chat card and optional loot boxes
  //   game.carl.bossBattle()         Boss Battle! banner for the selected token (or game.carl.bossBattle("Name")), pauses the game
  //   game.carl.rollCheck(actor, {label, stat, rank}), game.carl.applyDamage(uuid, amount), game.carl.useGear(actor, item)
  game.carl = {
    rollCheck, applyDamage, useGear, tickDying,
    achievement, achievementDialog, bossBattle, highlightReel,
    endOfSession: () => advanceSkills({ floorEnd: false }),
    endOfFloor: () => advanceSkills({ floorEnd: true })
  };
});

Hooks.once("ready", () => {
  game.socket.on(`system.${SYSTEM_ID}`, onSocket);
});

Hooks.on("renderChatMessageHTML", onRenderChatMessage);

/** A Player typing in chat speaks as their assigned crawler, even with no token selected. */
Hooks.on("preCreateChatMessage", message => {
  const character = game.user.character;
  if (game.user.isGM || !character || message.speaker.actor || message.speaker.token) return;
  message.updateSource({ speaker: { actor: character.id, alias: character.name } });
});

/**
 * At the end of each combat round, every Dying crawler in the fight loses a round from their countdown.
 * Only the active GM acts, and only when the round moves forward (not on combat start or rewind).
 */
const lastRound = new Map();
Hooks.on("updateCombat", (combat, changed) => {
  if (!("round" in changed) || game.user !== game.users.activeGM) return;
  const prev = lastRound.get(combat.id) ?? changed.round - 1;
  lastRound.set(combat.id, changed.round);
  if (changed.round <= 1 || changed.round <= prev) return;
  const seen = new Set();
  for (const c of combat.combatants) {
    const a = c.actor;
    if (!a || seen.has(a.uuid) || a.type !== "crawler" || a.system.hb.value > 0 || a.system.dyingRounds <= 0) continue;
    seen.add(a.uuid);
    tickDying(a, `End of round ${prev}: ${a.name} is still Dying`);
  }
});
