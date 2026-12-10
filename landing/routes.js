import path from "node:path";

const BUNDLE_FOLDERS = { ".exe": "nsis", ".msi": "msi" };

export function resolveRequest(urlPath, { landingDir, bundleDir }) {
  const pathname = decodeURIComponent(urlPath.split("?")[0]);

  if (pathname.startsWith("/downloads/")) {
    const file = pathname.slice("/downloads/".length);
    const folder = BUNDLE_FOLDERS[path.extname(file).toLowerCase()];
    if (!folder || file !== path.basename(file)) {
      return null;
    }
    return path.join(bundleDir, folder, file);
  }

  const relative = pathname.endsWith("/") ? `${pathname.slice(1)}index.html` : pathname.slice(1);
  const resolved = path.resolve(landingDir, relative);
  if (!resolved.startsWith(path.resolve(landingDir) + path.sep)) {
    return null;
  }
  return resolved;
}
