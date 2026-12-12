/**
 * Pure rules helpers. No Foundry globals here, so these can be tested with plain Node.
 */

/** Stat score -> modifier, per the Stat Mods table. */
export function statMod(score) {
  const s = Number(score) || 0;
  if (s >= 300) return 10;
  if (s >= 200) return 9;
  if (s >= 150) return 8;
  if (s >= 100) return 7;
  if (s >= 50) return 6;
  if (s >= 20) return 5;
  if (s >= 10) return 4;
  if (s >= 6) return 3;
  if (s >= 3) return 2;
  if (s >= 1) return 1;
  return 0;
}

/**
 * Difficulty for a check.
 * @param {"unopposed"|"opposed"|"stat"|"custom"|"none"} type
 * @param {number} floor  Current Floor Number
 * @param {number} [value] Antagonist mod (opposed) or the number itself (custom)
 * @returns {number|null}
 */
export function difficulty(type, floor, value = 0) {
  const F = Number(floor) || 0;
  const v = Number(value) || 0;
  switch (type) {
    case "unopposed": return 10 + 2 * F;
    case "opposed": return 10 + v + F;
    case "stat": return 10 + F;
    case "custom": return v;
    default: return null;
  }
}

/** The degree labels, best to worst. */
export const DEGREES = {
  crit: { label: "Critical Hit", success: true },
  amazing: { label: "Amazing Success", success: true },
  success: { label: "Standard Success", success: true },
  nearMiss: { label: "Near Miss", success: false },
  fail: { label: "Standard Fail", success: false },
  major: { label: "Major Fail", success: false },
  critFail: { label: "Critical Fail", success: false }
};

/**
 * Degree of success. Natural 20/1 override the margin.
 * @param {number} total
 * @param {number|null} target
 * @param {number} natural The kept d20 result
 * @returns {keyof DEGREES|null} null when there is no target and no natural 20/1
 */
export function degree(total, target, natural) {
  if (natural === 20) return "crit";
  if (natural === 1) return "critFail";
  if (target === null || target === undefined || Number.isNaN(target)) return null;
  const m = total - target;
  if (m >= 10) return "amazing";
  if (m >= 0) return "success";
  if (m >= -2) return "nearMiss";
  if (m >= -9) return "fail";
  return "major";
}

/**
 * Health Bar damage. DR comes off first, then each full slot's worth of damage removes a slot.
 * Leftover damage smaller than one slot is ignored.
 * @returns {{afterDR:number, slotsLost:number, remaining:number}}
 */
export function hbDamage(damage, dr, slotValue, slotsRemaining) {
  const afterDR = Math.max(0, (Number(damage) || 0) - (Number(dr) || 0));
  const per = Math.max(1, Number(slotValue) || 1);
  const slotsLost = Math.min(Math.max(0, slotsRemaining), Math.floor(afterDR / per));
  return { afterDR, slotsLost, remaining: Math.max(0, slotsRemaining - slotsLost) };
}

/** d20 formula for a roll mode. */
export function d20Formula(mode) {
  if (mode === "adv") return "2d20kh";
  if (mode === "dis") return "2d20kl";
  return "1d20";
}

/** Combine advantage sources: any adv + any dis cancel out. */
export function resolveMode(adv, dis) {
  if (adv && !dis) return "adv";
  if (dis && !adv) return "dis";
  return "normal";
}

/** Double the number of dice in a damage formula (Critical Hit). "1d6+2" -> "2d6+2". */
export function doubleDice(formula) {
  return formula.replace(/(\d*)d(\d+)/gi, (m, n, f) => `${(Number(n) || 1) * 2}d${f}`);
}

/** Rank damage die (Table 14). Not part of base damage, so never doubled on a Critical Hit. */
export function rankDie(rank) {
  const r = Number(rank) || 0;
  if (r <= 0) return null;
  if (r === 1) return "1";
  if (r <= 3) return "1d2";
  if (r <= 5) return "1d4";
  if (r <= 7) return "1d6";
  if (r <= 9) return "1d8";
  return "1d10";
}

/** Health Bar colour band, as the HUD shows it (Atlas Table 1): green to 66%, yellow to 33%, red below. */
export function hbBand(pct) {
  if (pct > 66) return "good";
  if (pct > 33) return "warn";
  return "bad";
}
