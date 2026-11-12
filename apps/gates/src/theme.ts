export type Theme = "light" | "dark";

export const THEME_KEY = "gates-theme";

export function resolveTheme(stored: string | null, prefersDark: boolean): Theme {
  if (stored === "light" || stored === "dark") return stored;
  return prefersDark ? "dark" : "light";
}

export function toggleTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

export function themeButtonText(theme: Theme): string {
  return theme === "dark" ? "Light" : "Dark";
}

export function themeButtonLabel(theme: Theme): string {
  return theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
}

export function paintThemeButton(options: {
  button: HTMLButtonElement;
  doc: Document;
  storage: Storage;
  prefersDark: () => boolean;
}): void {
  const theme = resolveTheme(readKey(options.storage), options.prefersDark());
  options.doc.documentElement.setAttribute("data-theme", theme);
  options.button.textContent = themeButtonText(theme);
  options.button.setAttribute("aria-label", themeButtonLabel(theme));
  options.button.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
}

export function bindThemeButton(options: {
  button: HTMLButtonElement;
  doc: Document;
  storage: Storage;
  prefersDark: () => boolean;
}): void {
  paintThemeButton(options);
  options.button.addEventListener("click", () => {
    const next = toggleTheme(resolveTheme(readKey(options.storage), options.prefersDark()));
    try {
      options.storage.setItem(THEME_KEY, next);
    } catch {
      /* The theme still changes for this view. */
    }
    paintThemeButton(options);
  });
}

function readKey(storage: Storage): string | null {
  try {
    return storage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}
