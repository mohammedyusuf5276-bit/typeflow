/**
 * TypeFlow — Main Application Controller & SPA Router
 */

import { apiGet } from "./analytics.js";
import { DashboardView } from "./dashboard.js";
import { ErrorsView } from "./errors.js";
import { HistoryView } from "./history.js";
import { PersonalizedPracticeView } from "./practice.js";
import { ResultsView } from "./results.js";
import { SettingsManager } from "./settings.js";
import { TypingEngine } from "./typing-engine.js";

const ROUTE_META = {
  dashboard: { sectionId: "view-dashboard", title: "Dashboard | TypeFlow", headingId: "dashboard-heading" },
  practice: { sectionId: "view-practice", title: "Typing Test | TypeFlow", headingId: "practice-heading" },
  results: { sectionId: "view-results", title: "Latest Results | TypeFlow", headingId: "results-heading" },
  errors: { sectionId: "view-errors", title: "Error Analytics | TypeFlow", headingId: "errors-heading" },
  history: { sectionId: "view-history", title: "Typing History | TypeFlow", headingId: "history-heading" },
  personalized: { sectionId: "view-personalized", title: "Personalized Practice | TypeFlow", headingId: "personalized-heading" },
  settings: { sectionId: "view-settings", title: "Settings | TypeFlow", headingId: "settings-heading" },
};

class TypeFlowApp {
  constructor() {
    this.currentRoute = "dashboard";
    this.toastRegion = document.getElementById("toast-region");
    this.confirmDialog = document.getElementById("confirm-dialog");
    this.confirmTitle = document.getElementById("confirm-dialog-title");
    this.confirmMsg = document.getElementById("confirm-dialog-message");
    this.confirmSubmit = document.getElementById("confirm-dialog-submit");

    this.mobileMenuBtn = document.getElementById("mobile-menu-btn");
    this.sidebarCollapseBtn = document.getElementById("sidebar-collapse-btn");
    this.primaryNav = document.getElementById("primary-nav");
    this.backendStatusEl = document.getElementById("backend-status");

    this.sidebarUsername = document.getElementById("sidebar-username");
    this.editNameBtn = document.getElementById("btn-edit-name");
  }

