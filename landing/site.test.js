import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const HUB_THEME_SCRIPT =
  '(() => { const r = document.documentElement; let t; try { t = localStorage.getItem("tools-theme"); } catch {} r.dataset.theme = t === "light" || t === "dark" ? t : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; })();';
const HUB_THEME_SCRIPT_HASH = "6vK/Z/0CmK4xMLyATbCc5ZOhmmfmyAyzKKkcTAihAz8=";
import { KEYS, OPTIONS } from "./a11y-prefs.js";
import { downloadUrl, installerFiles, release } from "./release.js";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const parse = (relative) => new DOMParser().parseFromString(read(relative), "text/html");

const PAGES = [
  { file: "index.html", url: release.siteUrl },
  { file: "acessibilidade/index.html", url: `${release.siteUrl}acessibilidade/` },
];

const meta = (doc, attr, name) => doc.querySelector(`meta[${attr}="${name}"]`)?.getAttribute("content");

describe.each(PAGES)("$file", ({ file, url }) => {
  const doc = parse(file);
  const html = read(file);

  it("declares pt-BR and a skip link to the main landmark", () => {
    expect(doc.documentElement.lang).toBe("pt-BR");
    expect(doc.querySelector("a.skip").getAttribute("href")).toBe("#main");
    expect(doc.querySelector("main#main")).not.toBeNull();
  });

  it("applies saved preferences before paint with the same keys as the panel", () => {
    const inline = [...doc.head.querySelectorAll("script:not([src]):not([type])")].map((s) => s.textContent);
    expect(inline).toHaveLength(2);
    const prefs = inline.filter((source) => source.includes('"tools-a11y"'));
    expect(prefs).toHaveLength(1);
    const keys = JSON.parse(prefs[0].match(/for \(const k of (\[[^\]]+\])/)[1]);
    expect(keys).toEqual(KEYS);
  });

  it("runs the hub's pre-paint theme script byte for byte, before any stylesheet", () => {
    const inline = [...doc.head.querySelectorAll("script:not([src]):not([type])")];
    const theme = inline.find((script) => script.textContent.includes('"tools-theme"'));
    expect(theme.textContent).toBe(HUB_THEME_SCRIPT);
    expect(createHash("sha256").update(theme.textContent).digest("base64")).toBe(HUB_THEME_SCRIPT_HASH);
    const order = [...doc.head.children];
    const firstStylesheet = order.findIndex((el) => el.matches('link[rel="stylesheet"], style'));
    expect(firstStylesheet).toBeGreaterThan(-1);
    expect(order.indexOf(theme)).toBeLessThan(firstStylesheet);
    expect(html).toContain(`<script>${HUB_THEME_SCRIPT}</script>`);
  });

  it("offers a labelled theme toggle next to the accessibility button", () => {
    const toggle = doc.querySelector("[data-theme-toggle]");
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle.getAttribute("type")).toBe("button");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.querySelector(".sr-only").textContent).toBe("Tema escuro");
    for (const svg of toggle.querySelectorAll("svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(toggle.closest(".top")).not.toBeNull();
    expect(doc.querySelector(".top [data-a11y-open]")).not.toBeNull();
  });

  it("uses the hub chrome: sticky top bar, navy band and navy footer", () => {
    expect(doc.querySelector("header.top .top-row .brand .brand-mark")).not.toBeNull();
    expect(doc.querySelector("header.top nav.nav[aria-label='Principal']")).not.toBeNull();
    expect(doc.querySelector("main .hero, main .page-head")).not.toBeNull();
    expect(doc.querySelector("footer.foot .foot-row")).not.toBeNull();
    expect(doc.querySelector("footer.foot").textContent).toContain("telinha · gravador de tela para Windows");
    expect(doc.querySelector("footer.foot a").textContent).toBe("Declaração de acessibilidade");
  });

  it("links only to files it ships and to the GitHub project", () => {
    const refs = [
      ...doc.querySelectorAll(
        "[src], link[rel='stylesheet'], link[rel='icon'], link[rel='apple-touch-icon'], link[rel='manifest'], body [href]",
      ),
    ].map((el) => el.getAttribute("src") ?? el.getAttribute("href"));
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(ref.startsWith("/"), ref).toBe(false);
      if (/^https?:/.test(ref)) expect(ref.startsWith("https://github.com/caiqueazevedo/telinha/"), ref).toBe(true);
    }
  });

  it("offers only valid values in the accessibility panel", () => {
    const inputs = doc.querySelectorAll("[data-a11y-form] input");
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      expect(KEYS).toContain(input.name);
      if (input.value !== "100") expect(OPTIONS[input.name]).toContain(input.value);
    }
    expect(new Set([...inputs].map((i) => i.name))).toEqual(new Set(KEYS));
    expect(doc.querySelector("[data-a11y-open]")).not.toBeNull();
    expect(doc.querySelector("[data-a11y-reset]")).not.toBeNull();
  });

  it("never loads VLibras before the visitor opts in", () => {
    expect(html).not.toContain("vlibras.gov.br");
  });

  it("keeps title, description and canonical consistent across social tags", () => {
    const title = doc.title;
    const description = meta(doc, "name", "description");
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(meta(doc, "property", "og:title")).toBe(title);
    expect(meta(doc, "name", "twitter:title")).toBe(title);
    expect(meta(doc, "property", "og:description")).toBe(description);
    expect(meta(doc, "name", "twitter:description")).toBe(description);
    expect(doc.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(url);
    expect(meta(doc, "property", "og:url")).toBe(url);
    expect(meta(doc, "property", "og:image")).toBe(`${release.siteUrl}og.png`);
    expect(meta(doc, "name", "twitter:card")).toBe("summary_large_image");
  });

  it("ships valid JSON-LD", () => {
    const blocks = doc.querySelectorAll('script[type="application/ld+json"]');
    expect(blocks.length).toBe(1);
    expect(() => JSON.parse(blocks[0].textContent)).not.toThrow();
  });

  it("references only files that exist", () => {
    const refs = [...doc.querySelectorAll("[href], [src]")]
      .map((el) => el.getAttribute("href") ?? el.getAttribute("src"))
      .filter((ref) => !/^(https?:|#|mailto:)/.test(ref));
    for (const ref of refs) {
      const target = new URL(ref.split("#")[0], new URL(file, import.meta.url));
      const path = target.pathname.endsWith("/") ? new URL("index.html", target) : target;
      expect(existsSync(path), ref).toBe(true);
    }
  });
});

describe("structured data", () => {
  const graph = JSON.parse(parse("index.html").querySelector('script[type="application/ld+json"]').textContent)[
    "@graph"
  ];
  const app = graph.find((node) => node["@type"] === "SoftwareApplication");

  it("describes the current release as a free Windows app", () => {
    expect(app.softwareVersion).toBe(release.version);
    expect(app.operatingSystem).toMatch(/Windows/);
    expect(app.offers.price).toBe("0");
    expect(app.downloadUrl).toBe(downloadUrl(installerFiles(release).msi, release, new URL(release.siteUrl).hostname));
  });

  it("matches the page description", () => {
    expect(app.description).toBe(meta(parse("index.html"), "name", "description"));
  });
});

describe("crawler files", () => {
  it("lists every page in the sitemap", () => {
    const locs = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual(PAGES.map((page) => page.url));
  });

  it("lives under tools.codes, whose root robots.txt is the only one crawlers read", () => {
    expect(new URL(release.siteUrl).pathname).toBe("/telinha/");
    expect(existsSync(new URL("robots.txt", import.meta.url))).toBe(false);
  });

  it("ships a manifest whose icons exist", () => {
    const manifest = JSON.parse(read("manifest.webmanifest"));
    expect(manifest.lang).toBe("pt-BR");
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of manifest.icons) {
      expect(existsSync(new URL(icon.src, import.meta.url)), icon.src).toBe(true);
    }
  });
});
