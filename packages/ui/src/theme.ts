export const THEME_KEY = "gp-theme";

export function pageDefault(): "light" | "dark" {
  return document.documentElement.getAttribute("data-theme-default") === "dark" ? "dark" : "light";
}

export function resolveTheme(): "light" | "dark" {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    stored = null;
  }
  if (stored === "light" || stored === "dark") return stored;
  if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  return pageDefault();
}

export function applyTheme(theme: "light" | "dark"): void {
  document.documentElement.setAttribute("data-theme", theme);
}

export function initTheme(): void {
  applyTheme(resolveTheme());
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", () => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_KEY);
    } catch {
      stored = null;
    }
    if (stored === "light" || stored === "dark") return;
    applyTheme(resolveTheme());
    document.querySelectorAll<HTMLButtonElement>(".theme-toggle").forEach((button) => paintToggle(button));
  });
}

export function themeToggle(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-ghost btn-sm theme-toggle";
  paintToggle(button);
  button.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* The toggle still applies for this view. */
    }
    applyTheme(next);
    document.querySelectorAll<HTMLButtonElement>(".theme-toggle").forEach((node) => paintToggle(node));
  });
  return button;
}

function paintToggle(button: HTMLButtonElement): void {
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  button.textContent = dark ? "Light" : "Dark";
  button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
}
