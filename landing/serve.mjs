import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRequest } from "./routes.js";

const landingDir = path.dirname(fileURLToPath(import.meta.url));
const bundleDir = path.resolve(landingDir, "../src-tauri/target/release/bundle");
const port = Number(process.env.PORT ?? 1430);

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".exe": "application/vnd.microsoft.portable-executable",
  ".msi": "application/x-msi",
};

createServer((req, res) => {
  const file = resolveRequest(req.url ?? "/", { landingDir, bundleDir });
  const stat = file && statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found. Run `pnpm tauri build` to generate the installer.");
    return;
  }

  const ext = path.extname(file).toLowerCase();
  const headers = {
    "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
    "Content-Length": stat.size,
  };
  if (ext === ".exe" || ext === ".msi") {
    headers["Content-Disposition"] = `attachment; filename="${path.basename(file)}"`;
  }
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}).listen(port, () => {
  console.log(`telinha landing on http://localhost:${port}`);
});
