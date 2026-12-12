import { SYSTEM_ID, LOOT_TIERS } from "./data.mjs";
import { showBanner } from "./banner.mjs";

const { DialogV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "");
const SOUND_DIR = `systems/${SYSTEM_ID}/sounds`;

/* ---------------- Settings ---------------- */

export function registerAnnounceSettings() {
  const sound = (key, name, file) => game.settings.register(SYSTEM_ID, key, {
    name, hint: "Sound played to everyone with the banner. Leave blank for silence.",
    scope: "world", config: true, type: String, default: `${SOUND_DIR}/${file}`, filePicker: "audio"
  });
  sound("soundAchievement", "Sound: New Achievement", "new-achievement.ogg");
  sound("soundBoss", "Sound: Boss Battle", "boss-battle.ogg");
  sound("soundReel", "Sound: Highlight Reel", "highlight-reel.ogg");
  game.settings.register(SYSTEM_ID, "announceVolume", {
    name: "Announcement volume", hint: "Volume for announcement sounds, on every player's machine.",
    scope: "world", config: true, type: Number, default: 0.9, range: { min: 0, max: 1, step: 0.05 }
  });
  game.settings.register(SYSTEM_ID, "highlightReel", {
    name: "Highlight Reel on natural 1s", hint: "Show the Highlight Reel banner whenever a crawler rolls a natural 1.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(SYSTEM_ID, "bossPause", {
    name: "Pause the game for Boss Battles", hint: "Time stops when the Boss Battle banner appears. Unpause to start the fight.",
    scope: "world", config: true, type: Boolean, default: true
  });
}

/* ---------------- Showing a banner on every screen ---------------- */

const SOUND_KEYS = { achievement: "soundAchievement", boss: "soundBoss", reel: "soundReel" };

/** Show the banner and play its sound on this client only. */
export function showLocal(data) {
  showBanner(data);
  const src = game.settings.get(SYSTEM_ID, SOUND_KEYS[data.kind]);
  if (src) {
    const volume = game.settings.get(SYSTEM_ID, "announceVolume");
    foundry.audio.AudioHelper.play({ src, volume, autoplay: true, loop: false }, false);
  }
}

/** Show the banner on every connected client, this one included. */
export function broadcast(data) {
  game.socket.emit(`system.${SYSTEM_ID}`, { action: "announce", data });
  showLocal(data);
}

/* ---------------- New Achievement ---------------- */

/**
 * Announce an achievement: banner and sound for everyone, a chat card, and optional loot boxes.
 * @param {object} o
 * @param {string} o.title            the achievement's name
 * @param {string} [o.text]           the System AI's description
 * @param {string} [o.reward]         reward text for the chat card
 * @param {string[]} [o.actorIds]     crawlers who earned it (and get the loot box)
 * @param {object} [o.lootBox]        { tier: "bronze", boxType: "Adventurer" } to put a box on each crawler's sheet
 */
export async function achievement({ title, text = "", reward = "", actorIds = [], lootBox = null } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("Only the GM can announce achievements.");
  const actors = actorIds.map(id => game.actors.get(id)).filter(Boolean);
  const who = actors.map(a => a.name).join(", ");
  broadcast({ kind: "achievement", title, subtitle: who });

  if (lootBox?.tier) {
    const tierName = LOOT_TIERS[lootBox.tier] ?? lootBox.tier;
    const boxType = lootBox.boxType || "Adventurer";
    for (const actor of actors) {
      await actor.createEmbeddedDocuments("Item", [{
        name: `${tierName} ${boxType} Box`, type: "gear", img: "icons/svg/chest.svg",
        system: { kind: "lootbox", tier: lootBox.tier, boxType, quantity: 1, effect: `From the achievement "${title}". Open it in a saferoom.` }
      }]);
    }
    if (!reward) reward = `${tierName} ${boxType} Box`;
  }

  return ChatMessage.create({
    content: `<div class="carl-card carl-announce-card">
      <div class="carl-announce-kicker">New Achievement! ${esc(title)}</div>
      ${who ? `<div class="hint">${esc(who)}</div>` : ""}
      ${text ? `<p>${esc(text)}</p>` : ""}
      ${reward ? `<div class="carl-reward"><b>Reward:</b> ${esc(reward)}</div>` : ""}
    </div>`,
    flags: { [SYSTEM_ID]: { type: "achievement" } }
  });
}

