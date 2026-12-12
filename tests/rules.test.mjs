import { test } from "node:test";
import assert from "node:assert/strict";
import { statMod, difficulty, degree, hbDamage, d20Formula, resolveMode, doubleDice, rankDie, hbBand } from "../module/rules.mjs";

test("stat mods follow the table", () => {
  const cases = [[1, 1], [2, 1], [3, 2], [5, 2], [6, 3], [9, 3], [10, 4], [19, 4], [20, 5], [49, 5], [50, 6], [100, 7], [150, 8], [200, 9], [300, 10], [0, 0]];
  for (const [score, mod] of cases) assert.equal(statMod(score), mod, `score ${score}`);
});

test("difficulties", () => {
  assert.equal(difficulty("unopposed", 1), 12);
  assert.equal(difficulty("opposed", 1, 2), 13);
  assert.equal(difficulty("stat", 2), 12);
  assert.equal(difficulty("custom", 1, 17), 17);
  assert.equal(difficulty("none", 1), null);
});

test("degrees", () => {
  assert.equal(degree(30, 12, 20), "crit");
  assert.equal(degree(30, 12, 1), "critFail");
  assert.equal(degree(22, 12, 15), "amazing");
  assert.equal(degree(12, 12, 9), "success");
  assert.equal(degree(21, 12, 9), "success");
  assert.equal(degree(11, 12, 9), "nearMiss");
  assert.equal(degree(10, 12, 9), "nearMiss");
  assert.equal(degree(9, 12, 9), "fail");
  assert.equal(degree(3, 12, 2), "fail");
  assert.equal(degree(2, 12, 2), "major");
  assert.equal(degree(15, null, 9), null);
});

test("health bar damage matches the book's example", () => {
  // 14 damage, slots of 3, no DR -> 4 slots lost, 2 ignored
  assert.deepEqual(hbDamage(14, 0, 3, 10), { afterDR: 14, slotsLost: 4, remaining: 6 });
  // 23 damage, 3 DR, slots of 3 -> 20 -> 6 slots
  assert.equal(hbDamage(23, 3, 3, 10).slotsLost, 6);
  // less than one slot does nothing
  assert.equal(hbDamage(2, 0, 3, 10).slotsLost, 0);
  // cannot go below zero
  assert.deepEqual(hbDamage(100, 0, 1, 1), { afterDR: 100, slotsLost: 1, remaining: 0 });
  // DR bigger than damage
  assert.equal(hbDamage(3, 5, 1, 2).slotsLost, 0);
});

test("roll modes", () => {
  assert.equal(d20Formula("adv"), "2d20kh");
  assert.equal(d20Formula("dis"), "2d20kl");
  assert.equal(d20Formula("normal"), "1d20");
  assert.equal(resolveMode(true, true), "normal");
  assert.equal(resolveMode(false, true), "dis");
});

test("critical hits double the dice, not the bonus", () => {
  assert.equal(doubleDice("1d4"), "2d4");
  assert.equal(doubleDice("2d12+3"), "4d12+3");
  assert.equal(doubleDice("d6 + 1d4"), "2d6 + 2d4");
});

test("rank damage die follows Table 14", () => {
  assert.equal(rankDie(0), null);
  assert.equal(rankDie(1), "1");
  assert.equal(rankDie(3), "1d2");
  assert.equal(rankDie(5), "1d4");
  assert.equal(rankDie(7), "1d6");
  assert.equal(rankDie(9), "1d8");
  assert.equal(rankDie(11), "1d10");
});

test("health bar colour bands", () => {
  assert.equal(hbBand(100), "good");
  assert.equal(hbBand(70), "good");
  assert.equal(hbBand(66), "warn");
  assert.equal(hbBand(40), "warn");
  assert.equal(hbBand(33), "bad");
  assert.equal(hbBand(0), "bad");
});
