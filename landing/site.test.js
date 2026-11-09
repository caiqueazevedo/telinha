import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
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
    expect(inline).toHaveLength(1);
    expect(inline[0]).toContain('"tools-a11y"');
    const keys = JSON.parse(inline[0].match(/for \(const k of (\[[^\]]+\])/)[1]);
    expect(keys).toEqual(KEYS);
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

  it("points robots.txt to the sitemap and keeps installers out of the index", () => {
    const robots = read("robots.txt");
    expect(robots).toContain(`Sitemap: ${release.siteUrl}sitemap.xml`);
    expect(robots).toContain("Disallow: /downloads/");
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