  showToast(message, variant = "info") {
    const el = document.createElement("div");
    el.className = `toast ${variant === "error" ? "toast-error" : ""}`;
    el.textContent = message;
    this.toastRegion.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 3400);
  }

  openConfirmDialog({ title, message, confirmLabel = "Confirm" }) {
    return new Promise((resolve) => {
      this.confirmTitle.textContent = title;
      this.confirmMsg.textContent = message;
      this.confirmSubmit.textContent = confirmLabel;
      this.confirmDialog.returnValue = "";

      const onClose = () => {
        const result = this.confirmDialog.returnValue === "confirm";
        this.confirmDialog.returnValue = "";
        this.confirmDialog.removeEventListener("close", onClose);
        resolve(result);
      };

      this.confirmDialog.addEventListener("close", onClose);
      this.confirmDialog.showModal();
    });
  }

  async init() {
    const intro = document.getElementById("brand-intro");
    window.setTimeout(() => {
      const introLogo = intro?.querySelector("img");
      const sidebarLogo = document.querySelector(".brand-wordmark");
      if (!intro || !introLogo || !sidebarLogo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        intro?.classList.add("is-dismissed");
        return;
      }

      const from = introLogo.getBoundingClientRect();
      const to = sidebarLogo.getBoundingClientRect();
      if (!from.width || !from.height || !to.width || !to.height) {
        intro.classList.add("is-dismissed");
        return;
      }

      const travelingLogo = introLogo.cloneNode();
      travelingLogo.removeAttribute("class");
      travelingLogo.setAttribute("aria-hidden", "true");
      travelingLogo.style.cssText = `position:fixed;z-index:1001;left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;margin:0;object-fit:cover;border-radius:12px;opacity:1;transform-origin:top left;box-shadow:0 20px 70px rgba(0,0,0,.25);pointer-events:none;`;
      introLogo.style.opacity = "0";
      sidebarLogo.style.opacity = "0";
      document.body.appendChild(travelingLogo);

      const dx = to.left - from.left;
      const dy = to.top - from.top;
      const sx = to.width / from.width;
      const sy = to.height / from.height;
      const motion = travelingLogo.animate([
        { transform: "translate(0, 0) scale(1, 1)", borderRadius: "12px", boxShadow: "0 20px 70px rgba(0,0,0,.25)" },
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, borderRadius: "6px", boxShadow: "0 3px 12px rgba(0,0,0,.12)" },
      ], { duration: 700, easing: "cubic-bezier(.22,.75,.25,1)", fill: "forwards" });
      motion.onfinish = () => {
        travelingLogo.remove();
        sidebarLogo.style.opacity = "";
        intro.classList.add("is-dismissed");
      };
    }, 1550);
    // Support dialog closedby="any" fallback on older Safari
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener("pointerup", (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }

    this.settings = new SettingsManager({
      onPrefsChanged: () => this.typingEngine?.syncSettingsUI(),
      onDataReset: () => {
        this.resultsView.currentAttempt = null;
        this.navigate(this.currentRoute, false);
      },
      openConfirmDialog: (opts) => this.openConfirmDialog(opts),
      onToast: (msg, v) => this.showToast(msg, v),
    });

    this.typingEngine = new TypingEngine({
      getSettings: () => this.settings.getPrefs(),
      updateSoundSetting: (enabled) => this.settings.setSoundEnabled(enabled),
      onToast: (msg, v) => this.showToast(msg, v),
      onTestSaved: async (response) => {
        this.showToast("Session saved to Python backend.");
        await this.navigate("results", false);
        await this.resultsView.renderFromResponse(response);
      },
      onTestCompleted: async (attempt) => {
        await this.navigate("results", false);
        await this.resultsView.renderLocalAttempt(attempt);
      },
    });

    this.dashboardView = new DashboardView({
      onNavigate: (r) => this.navigate(r),
      onStartTest: (cfg) => this.startPractice(cfg),
      onStartDaily: () => this.startDailyChallenge(),
      onInspectAttempt: (id) => this.inspectAttempt(id),
    });

    this.resultsView = new ResultsView({
      onStartTest: (cfg) => this.startPractice(cfg),
      onNavigate: (r) => this.navigate(r),
      onToast: (msg, v) => this.showToast(msg, v),
    });

    this.errorsView = new ErrorsView({
      onStartTest: (cfg) => this.startPractice(cfg),
      onToast: (msg, v) => this.showToast(msg, v),
    });

    this.historyView = new HistoryView({
      onInspectAttempt: (id) => this.inspectAttempt(id),
      onStartTest: (cfg) => this.startPractice(cfg),
      openConfirmDialog: (opts) => this.openConfirmDialog(opts),
      onToast: (msg, v) => this.showToast(msg, v),
    });

    this.practiceLabView = new PersonalizedPracticeView({
      onStartTest: (cfg) => this.startPractice(cfg),
      onStartDaily: () => this.startDailyChallenge(),
      onToast: (msg, v) => this.showToast(msg, v),
    });

    this._loadUserName();
    this._bindUserName();
    this._bindNavigation();
    await this._checkBackendHealth();
    await this.typingEngine.init();
    await this.navigate("practice", true);
    await this.typingEngine.startConfiguredSession({
      mode: this.settings.getPrefs().defaultMode || "60s",
      category: "All",
      difficulty: this.settings.getPrefs().defaultDifficulty || "All",
    });
  }

  _loadUserName() {
    try {
      const name = localStorage.getItem("typeflow_user_name") || "";
      this.sidebarUsername.textContent = name || "Your profile";
      this.dashboardView.userName = name;
    } catch {
      this.sidebarUsername.textContent = "Your profile";
    }
  }

  _bindUserName() {
    this.editNameBtn.addEventListener("click", () => {
      const current = this.sidebarUsername.textContent === "Your profile" ? "" : this.sidebarUsername.textContent;
      const name = window.prompt("What should TypeFlow call you?", current);
      if (name === null) return;
      const cleanName = name.trim().slice(0, 40);
      try {
        if (cleanName) localStorage.setItem("typeflow_user_name", cleanName);
        else localStorage.removeItem("typeflow_user_name");
      } catch {
        // Keep the name for this page session if storage is unavailable.
      }
      this.sidebarUsername.textContent = cleanName || "Your profile";
      this.dashboardView.userName = cleanName;
      this.dashboardView._setGreeting();
    });
  }

  _bindNavigation() {
    document.querySelectorAll("[data-route]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        const route = el.dataset.route;
        if (route) {
          this.navigate(route);
        }
      });
    });

    this.mobileMenuBtn.addEventListener("click", () => {
      const open = this.primaryNav.classList.toggle("is-open");
      this.mobileMenuBtn.setAttribute("aria-expanded", String(open));
    });

    this.sidebarCollapseBtn.addEventListener("click", () => {
      const collapsed = document.body.classList.toggle("sidebar-collapsed");
      this.sidebarCollapseBtn.setAttribute("aria-expanded", String(!collapsed));
      this.sidebarCollapseBtn.setAttribute("aria-label", collapsed ? "Show sidebar" : "Collapse sidebar");
      this.sidebarCollapseBtn.textContent = collapsed ? "⇥" : "⇤";
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !document.body.classList.contains("sidebar-collapsed") && !this.primaryNav.classList.contains("is-open")) {
        document.body.classList.add("sidebar-collapsed");
        this.sidebarCollapseBtn.setAttribute("aria-expanded", "false");
      }
    });

    window.addEventListener("hashchange", () => {
      const route = window.location.hash.replace("#", "").trim();
      if (ROUTE_META[route] && route !== this.currentRoute) {
        this.navigate(route, false);
      }
    });
  }

  async _checkBackendHealth() {
    try {
      await apiGet("/api/health");
      this.backendStatusEl.classList.remove("is-offline");
    } catch {
      this.backendStatusEl.classList.add("is-offline");
      const lbl = this.backendStatusEl.querySelector(".status-label");
      if (lbl) lbl.textContent = "Backend unreachable";
    }
  }

  async navigate(route, pushHash = true) {
    const meta = ROUTE_META[route] || ROUTE_META.dashboard;
    const resolvedRoute = ROUTE_META[route] ? route : "dashboard";
    this.currentRoute = resolvedRoute;

    if (pushHash && window.location.hash !== `#${resolvedRoute}`) {
      window.location.hash = resolvedRoute;
    }

    // Close mobile nav on selection
    this.primaryNav.classList.remove("is-open");
    this.mobileMenuBtn.setAttribute("aria-expanded", "false");

    // Leave typing active mode if navigating away
    if (resolvedRoute !== "practice") {
      document.body.classList.remove("is-typing-active");
    }

    // Toggle visible view section
    Object.entries(ROUTE_META).forEach(([key, info]) => {
      const section = document.getElementById(info.sectionId);
      if (section) section.hidden = key !== resolvedRoute;
    });

    // Update nav aria-current
    document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
      if (btn.dataset.route === resolvedRoute) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    document.title = meta.title;

    // Render target view from Python backend
    try {
      if (resolvedRoute === "dashboard") await this.dashboardView.render();
      else if (resolvedRoute === "practice") {
        this.typingEngine.focusInput();
        requestAnimationFrame(() => this.typingEngine._updateCaret());
      } else if (resolvedRoute === "results") await this.resultsView.renderLatest();
      else if (resolvedRoute === "errors") await this.errorsView.render();
      else if (resolvedRoute === "history") await this.historyView.render();
      else if (resolvedRoute === "personalized") await this.practiceLabView.render();
    } catch (err) {
      this.showToast(`Error loading view: ${err.message}`, "error");
    }
  }

  async startPractice({ mode, category, difficulty, passage = null, passageId = null, isDaily = false }) {
    let targetPassage = passage;
    if (!targetPassage && passageId) {
      targetPassage = this.typingEngine.passages.find((p) => p.id === passageId) || null;
    }
    await this.navigate("practice");
    await this.typingEngine.startConfiguredSession({
      mode: mode || this.settings.getPrefs().defaultMode,
      category: category || "All",
      difficulty: difficulty || this.settings.getPrefs().defaultDifficulty,
      passage: targetPassage,
      isDaily,
    });
  }

  async startDailyChallenge() {
    let passage;
    try {
      const daily = await apiGet("/api/daily-challenge");
      passage = daily?.passage;
    } catch {
      passage = null;
    }
    if (!passage) {
      const pool = this.typingEngine.passages;
      if (!pool.length) {
        this.showToast("No daily passage is available yet. Start the Python API or reload the app.", "error");
        return;
      }
      const dayIndex = Math.floor(Date.now() / 86400000) % pool.length;
      passage = pool[dayIndex];
      this.showToast("Using today's local challenge. Connect the Python API to record it in analytics.");
    }
    await this.startPractice({ mode: "60s", passage, category: passage.category, difficulty: passage.difficulty, isDaily: true });
  }

  async inspectAttempt(attemptId) {
    await this.navigate("results");
    await this.resultsView.renderById(attemptId);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const app = new TypeFlowApp();
  app.init();
});
