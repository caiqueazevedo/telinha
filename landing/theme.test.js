import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY, bindThemeToggle } from "./a11y-prefs.js";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

const HUB_TOKENS = [
  "bg",
  "surface",
  "surface-2",
  "text",
  "text-2",
  "border",
  "brand",
  "on-brand",
  "link",
  "focus",
  "hero-bg",
  "hero-surface",
  "hero-border",
  "hero-text",
  "hero-text-2",
  "hero-accent",
  "foot-bg",
  "foot-text",
  "foot-line",
  "shadow",
];

const cssBlocks = (css) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match, index) => ({
    index,
    selector: match[1].trim().replace(/\s+/g, " "),
    tokens: Object.fromEntries([...match[2].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])),
  }));

const blocks = cssBlocks(read("styles.css"));
const block = (selector) => {
  const found = blocks.filter((b) => b.selector === selector);
  expect(found, selector).toHaveLength(1);
  return found[0];
};

const THEMES = {
  light: block(':root, html[data-theme="light"]'),
  dark: block('html[data-theme="dark"]'),
  darkNoScript: block("html:not([data-theme])"),
  contrastLight: block('html[data-contrast="high"]:not([data-theme]), html[data-contrast="high"][data-theme="light"]'),
  contrastDark: block('html[data-contrast="high"][data-theme="dark"]'),
  contrastDarkNoScript: block('html[data-contrast="high"]:not([data-theme])'),
};

