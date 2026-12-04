import { SYSTEM_ID, CrawlerData, MobData, SkillData, AttackData } from "./module/data.mjs";
import { CrawlerSheet, MobSheet, SkillSheet, AttackSheet } from "./module/sheets.mjs";
import { onRenderChatMessage, onSocket, rollCheck, applyDamage } from "./module/rolls.mjs";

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

  getRollData() {
    const data = { ...super.getRollData(), F: game.settings.get(SYSTEM_ID, "floor") };
    for (const [k, s] of Object.entries(this.system.stats ?? {})) data[k] = s.mod;
    return data;
  }
}

Hooks.once("init", () => {
  CONFIG.Actor.documentClass = CarlActor;
  CONFIG.Actor.dataModels = { crawler: CrawlerData, mob: MobData };
  CONFIG.Item.dataModels = { skill: SkillData, attack: AttackData };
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

  const DSC = foundry.applications.apps.DocumentSheetConfig;
  DSC.registerSheet(Actor, SYSTEM_ID, CrawlerSheet, { types: ["crawler"], makeDefault: true, label: "Crawler" });
  DSC.registerSheet(Actor, SYSTEM_ID, MobSheet, { types: ["mob"], makeDefault: true, label: "Mob" });
  DSC.registerSheet(Item, SYSTEM_ID, SkillSheet, { types: ["skill"], makeDefault: true, label: "Skill" });
  DSC.registerSheet(Item, SYSTEM_ID, AttackSheet, { types: ["attack"], makeDefault: true, label: "Attack" });

  // For macros: game.carl.rollCheck(actor, {label, stat, rank}) and game.carl.applyDamage(uuid, amount)
  game.carl = { rollCheck, applyDamage };
});

Hooks.once("ready", () => {
  game.socket.on(`system.${SYSTEM_ID}`, onSocket);
});

Hooks.on("renderChatMessageHTML", onRenderChatMessage);
