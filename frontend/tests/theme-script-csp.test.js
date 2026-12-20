import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildCsp } from "../next.config.mjs";
import { THEME_STORAGE_KEY } from "../hooks/useTheme";

const FRONTEND_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const layoutSource = () =>
  readFileSync(path.join(FRONTEND_ROOT, "app", "layout.js"), "utf8");

const themeScriptPath = path.join(FRONTEND_ROOT, "public", "theme-init.js");
const themeScriptSource = () => readFileSync(themeScriptPath, "utf8");

function resetDocumentTheme() {
  document.documentElement.classList.remove("dark", "light");
  window.localStorage.clear();
}

function mockSystemTheme(prefersDark) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query === "(prefers-color-scheme: dark)" && prefersDark,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function runThemeScript() {
  // The script is a plain browser IIFE, so executing it in the jsdom global
  // reproduces how the browser runs /theme-init.js from <head>.
  new Function(themeScriptSource())();
}

beforeEach(() => {
  resetDocumentTheme();
  mockSystemTheme(false);
});

afterEach(() => {
  vi.restoreAllMocks();
  resetDocumentTheme();
});

describe("theme bootstrap avoids inline scripts under CSP (issue #1151)", () => {
  it("keeps CSP script-src limited to same-origin scripts", () => {
    const csp = buildCsp();
    const scriptSrc = csp.match(/script-src([^;]*)/);

    expect(scriptSrc).not.toBeNull();
    expect(scriptSrc[1]).toContain("'self'");
    expect(scriptSrc[1]).not.toContain("'unsafe-inline'");
    expect(scriptSrc[1]).not.toContain("'unsafe-eval'");
  });

  it("does not inject an inline script from the root layout", () => {
    const source = layoutSource();

    expect(source).not.toContain("dangerouslySetInnerHTML");
    expect(source).toMatch(/<script\s+src=\{themeInitSrc\}/);
    expect(source).toContain("/theme-init.js");
  });

  it("ships the same-origin theme script under public/", () => {
    expect(existsSync(themeScriptPath)).toBe(true);
    expect(themeScriptSource()).toContain("stellarhunts.theme");
  });

  it("uses the same storage key as useTheme()", () => {
    expect(themeScriptSource()).toContain(`"${THEME_STORAGE_KEY}"`);
  });

  describe("theme resolution", () => {
    it("applies a persisted dark preference regardless of the system theme", () => {
      mockSystemTheme(false);
      window.localStorage.setItem(THEME_STORAGE_KEY, "dark");

      runThemeScript();

      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(document.documentElement.classList.contains("light")).toBe(false);
    });

    it("applies a persisted light preference regardless of the system theme", () => {
      mockSystemTheme(true);
      window.localStorage.setItem(THEME_STORAGE_KEY, "light");

      runThemeScript();

      expect(document.documentElement.classList.contains("light")).toBe(true);
      expect(document.documentElement.classList.contains("dark")).toBe(false);
    });

    it("falls back to the system preference when nothing is persisted", () => {
      mockSystemTheme(true);

      runThemeScript();

      expect(document.documentElement.classList.contains("dark")).toBe(true);
    });

    it("treats an unknown stored value as unset and uses the system preference", () => {
      mockSystemTheme(false);
      window.localStorage.setItem(THEME_STORAGE_KEY, "sepia");

      runThemeScript();

      expect(document.documentElement.classList.contains("light")).toBe(true);
      expect(document.documentElement.classList.contains("dark")).toBe(false);
    });

    it("does not throw when localStorage is unavailable", () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("storage blocked");
      });

      expect(() => runThemeScript()).not.toThrow();
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(document.documentElement.classList.contains("light")).toBe(false);
    });

    it("does not throw when matchMedia is unavailable", () => {
      window.matchMedia = undefined;

      expect(() => runThemeScript()).not.toThrow();
    });
  });
});
