import { test } from "node:test";
import assert from "node:assert/strict";
import { MASCOT_DEFAULTS, MascotSettingsError, cleanMascotSettings, cleanThresholds, mascotSettingsFrom } from "./settings.js";

const ok = { id: "orb", size: 84, track: false, bubble: true, side: "left", mobile: false, thresholds: { attentive: 2, worried: 5, alarmed: 12 } };

test("defaults: Astro, 104, tracking on, bubble on, right, mobile on, 1 / 4 / 10", () => {
  assert.deepEqual({ ...MASCOT_DEFAULTS }, { id: "astro", size: 104, track: true, bubble: true, side: "right", mobile: true, thresholds: { attentive: 1, worried: 4, alarmed: 10 } });
  assert.deepEqual(mascotSettingsFrom(null), { ...MASCOT_DEFAULTS, thresholds: { attentive: 1, worried: 4, alarmed: 10 } });
});

test("cleanMascotSettings: accepts a valid body, rejects each bad field", () => {
  assert.deepEqual(cleanMascotSettings({ ...ok, extra: 1 }), ok);
  assert.deepEqual(cleanMascotSettings({ ...ok, size: "104" }).size, 104);
  const bads = [{ id: "dragon" }, { size: 90 }, { track: "yes" }, { bubble: 1 }, { mobile: null }, { side: "top" }, { thresholds: { attentive: 4, worried: 4, alarmed: 10 } }, { thresholds: { attentive: 0, worried: 4, alarmed: 10 } }, { thresholds: { attentive: 1.5, worried: 4, alarmed: 10 } }];
  for (const b of bads) assert.throws(() => cleanMascotSettings({ ...ok, ...b }), MascotSettingsError, JSON.stringify(b));
  assert.throws(() => cleanMascotSettings(null), MascotSettingsError);
});

test("cleanThresholds: ascending whole numbers", () => {
  assert.deepEqual(cleanThresholds({ attentive: "1", worried: "4", alarmed: "10" }), { attentive: 1, worried: 4, alarmed: 10 });
  assert.throws(() => cleanThresholds({ attentive: 5, worried: 4, alarmed: 10 }), /go up/);
  assert.throws(() => cleanThresholds({ attentive: 1, worried: 4, alarmed: "" }), /alarmed/);
});

test("mascotSettingsFrom: keeps valid fields, defaults the rest", () => {
  assert.deepEqual(mascotSettingsFrom({ id: "owl", size: 7, side: "left", thresholds: { attentive: 9, worried: 2, alarmed: 1 } }), { ...MASCOT_DEFAULTS, id: "owl", side: "left", thresholds: { attentive: 1, worried: 4, alarmed: 10 } });
});
