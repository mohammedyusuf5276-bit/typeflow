/**
 * TypeFlow — Settings View
 * Manages theme override (system/light/dark), highlight palette, typing defaults,
 * sound effects, JSON/CSV export, JSON import, and full data reset.
 */

import { apiDelete, apiPost } from "./analytics.js";

const API_BASE = new URLSearchParams(window.location.search).get("api") || "";

const PREFS_KEY = "typeflow_preferences";

const DEFAULT_PREFS = {
  defaultMode: "60s",
  defaultDifficulty: "All",
  soundEnabled: false,
  highlightPalette: "emerald",
  visualTheme: "classic",
};

export class SettingsManager {
  constructor({ onPrefsChanged, onDataReset, openConfirmDialog, onToast }) {
    this.onPrefsChanged = onPrefsChanged;
    this.onDataReset = onDataReset;
    this.openConfirmDialog = openConfirmDialog;
    this.onToast = onToast;

    this.prefs = this._loadPrefs();
    this._applyHighlightPalette();
    this._applyVisualTheme();
    this._cacheElements();
    this._bindEvents();
    this._syncUI();
  }

  _loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  _savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignore storage quota errors
    }
    this.onPrefsChanged(this.prefs);
  }

  getPrefs() {
    return { ...this.prefs };
  }

  setSoundEnabled(enabled) {
    this.prefs.soundEnabled = Boolean(enabled);
    this._savePrefs();
    this._syncUI();
  }

  _applyHighlightPalette() {
    document.documentElement.dataset.highlight = this.prefs.highlightPalette || "emerald";
  }

  _applyVisualTheme() {
    const theme = ["doomsday", "gta6"].includes(this.prefs.visualTheme) ? this.prefs.visualTheme : "classic";
    document.documentElement.dataset.theme = theme;
  }

  _getThemeState() {
    try {
      const val = localStorage.getItem("color-scheme");
      return val === "light" || val === "dark" ? val : "system";
    } catch {
      return "system";
    }
  }

  _applyThemeChoice(choice) {
    const meta = document.querySelector('meta[name="color-scheme"]');
    try {
      if (choice === "system") {
        localStorage.removeItem("color-scheme");
      } else {
        localStorage.setItem("color-scheme", choice);
      }
    } catch {
      // Continue applying to DOM even if storage blocked
    }
    if (meta) {
      meta.content = choice === "system" ? "light dark" : choice;
    }
    this._syncThemeButtons();
  }

  _cacheElements() {
    this.themeBtns = Array.from(document.querySelectorAll("[data-theme-choice]"));
    this.themeStatusEl = document.getElementById("theme-system-status");
    this.highlightSelect = document.getElementById("set-highlight-palette");
    this.visualThemeSelect = document.getElementById("set-visual-theme");
    this.defaultModeSelect = document.getElementById("set-default-mode");
    this.defaultDiffSelect = document.getElementById("set-default-difficulty");
    this.soundCheckbox = document.getElementById("set-sound-toggle");

    this.exportJsonBtn = document.getElementById("btn-export-json");
    this.exportCsvBtn = document.getElementById("btn-export-csv");
    this.importInput = document.getElementById("import-json-input");
    this.resetAllBtn = document.getElementById("btn-reset-all");
  }

  _bindEvents() {
    this.visualThemeSelect.addEventListener("change", () => {
      this.prefs.visualTheme = this.visualThemeSelect.value;
      this._applyVisualTheme();
      this._savePrefs();
    });
    this.themeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        this._applyThemeChoice(btn.dataset.themeChoice);
      });
    });

    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    mql.addEventListener("change", () => this._syncThemeButtons());

    window.addEventListener("storage", (e) => {
      if (e.key === "color-scheme") {
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta) meta.content = e.newValue || "light dark";
        this._syncThemeButtons();
      }
    });

    this.highlightSelect.addEventListener("change", () => {
      this.prefs.highlightPalette = this.highlightSelect.value;
      this._applyHighlightPalette();
      this._savePrefs();
    });

    this.defaultModeSelect.addEventListener("change", () => {
      this.prefs.defaultMode = this.defaultModeSelect.value;
      this._savePrefs();
    });

    this.defaultDiffSelect.addEventListener("change", () => {
      this.prefs.defaultDifficulty = this.defaultDiffSelect.value;
      this._savePrefs();
    });

    this.soundCheckbox.addEventListener("change", () => {
      this.prefs.soundEnabled = this.soundCheckbox.checked;
      this._savePrefs();
    });

    this.exportJsonBtn.addEventListener("click", () => {
      window.location.href = `${API_BASE}/api/export?format=json`;
      this.onToast("Downloading JSON history export...");
    });

    this.exportCsvBtn.addEventListener("click", () => {
      window.location.href = `${API_BASE}/api/export?format=csv`;
      this.onToast("Downloading CSV history export...");
    });

    this.importInput.addEventListener("change", async () => {
      const file = this.importInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = await apiPost("/api/import", parsed);
        this.onToast(`Imported ${res.imported} attempt(s) (${res.skipped_duplicates} duplicate(s) skipped).`);
        this.onDataReset();
      } catch (err) {
        this.onToast(`Import failed: ${err.message}`, "error");
      } finally {
        this.importInput.value = "";
      }
    });

    this.resetAllBtn.addEventListener("click", async () => {
      const ok = await this.openConfirmDialog({
        title: "Reset all user data?",
        message: "This clears all persisted typing history from Python JSON storage and resets local preferences to defaults.",
        confirmLabel: "Reset Everything",
      });
      if (!ok) return;
      try {
        await apiDelete("/api/attempts");
        try {
          localStorage.removeItem(PREFS_KEY);
          localStorage.removeItem("color-scheme");
        } catch {
          // Ignore
        }
        this.prefs = { ...DEFAULT_PREFS };
        this._applyThemeChoice("system");
        this._applyHighlightPalette();
        this._applyVisualTheme();
        this._syncUI();
        this.onToast("All user data and preferences have been reset.");
        this.onDataReset();
      } catch (err) {
        this.onToast(`Reset failed: ${err.message}`, "error");
      }
    });
  }

  _syncThemeButtons() {
    const active = this._getThemeState();
    const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    this.themeStatusEl.textContent = active === "system"
      ? `Using ${sysDark ? "deep slate" : "warm coastal"} colors from your system setting.`
      : `Using the ${active === "dark" ? "deep slate" : "warm coastal"} palette.`;
    this.themeBtns.forEach((btn) => {
      btn.setAttribute("aria-checked", String(btn.dataset.themeChoice === active));
    });
    const visualTheme = this.prefs.visualTheme || "classic";
    this.themeStatusEl.textContent += ` Visual theme: ${visualTheme === "gta6" ? "GTA VI" : visualTheme === "doomsday" ? "Doomsday" : "Coastal"}.`;
  }

  _syncUI() {
    this._syncThemeButtons();
    this.highlightSelect.value = this.prefs.highlightPalette;
    this.visualThemeSelect.value = this.prefs.visualTheme || "classic";
    this.defaultModeSelect.value = this.prefs.defaultMode;
    this.defaultDiffSelect.value = this.prefs.defaultDifficulty;
    this.soundCheckbox.checked = Boolean(this.prefs.soundEnabled);
  }
}
