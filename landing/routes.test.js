import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveRequest } from "./routes.js";

const dirs = { landingDir: path.resolve("/site"), bundleDir: path.resolve("/bundle") };

describe("resolveRequest", () => {
  it("serves index.html at the root", () => {
    expect(resolveRequest("/", dirs)).toBe(path.resolve("/site/index.html"));
  });

  it("serves the index.html of a folder path", () => {
    expect(resolveRequest("/acessibilidade/", dirs)).toBe(path.resolve("/site/acessibilidade/index.html"));
  });

  it("serves landing files and ignores the query string", () => {
    expect(resolveRequest("/styles.css?v=2", dirs)).toBe(path.resolve("/site/styles.css"));
  });

  it("maps the NSIS installer to the nsis bundle folder", () => {
    expect(resolveRequest("/downloads/Telinha_1.0.0_x64-setup.exe", dirs)).toBe(
      path.join(dirs.bundleDir, "nsis", "Telinha_1.0.0_x64-setup.exe"),
    );
  });

  it("maps the MSI installer to the msi bundle folder", () => {
    expect(resolveRequest("/downloads/Telinha_1.0.0_x64_en-US.msi", dirs)).toBe(
      path.join(dirs.bundleDir, "msi", "Telinha_1.0.0_x64_en-US.msi"),
    );
  });

  it("refuses downloads that are not installers", () => {
    expect(resolveRequest("/downloads/telinha.exe.pdb", dirs)).toBeNull();
  });

  it.each(["/downloads/..%2F..%2Fsecret.exe", "/downloads/nsis%2Fother.exe"])(
    "refuses download paths outside the bundle folder: %s",
    (url) => {
      expect(resolveRequest(url, dirs)).toBeNull();
    },
  );

  it("refuses paths that escape the landing folder", () => {
    expect(resolveRequest("/..%2Fsrc-tauri%2Ftauri.conf.json", dirs)).toBeNull();
  });
});
