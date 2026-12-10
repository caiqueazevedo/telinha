import {
  KEYS,
  LEGACY_KEY,
  STORAGE_KEY,
  bindThemeToggle,
  motionChecked,
  nextMotion,
  parsePrefs,
} from "./a11y-prefs.js";

const VLIBRAS_APP = "https://vlibras.gov.br/app";

const read = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
};

const readingGuide = () => {
  const bar = document.createElement("div");
  bar.className = "reading-guide";
  bar.setAttribute("aria-hidden", "true");
  const moveTo = (y) => bar.style.setProperty("--guide-y", `${y}px`);
  const onPointer = (e) => moveTo(e.clientY);
  const onFocus = (e) => {
    const rect = e.target.getBoundingClientRect?.();
    if (rect) moveTo(rect.top + rect.height / 2);
  };
  return (on) => {
    if (on === bar.isConnected) return;
    if (on) {
      moveTo(window.innerHeight / 3);
      document.body.append(bar);
      document.addEventListener("pointermove", onPointer, { passive: true });
      document.addEventListener("focusin", onFocus);
    } else {
      bar.remove();
      document.removeEventListener("pointermove", onPointer);
      document.removeEventListener("focusin", onFocus);
    }
  };
};

const vlibras = () => {
  let enabled = false;
  let script = null;
  let before = new Set();
  let parked = [];
  const nodes = () => [...document.head.children, ...document.body.children];
  const ours = (node) => node.matches?.(".reading-guide");
  const park = () => {
    parked = nodes()
      .filter((node) => !before.has(node) && !ours(node))
      .map((node) => [node.parentNode, node]);
    for (const [, node] of parked) node.remove();
  };
  const start = () => {
    script.onload = null;
    script.onerror = null;
    new window.VLibras.Widget(VLIBRAS_APP);
    if (!enabled) park();
  };
  return (on) => {
    if (on === enabled) return;
    enabled = on;
    if (script?.onload) return;
    if (!on) return park();
    before = new Set(nodes());
    if (script) {
      for (const [parent, node] of parked) parent.append(node);
      parked = [];
      return;
    }
    const box = document.createElement("div");
    box.setAttribute("vw", "");
    box.className = "enabled";
    box.innerHTML =
      '<div vw-access-button class="active"></div><div vw-plugin-wrapper><div class="vw-plugin-top-wrapper"></div></div>';
    document.body.append(box);
    script = document.createElement("script");
    script.src = `${VLIBRAS_APP}/vlibras-plugin.js`;
    script.onload = start;
    script.onerror = () => {
      box.remove();
      script.remove();
      script = null;
    };
    document.body.append(script);
  };
};

const root = document.documentElement;
const systemReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
const guide = readingGuide();
const libras = vlibras();
let prefs = parsePrefs(read());

const save = () => {
  try {
    if (Object.keys(prefs).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    else localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    return;
  }
};

const apply = () => {
  for (const key of KEYS) {
    if (prefs[key]) root.dataset[key] = prefs[key];
    else delete root.dataset[key];
  }
  guide(prefs.guide === "on");
  libras(prefs.libras === "on" && root.lang === "pt-BR");
};

apply();

const themeToggle = document.querySelector("[data-theme-toggle]");
if (themeToggle) bindThemeToggle(root, themeToggle, () => localStorage);

const dialog = document.querySelector("[data-a11y]");
const form = document.querySelector("[data-a11y-form]");
const open = document.querySelector("[data-a11y-open]");

if (dialog && form && open) {
  const inputs = form.querySelectorAll("input");

  const fill = () => {
    for (const input of inputs) {
      const key = input.name;
      if (key === "motion") input.checked = motionChecked(prefs, systemReduce.matches);
      else if (input.type === "radio") input.checked = (prefs[key] || "100") === input.value;
      else input.checked = prefs[key] === input.value;
    }
  };

  form.addEventListener("change", (e) => {
    const input = e.target;
    const key = input.name;
    const value =
      key === "motion"
        ? nextMotion(input.checked, systemReduce.matches)
        : input.checked
          ? input.value
          : undefined;
    prefs = parsePrefs(JSON.stringify({ ...prefs, [key]: value }));
    apply();
    save();
  });

  form.querySelector("[data-a11y-reset]").addEventListener("click", () => {
    prefs = {};
    apply();
    save();
    fill();
  });

  open.addEventListener("click", () => {
    fill();
    dialog.showModal();
  });
}
