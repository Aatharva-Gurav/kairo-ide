import { describe, it, expect } from "vitest";
import {
  THEME_LIST,
  migrateLegacyTheme,
  isDarkTheme,
  resolveTheme,
} from "./index";

describe("Theme System & Registry", () => {
  it("defines complete and valid semantic tokens for every theme", () => {
    for (const theme of THEME_LIST) {
      expect(theme.name).toBeTruthy();
      expect(theme.description).toBeTruthy();
      expect(theme.category).toMatch(/^(dark|light)$/);

      const c = theme.colors;
      expect(c.background).toBeTruthy();
      expect(c.foreground).toBeTruthy();
      expect(c.card).toBeTruthy();
      expect(c.popover).toBeTruthy();
      expect(c.primary).toBeTruthy();
      expect(c.primaryForeground).toBeTruthy();
      expect(c.secondary).toBeTruthy();
      expect(c.muted).toBeTruthy();
      expect(c.accent).toBeTruthy();
      expect(c.border).toBeTruthy();
      expect(c.input).toBeTruthy();
      expect(c.ring).toBeTruthy();
      expect(c.sidebar).toBeTruthy();
      expect(c.sidebarBorder).toBeTruthy();
      expect(c.success).toBeTruthy();
      expect(c.warning).toBeTruthy();
      expect(c.destructive).toBeTruthy();
    }
  });

  it("defines valid Monaco editor configurations for every theme", () => {
    for (const theme of THEME_LIST) {
      const m = theme.monaco;
      expect(["vs", "vs-dark", "hc-black", "hc-light"]).toContain(m.base);
      expect(m.rules.length).toBeGreaterThan(0);
      expect(m.colors["editor.background"]).toBeTruthy();
      expect(m.colors["editor.foreground"]).toBeTruthy();
      expect(m.colors["editor.selectionBackground"]).toBeTruthy();
      expect(m.colors["editorCursor.foreground"]).toBeTruthy();
    }
  });

  describe("migrateLegacyTheme", () => {
    it("safely migrates legacy and removed theme IDs to supported equivalents", () => {
      expect(migrateLegacyTheme("dark")).toBe("dark-modern");
      expect(migrateLegacyTheme("github-dark")).toBe("dark-modern");
      expect(migrateLegacyTheme("light")).toBe("light-modern");
      expect(migrateLegacyTheme("vs-dark")).toBe("vs-dark");
      expect(migrateLegacyTheme("vs-light")).toBe("vs-light");
      expect(migrateLegacyTheme("one-dark-pro")).toBe("dark-modern");
      expect(migrateLegacyTheme("dracula")).toBe("dark-modern");
      expect(migrateLegacyTheme("tokyo-night")).toBe("dark-modern");
      expect(migrateLegacyTheme("monokai")).toBe("dark-modern");
      expect(migrateLegacyTheme("midnight-blue")).toBe("midnight-blue");
      expect(migrateLegacyTheme("graphite-pro")).toBe("graphite-pro");
      expect(migrateLegacyTheme("obsidian-emerald")).toBe("obsidian-emerald");
      expect(migrateLegacyTheme("deep-amethyst")).toBe("deep-amethyst");
      expect(migrateLegacyTheme("graphite")).toBe("dark-modern");
      expect(migrateLegacyTheme("forest-dark")).toBe("dark-modern");
      expect(migrateLegacyTheme("arctic-blue")).toBe("light-modern");
      expect(migrateLegacyTheme("mint-light")).toBe("light-modern");
    });

    it("preserves modern theme IDs and handles case variations", () => {
      expect(migrateLegacyTheme("dark-modern")).toBe("dark-modern");
      expect(migrateLegacyTheme("Dark-Modern")).toBe("dark-modern");
      expect(migrateLegacyTheme("DARK-PLUS")).toBe("dark-plus");
      expect(migrateLegacyTheme("hc-dark")).toBe("hc-dark");
      expect(migrateLegacyTheme("warm-sand")).toBe("warm-sand");
      expect(migrateLegacyTheme("system")).toBe("system");
      expect(migrateLegacyTheme("SYSTEM")).toBe("system");
      expect(migrateLegacyTheme("Dracula")).toBe("dark-modern");
    });

    it("safely handles null, undefined, and corrupt strings", () => {
      expect(migrateLegacyTheme(null)).toBe("dark-modern");
      expect(migrateLegacyTheme(undefined)).toBe("dark-modern");
      expect(migrateLegacyTheme("unknown-theme-xyz")).toBe("dark-modern");
      expect(migrateLegacyTheme("random-light-theme")).toBe("light-modern");
    });
  });

  describe("isDarkTheme", () => {
    it("correctly identifies dark vs light themes", () => {
      expect(isDarkTheme("dark-modern")).toBe(true);
      expect(isDarkTheme("dark-plus")).toBe(true);
      expect(isDarkTheme("vs-dark")).toBe(true);
      expect(isDarkTheme("hc-dark")).toBe(true);
      expect(isDarkTheme("graphite-pro")).toBe(true);
      expect(isDarkTheme("midnight-blue")).toBe(true);
      expect(isDarkTheme("obsidian-emerald")).toBe(true);
      expect(isDarkTheme("deep-amethyst")).toBe(true);

      expect(isDarkTheme("light-modern")).toBe(false);
      expect(isDarkTheme("light-plus")).toBe(false);
      expect(isDarkTheme("vs-light")).toBe(false);
      expect(isDarkTheme("hc-light")).toBe(false);
      expect(isDarkTheme("warm-sand")).toBe(false);
    });

    it("correctly identifies legacy themes", () => {
      expect(isDarkTheme("dracula")).toBe(true);
      expect(isDarkTheme("one-dark-pro")).toBe(true);
      expect(isDarkTheme("tokyo-night")).toBe(true);
      expect(isDarkTheme("monokai")).toBe(true);
      expect(isDarkTheme("light")).toBe(false);
    });
  });

  describe("resolveTheme", () => {
    it("resolves dark-modern when requested", () => {
      const def = resolveTheme("dark-modern");
      expect(def.id).toBe("dark-modern");
      expect(def.colors.background).toBe("#181818");
    });

    it("resolves system mode based on prefersDark parameter", () => {
      const darkDef = resolveTheme("system", true);
      expect(darkDef.id).toBe("dark-modern");

      const lightDef = resolveTheme("system", false);
      expect(lightDef.id).toBe("light-modern");
    });
  });

  describe("WCAG Contrast Validation", () => {
    function hexToRgb(hex: string): [number, number, number] {
      const clean = hex.replace("#", "");
      const num = parseInt(clean, 16);
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }

    function relativeLuminance(hex: string): number {
      const [r, g, b] = hexToRgb(hex).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function contrastRatio(fg: string, bg: string): number {
      const l1 = relativeLuminance(fg);
      const l2 = relativeLuminance(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    it("meets >= 4.5:1 primary text contrast and >= 3.5:1 muted text contrast on all 4 premium dark themes", () => {
      const premiumIds = ["graphite-pro", "midnight-blue", "obsidian-emerald", "deep-amethyst"];
      for (const id of premiumIds) {
        const theme = resolveTheme(id);
        const c = theme.colors;
        expect(contrastRatio(c.foreground, c.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.foreground, c.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.foreground, c.popover)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.sidebarForeground, c.sidebar)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(c.mutedForeground, c.background)).toBeGreaterThanOrEqual(3.5);
        expect(contrastRatio(c.primaryForeground, c.primary)).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
});

