export const STORAGE_KEY = "tools-a11y";
export const LEGACY_KEY = "cv-a11y";
export const OPTIONS = {
  text: ["115", "130", "150"],
  contrast: ["high"],
  readable: ["on"],
  links: ["underline"],
  cursor: ["big"],
  motion: ["off", "on"],
  guide: ["on"],
  libras: ["on"],
};
export const KEYS = Object.keys(OPTIONS);

export function parsePrefs(raw) {
  let data;
  try {
    data = JSON.parse(raw || "{}");
  } catch {
    return {};
  }
  const prefs = {};
  if (!data || typeof data !== "object") return prefs;
  for (const key of KEYS) if (OPTIONS[key].includes(data[key])) prefs[key] = data[key];
  return prefs;
}

export function nextMotion(checked, systemReduces) {
  if (checked) return systemReduces ? undefined : "off";
  return systemReduces ? "on" : undefined;
}

export const THEME_KEY = "tools-theme";

export function bindThemeToggle(root, toggle, storage) {
  const sync = () => toggle.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
  sync();
  toggle.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      storage().setItem(THEME_KEY, root.dataset.theme);
    } catch {}
    sync();
  });
}

export function motionChecked(prefs, systemReduces) {
  return prefs.motion === "off" || (!prefs.motion && systemReduces);
}