const channel = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex) => {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((part) => channel(Number.parseInt(part, 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const TEXT_PAIRS = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "surface-2"],
  ["text", "nav-bg"],
  ["text-2", "bg"],
  ["text-2", "surface"],
  ["text-2", "surface-2"],
  ["text-2", "nav-bg"],
  ["link", "bg"],
  ["link", "surface"],
  ["link", "surface-2"],
  ["on-brand", "brand"],
  ["hero-text", "hero-bg"],
  ["hero-text-2", "hero-bg"],
  ["hero-accent", "hero-bg"],
  ["hero-text", "hero-surface"],
  ["foot-text", "foot-bg"],
  ["hero-text", "foot-bg"],
];

const FOCUS_PAIRS = [
  ["focus", "bg"],
  ["focus", "surface"],
  ["focus", "surface-2"],
  ["focus", "nav-bg"],
  ["hero-accent", "hero-bg"],
  ["hero-accent", "foot-bg"],
];

describe("theme tokens", () => {
  it("names every token the way the hub does, in every theme", () => {
    const names = Object.keys(THEMES.light.tokens);
    expect(names).toEqual(expect.arrayContaining(HUB_TOKENS));
    for (const [theme, { tokens }] of Object.entries(THEMES)) {
      expect(Object.keys(tokens).sort(), theme).toEqual([...names].sort());
    }
  });

  it("falls back to the dark palette without JavaScript when the system prefers dark", () => {
    expect(THEMES.darkNoScript.tokens).toEqual(THEMES.dark.tokens);
    expect(THEMES.contrastDarkNoScript.tokens).toEqual(THEMES.contrastDark.tokens);
  });

  it("keeps Telinha's red as the brand in both themes, lighter for dark links", () => {
    expect(THEMES.light.tokens.brand).toBe("#c93a3f");
    expect(THEMES.dark.tokens.brand).toBe("#c93a3f");
    expect(THEMES.light.tokens.link).toBe("#b8333a");
    expect(THEMES.dark.tokens.link).toBe("#ff8a8e");
    expect(luminance(THEMES.dark.tokens.link)).toBeGreaterThan(luminance(THEMES.light.tokens.link));
  });

  describe.each(["light", "dark"])("%s theme", (name) => {
    const { tokens } = THEMES[name];

    it.each(TEXT_PAIRS)("%s on %s passes AA for text", (fg, bg) => {
      expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5);
    });

    it.each(FOCUS_PAIRS)("%s ring on %s reaches 3:1", (ring, bg) => {
      expect(contrast(tokens[ring], tokens[bg])).toBeGreaterThanOrEqual(3);
    });

    it("draws the checked switch at 3:1 against the dialog", () => {
      expect(contrast(tokens.brand, tokens.surface)).toBeGreaterThanOrEqual(3);
    });
  });

  describe.each(["contrastLight", "contrastDark"])("%s", (name) => {
    const { tokens } = THEMES[name];

    it.each(TEXT_PAIRS)("%s on %s reaches 7:1", (fg, bg) => {
      expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(7);
    });
  });

  it("lets high contrast override both themes", () => {
    const attributes = (selector) => (selector.match(/\[/g) || []).length;
    const pairs = [
      [THEMES.light, THEMES.contrastLight],
      [THEMES.dark, THEMES.contrastDark],
      [THEMES.darkNoScript, THEMES.contrastDarkNoScript],
    ];
    for (const [theme, highContrast] of pairs) {
      expect(highContrast.index).toBeGreaterThan(theme.index);
      for (const part of highContrast.selector.split(", ")) {
        expect(part).toContain('[data-contrast="high"]');
        expect(attributes(part)).toBeGreaterThan(Math.max(...theme.selector.split(", ").map(attributes)));
      }
      expect(highContrast.tokens.brand).not.toBe(theme.tokens.brand);
    }
    expect(THEMES.contrastLight.tokens.text).toBe("#000000");
    expect(THEMES.contrastDark.tokens.text).toBe("#ffffff");
  });
});

describe("pre-paint theme script", () => {
  const source = [
    ...new DOMParser().parseFromString(read("index.html"), "text/html").head.querySelectorAll("script:not([src]):not([type])"),
  ]
    .map((script) => script.textContent)
    .find((text) => text.includes("tools-theme"));

  const run = ({ stored, prefersDark, storageThrows = false }) => {
    const root = document.documentElement;
    delete root.dataset.theme;
    vi.stubGlobal("matchMedia", () => ({ matches: prefersDark }));
    vi.stubGlobal("localStorage", {
      getItem: (key) => {
        if (storageThrows) throw new Error("blocked");
        return key === THEME_KEY ? stored : null;
      },
    });
    new Function(source)();
    return root.dataset.theme;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.theme;
  });

  it("is the theme script", () => {
    expect(source).toContain('"tools-theme"');
  });

  it.each([
    ["dark", false, "dark"],
    ["light", true, "light"],
    [null, true, "dark"],
    [null, false, "light"],
    ["purple", true, "dark"],
  ])("stored %s with system dark %s picks %s", (stored, prefersDark, expected) => {
    expect(run({ stored, prefersDark })).toBe(expected);
  });

  it("follows the system when storage is blocked", () => {
    expect(run({ stored: "light", prefersDark: true, storageThrows: true })).toBe("dark");
  });
});

describe("theme toggle", () => {
  let root;
  let toggle;

  beforeEach(() => {
    root = document.documentElement;
    root.dataset.theme = "light";
    toggle = document.createElement("button");
    document.body.append(toggle);
  });

  afterEach(() => {
    toggle.remove();
    delete root.dataset.theme;
  });

  it("reflects the current theme on load", () => {
    root.dataset.theme = "dark";
    bindThemeToggle(root, toggle, () => ({ setItem() {} }));
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
  });

  it("switches the theme and persists it under the hub key", () => {
    const saved = new Map();
    bindThemeToggle(root, toggle, () => ({ setItem: (key, value) => saved.set(key, value) }));
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    toggle.click();
    expect(root.dataset.theme).toBe("dark");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(saved.get("tools-theme")).toBe("dark");

    toggle.click();
    expect(root.dataset.theme).toBe("light");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(saved.get("tools-theme")).toBe("light");
  });

  it.each([
    [
      "storage access throws",
      () => {
        throw new Error("blocked");
      },
    ],
    [
      "writes throw",
      () => ({
        setItem() {
          throw new Error("quota");
        },
      }),
    ],
  ])("still switches when %s", (_, storage) => {
    bindThemeToggle(root, toggle, storage);
    expect(() => toggle.click()).not.toThrow();
    expect(root.dataset.theme).toBe("dark");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
  });

  it("is wired by the accessibility script with the real storage", () => {
    const script = read("a11y.js");
    expect(script).toContain("[data-theme-toggle]");
    expect(script).toMatch(/bindThemeToggle\(root, themeToggle, \(\) => localStorage\)/);
  });
});
