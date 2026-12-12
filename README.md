# Carl (Energam)

A minimal, unofficial Foundry VTT system for running the *Dungeon Crawler Carl Roleplaying Game* with the Energam group until the official Foundry release is out.

It gives you sheets, rolls and Health Bar tracking. It contains **no rules text, stat blocks or other game content**: you need the books. Not affiliated with Renegade Game Studios or Matt Dinniman.

Foundry V13–V14.

## Install

In Foundry: **Game Systems → Install System**, paste this manifest URL:

```
https://github.com/robertwmartin/carl-energam/releases/latest/download/system.json
```

## What it does

- **Floor Number** world setting (Configure Settings → System). Every `+F` and every Difficulty uses it.
- **Crawler** sheet: five Stats (Enhanced/Unenhanced, mods calculated), a 10-slot Health Bar worth your Con mod per slot, Mana, Evade, DR, AI Favor, Move/Step, a Check penalty box for injuries, Skills, Attacks and notes. A **Cast Heal** button spends 2 Mana for 2 slots.
- **Mob** sheet laid out like a stat block: Health Bar slots, Surprise/Evade as `n+F`, stats, attacks with an effect line.
- **Checks**: click a Stat or Skill. Pick the Difficulty type and Advantage/Disadvantage; the card shows the degree of success.
- **Crawler attacks**: target a Mob, click the attack. Rolls against the Mob's Evade, rolls damage on a hit (doubled dice on a Critical Hit, +F on an Amazing Success), and offers an **Apply damage** button.
- **Mob attacks**: target crawlers, click the attack. The card shows the Evade number and the damage; each player clicks **Evade** on the card. Failed Evades get an **Apply damage** button (+F on a Major Fail, double on a Critical Fail).
- **Apply damage** takes off DR, removes one Health Bar slot per full slot's worth of damage, ignores the remainder, marks dead Mobs and Dying crawlers. Players can apply damage to Mobs: the GM's client does the update.

- **Health Bar colours** follow the HUD: green to 66%, yellow to 33%, red below, on the sheet and on tokens (with a notch per slot).
- **Dying countdown:** at 0% a crawler is Dying for rounds equal to their Con mod. It ticks down at the end of each combat round and whenever they're hit; any healing ends it; at zero they die.
- **Skill Advancement:** Skills and Attacks are marked as used when rolled (or by hand). Two macros run the advancement rolls:
  - `game.carl.endOfSession()`: +1 level to every crawler, and a d20 roll against Rank for each marked Skill at Rank 4 or lower.
  - `game.carl.endOfFloor()`: a d20 roll for every marked Skill, whatever its Rank.
- **Inventory:** Gear items with quantity, gear slot, DR while equipped, and a Use button that applies healing and Mana. Loot boxes have an Open button that draws from your world's Roll Table for that tier (tables you make yourself; none ship with the system) and adds Gold.

- **Announcements** on every player's screen, with sound:
  - `game.carl.achievementDialog()`: **New Achievement!** banner, a chat card, and optional loot boxes added to the crawlers who earned it.
  - `game.carl.bossBattle()`: **Boss Battle!** banner for the selected token (or `game.carl.bossBattle("Name")`); pauses the game so tokens can't move.
  - **Highlight Reel!** fires automatically when a crawler rolls a natural 1 (after the 3D dice land, if Dice So Nice is on).
  - Sounds, volume, auto Highlight Reel and the boss pause are in **Configure Settings › System**.

Not included (track by hand): Buffs/Debuffs, injuries, area attacks, Hotlist, Popularity.

## Development

No build step: the files in this repo are exactly what Foundry runs. To test locally, clone or copy this folder into `Data/systems/carl-energam` and refresh Foundry.

```
node --test tests/rules.test.mjs
```

Release: bump nothing by hand. Push a tag like `v0.1.1` (`git tag v0.1.1 && git push origin v0.1.1`), or create a release with a new tag on GitHub. The workflow stamps the version, zips the system and publishes a release with `system.json` and `carl-energam.zip` attached.

## Credits

- Banner lettering: [Bangers](https://github.com/googlefonts/bangers), SIL Open Font License 1.1 (`fonts/OFL-Bangers.txt`).
- Announcement sounds: synthesised music and [Piper](https://github.com/rhasspy/piper) speech with the Ryan voice, CC BY-NC-SA 4.0 (`sounds/CREDITS.md`).
