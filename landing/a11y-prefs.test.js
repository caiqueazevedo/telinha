import { describe, expect, it } from "vitest";
import { KEYS, OPTIONS, motionChecked, nextMotion, parsePrefs } from "./a11y-prefs.js";

describe("parsePrefs", () => {
  it("keeps only known keys with allowed values", () => {
    const raw = JSON.stringify({ text: "130", contrast: "high", text2: "1", cursor: "huge", motion: "on" });
    expect(parsePrefs(raw)).toEqual({ text: "130", contrast: "high", motion: "on" });
  });

  it.each([null, "", "not json", "[]", "42", "null"])("returns no prefs for %s", (raw) => {
    expect(parsePrefs(raw)).toEqual({});
  });

  it("drops the default text size so it is not stored", () => {
    expect(parsePrefs(JSON.stringify({ text: "100" }))).toEqual({});
  });

  it("exposes the same option set as tools.codes", () => {
    expect(KEYS).toEqual(["text", "contrast", "readable", "links", "cursor", "motion", "guide", "libras"]);
    expect(OPTIONS.motion).toEqual(["off", "on"]);
  });
});

describe("motion preference", () => {
  it.each([
    [true, false, "off"],
    [false, false, undefined],
    [true, true, undefined],
    [false, true, "on"],
  ])("checked=%s with system reduce=%s stores %s", (checked, systemReduces, expected) => {
    expect(nextMotion(checked, systemReduces)).toBe(expected);
  });

  it("shows the toggle on when the system reduces motion and nothing was chosen", () => {
    expect(motionChecked({}, true)).toBe(true);
    expect(motionChecked({ motion: "on" }, true)).toBe(false);
    expect(motionChecked({ motion: "off" }, false)).toBe(true);
    expect(motionChecked({}, false)).toBe(false);
  });
});
