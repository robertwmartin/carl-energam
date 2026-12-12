import { hbBand } from "./data.mjs";

/** HUD colours from the Atlas (Table 1): green from 100% to 66%, yellow to 33%, red below. */
const BAND_COLOURS = { good: 0x2f9e44, warn: 0xe8b000, bad: 0xc92a2a };

/**
 * Tokens draw the Health Bar the way the HUD shows it: one colour band at a time, with a notch per slot.
 * Every other bar (Mana, say) is drawn the usual way.
 */
export class CarlToken extends foundry.canvas.placeables.Token {
  /** @inheritDoc */
  _drawBar(number, bar, data) {
    if (data?.attribute !== "hb") return super._drawBar(number, bar, data);
    const hb = this.document.actor?.system?.hb;
    if (!hb) return super._drawBar(number, bar, data);

    const max = Math.max(1, hb.max);
    const pct = Math.clamp(hb.value, 0, max) / max;
    const colour = BAND_COLOURS[hbBand(Math.round(pct * 100))];
    const black = 0x000000;

    // Sizes follow the core bar so it sits where players expect.
    const s = canvas.dimensions.uiScale;
    const bw = this.w;
    const bh = 8 * (this.document.height >= 2 ? 1.5 : 1) * s;

    bar.clear();
    bar.beginFill(black, 0.5).lineStyle(s, black, 1.0).drawRoundedRect(0, 0, bw, bh, 3 * s);
    if (pct > 0) bar.beginFill(colour, 1.0).lineStyle(s, black, 1.0).drawRoundedRect(0, 0, pct * bw, bh, 2 * s);

    // A notch between slots, while there are few enough to see them.
    if (max > 1 && max <= 30) {
      bar.lineStyle(Math.max(1, s), black, 0.6);
      for (let i = 1; i < max; i++) {
        const x = (i / max) * bw;
        bar.moveTo(x, 0).lineTo(x, bh);
      }
    }

    const posY = number === 0 ? this.h - bh : 0;
    bar.position.set(0, posY);
  }
}
