import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  ACCENT_STORAGE_KEY,
  applyAccentToDocument,
  DEFAULT_ACCENT,
  normalizeHexColor,
} from "@/lib/accent";

export type Theme = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

const STORAGE_KEY = "mcsky-theme";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  accentColor: string;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setAccentColor: (hex: string) => void;
  resetAccentColor: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isTheme(value: string | null): value is Theme {
  return value === "dark" || value === "light" || value === "system";
}

function readStoredTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isTheme(stored) ? stored : "dark";
  } catch {
    return "dark";
  }
}

function readStoredAccent(): string {
  try {
    const stored = window.localStorage.getItem(ACCENT_STORAGE_KEY);
    return (stored && normalizeHexColor(stored)) || DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

function readSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "dark";
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function applyTheme(resolved: ResolvedTheme): void {
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [theme, setThemeState] = useState<Theme>(readStoredTheme);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(readSystemTheme);
  const [accentColor, setAccentColorState] = useState<string>(readStoredAccent);

  const resolvedTheme: ResolvedTheme = theme === "system" ? systemTheme : theme;

  useEffect(() => {
    applyTheme(resolvedTheme);
    applyAccentToDocument(accentColor, resolvedTheme);
  }, [resolvedTheme, accentColor]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const handleChange = (event: MediaQueryListEvent): void => {
      setSystemTheme(event.matches ? "light" : "dark");
    };
    media.addEventListener("change", handleChange);
    return () => {
      media.removeEventListener("change", handleChange);
    };
  }, []);

  const setTheme = useCallback((next: Theme): void => {
    setThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 忽略存储异常
    }
  }, []);

  const toggleTheme = useCallback((): void => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const setAccentColor = useCallback((hex: string): void => {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return;
    setAccentColorState(normalized);
    try {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, normalized);
    } catch {
      // 忽略存储异常
    }
  }, []);

  const resetAccentColor = useCallback((): void => {
    setAccentColorState(DEFAULT_ACCENT);
    try {
      window.localStorage.removeItem(ACCENT_STORAGE_KEY);
    } catch {
      // 忽略存储异常
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      accentColor,
      setTheme,
      toggleTheme,
      setAccentColor,
      resetAccentColor,
    }),
    [
      theme,
      resolvedTheme,
      accentColor,
      setTheme,
      toggleTheme,
      setAccentColor,
      resetAccentColor,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme 必须在 ThemeProvider 内使用");
  }
  return context;
}