/** A form for the achievement macro. Crawlers with a selected token are ticked by default. */
export async function achievementDialog() {
  if (!game.user.isGM) return ui.notifications.warn("Only the GM can announce achievements.");
  const crawlers = game.actors.filter(a => a.type === "crawler" && a.hasPlayerOwner);
  const selected = new Set(canvas.tokens?.controlled.map(t => t.actor?.id));
  const tiers = Object.entries(LOOT_TIERS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  const boxes = crawlers.map(a => `<label class="carl-pick"><input type="checkbox" name="actor" value="${a.id}" ${selected.has(a.id) ? "checked" : ""}> ${esc(a.name)}</label>`).join("");
  const content = `<form class="carl-dialog carl-achievement-form">
    <div class="form-group"><label>Achievement</label><input type="text" name="title" placeholder="Boot to the Head" autofocus></div>
    <div class="form-group stacked"><label>What the System AI says</label><textarea name="text" rows="3" placeholder="You killed a Mob with your feet..."></textarea></div>
    <div class="form-group"><label>Reward text</label><input type="text" name="reward" placeholder="Leave blank to name the loot box"></div>
    <div class="form-group"><label>Loot box</label><select name="tier"><option value="">None</option>${tiers}</select></div>
    <div class="form-group"><label>Box type</label><input type="text" name="boxType" value="Adventurer"></div>
    <fieldset><legend>Earned by</legend>${boxes || "<p class=\"hint\">No player crawlers yet.</p>"}</fieldset>
  </form>`;
  const result = await DialogV2.wait({
    window: { title: "New Achievement!" },
    position: { width: 460 },
    content,
    buttons: [{
      action: "go", label: "Announce", default: true,
      callback: (event, button, dialog) => {
        const f = dialog.element.querySelector("form");
        return {
          title: f.elements.title.value.trim(),
          text: f.elements.text.value.trim(),
          reward: f.elements.reward.value.trim(),
          tier: f.elements.tier.value,
          boxType: f.elements.boxType.value.trim(),
          actorIds: [...f.querySelectorAll("input[name=actor]:checked")].map(i => i.value)
        };
      }
    }],
    rejectClose: false
  });
  if (!result) return;
  if (!result.title) return ui.notifications.warn("The achievement needs a name.");
  return achievement({ ...result, lootBox: result.tier ? { tier: result.tier, boxType: result.boxType } : null });
}

/* ---------------- Boss Battle ---------------- */

/**
 * Announce a boss: the big banner and sound, a chat card, and (by default) the game pauses.
 * With no name, the selected or targeted token's name is used.
 */
export async function bossBattle(name, subtitle = "") {
  if (!game.user.isGM) return ui.notifications.warn("Only the GM can start a Boss Battle.");
  const token = canvas.tokens?.controlled[0] ?? [...game.user.targets][0];
  name ||= token?.name ?? "";
  if (!subtitle && token?.actor?.type === "mob") {
    const s = token.actor.system;
    subtitle = `Level ${s.level} ${s.creatureType}`;
  }
  if (game.settings.get(SYSTEM_ID, "bossPause") && !game.paused) {
    // Foundry V13+: togglePause(pause, {broadcast}); earlier versions took (pause, push).
    game.togglePause(true, { broadcast: true });
  }
  broadcast({ kind: "boss", title: name, subtitle });
  return ChatMessage.create({
    content: `<div class="carl-card carl-announce-card boss"><div class="carl-announce-kicker">B-B-B-Boss Battle!</div>${name ? `<b>${esc(name)}</b>` : ""}${subtitle ? `<div class="hint">${esc(subtitle)}</div>` : ""}</div>`,
    flags: { [SYSTEM_ID]: { type: "boss" } }
  });
}

/* ---------------- Highlight Reel ---------------- */

/** Called by the roll code when a crawler rolls a natural 1. */
export function highlightReel(actor, label) {
  if (!game.settings.get(SYSTEM_ID, "highlightReel")) return;
  broadcast({ kind: "reel", title: `${actor.name} rolled a natural 1`, subtitle: label ?? "" });
}
