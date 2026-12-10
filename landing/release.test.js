import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { downloadUrl, installerFiles, release } from "./release.js";

const readJson = (relative) => JSON.parse(readFileSync(new URL(relative, import.meta.url), "utf8"));

describe("release", () => {
  it("matches the version and product name of the app being bundled", () => {
    const tauri = readJson("../src-tauri/tauri.conf.json");
    const pkg = readJson("../package.json");

    expect(release.version).toBe(tauri.version);
    expect(release.version).toBe(pkg.version);
    expect(release.productName).toBe(tauri.productName);
  });

  it("names installers the way tauri build does", () => {
    expect(installerFiles({ productName: "Telinha", version: "1.2.3" })).toEqual({
      nsis: "Telinha_1.2.3_x64-setup.exe",
      msi: "Telinha_1.2.3_x64_en-US.msi",
    });
  });
});

describe("downloadUrl", () => {
  const target = { repo: "owner/app", version: "1.2.3" };

  it.each(["localhost", "127.0.0.1", "[::1]"])("serves the local bundle on %s", (host) => {
    expect(downloadUrl("App_setup.exe", target, host)).toBe("/downloads/App_setup.exe");
  });

  it("points to the tagged GitHub release anywhere else", () => {
    expect(downloadUrl("App_setup.exe", target, "telinha.example.com")).toBe(
      "https://github.com/owner/app/releases/download/v1.2.3/App_setup.exe",
    );
  });
});
