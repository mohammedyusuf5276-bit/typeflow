/**
 * TypeFlow — Personalized Practice View
 * Renders adaptive drill recommendations, custom weak-key passage generator,
 * and beginner-to-advanced progression curriculum.
 */

import { apiGet, apiPost, escapeHtml } from "./analytics.js";
import { makeLocalDrill } from "./local-drills.js";

export class PersonalizedPracticeView {
  constructor({ onStartTest, onStartDaily, onToast }) {
    this.onStartTest = onStartTest;
    this.onStartDaily = onStartDaily;
    this.onToast = onToast;

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.focusSelect = document.getElementById("gen-focus-mode");
    this.charsInput = document.getElementById("gen-target-chars");
    this.generateBtn = document.getElementById("gen-launch-btn");
    this.modulesEl = document.getElementById("personalized-modules");
    this.curriculumEl = document.getElementById("personalized-curriculum");
  }

  _bindEvents() {
    this.generateBtn.addEventListener("click", async () => {
      const raw = this.charsInput.value;
      const chars = raw
        .split(/[\s,]+/)
        .map((c) => c.trim())
        .filter((c) => c.length === 1);

      try {
        const res = await apiPost("/api/practice/generate", {
          weak_chars: chars,
          focus_mode: this.focusSelect.value,
          word_count: 42,
        });
        this.onStartTest({ mode: "passage", passage: res.passage });
      } catch (err) {
        this.onToast("Using an offline practice passage; the Python API is unavailable.");
        this.onStartTest({ mode: "passage", passage: makeLocalDrill({ weakChars: chars, focusMode: this.focusSelect.value, wordCount: 42 }).passage });
      }
    });
  }

  async render() {
    let data;
    try {
      data = await apiGet("/api/recommendations");
    } catch {
      this._renderModules([], null);
      this._renderCurriculum([
        { level: "Beginner", title: "Build a steady rhythm", target: "Practice common words with relaxed accuracy.", unlocked: true },
        { level: "Intermediate", title: "Improve consistency", target: "Keep a stable pace across longer passages.", unlocked: true },
        { level: "Advanced", title: "Refine your speed", target: "Stay precise through challenging text.", unlocked: true },
      ]);
      return;
    }

    if (data.weak_characters && data.weak_characters.length > 0 && !this.charsInput.value.trim()) {
      this.charsInput.value = data.weak_characters.join(", ");
    }

    this._renderModules(data.modules || [], data.daily_challenge);
    this._renderCurriculum(data.curriculum || []);
  }

  _renderModules(modules, daily) {
    const cards = [];

    if (daily && daily.passage) {
      cards.push(`
        <article class="card module-card">
          <div>
            <span class="badge ${daily.completed_today ? "badge-success" : "badge-amber"}" style="margin-bottom:8px;">
              ${daily.completed_today ? `Completed Today (${daily.today_attempt?.net_wpm ?? 0} WPM)` : "Daily Challenge"}
            </span>
            <h3 class="card-title">${escapeHtml(daily.passage.title)}</h3>
            <p class="card-subtitle">${escapeHtml(daily.passage.category)} · ${escapeHtml(daily.passage.difficulty)}</p>
          </div>
          <div class="module-reason">Daily deterministic challenge for ${escapeHtml(daily.date)}</div>
          <button type="button" class="btn btn-secondary" data-launch-daily="true">
            ${daily.completed_today ? "Retry Daily Challenge" : "Start Daily Challenge"}
          </button>
        </article>`);
    }

    modules.forEach((mod, idx) => {
      cards.push(`
        <article class="card module-card">
          <div>
            <span class="badge badge-accent" style="margin-bottom:8px;">${escapeHtml(mod.type.replace("_", " "))}</span>
            <h3 class="card-title">${escapeHtml(mod.title)}</h3>
            <p class="card-subtitle">${escapeHtml(mod.description)}</p>
          </div>
          <div class="module-reason">${escapeHtml(mod.reason)}</div>
          <button type="button" class="btn btn-primary" data-mod-idx="${idx}">${escapeHtml(mod.action_label)}</button>
        </article>`);
    });

    this.modulesEl.innerHTML = cards.join("");

    const dailyBtn = this.modulesEl.querySelector("[data-launch-daily]");
    if (dailyBtn) {
      dailyBtn.addEventListener("click", () => this.onStartDaily());
    }

    this.modulesEl.querySelectorAll("[data-mod-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mod = modules[Number(btn.dataset.modIdx)];
        if (!mod) return;
        this.onStartTest({
          mode: mod.config?.mode || "60s",
          category: mod.config?.category,
          difficulty: mod.config?.difficulty,
          passage: mod.passage || null,
        });
      });
    });
  }

  _renderCurriculum(curriculum) {
    this.curriculumEl.innerHTML = curriculum
      .map((tier) => {
        const statusBadge = tier.completed
          ? '<span class="badge badge-success">Completed</span>'
          : tier.unlocked
            ? '<span class="badge badge-accent">Ready</span>'
            : '<span class="badge badge-neutral">Locked</span>';
        return `
          <article class="card curriculum-card">
            <div class="card-header" style="margin-bottom:4px;">
              <span class="eyebrow" style="margin:0;">${escapeHtml(tier.level)}</span>
              ${statusBadge}
            </div>
            <h3 class="card-title">${escapeHtml(tier.title)}</h3>
            <p class="card-subtitle">${escapeHtml(tier.target)}</p>
            <button type="button" class="btn btn-secondary btn-sm" data-tier-level="${escapeHtml(tier.level)}" ${tier.unlocked ? "" : "disabled"}>
              Practice ${escapeHtml(tier.level)}
            </button>
          </article>`;
      })
      .join("");

    this.curriculumEl.querySelectorAll("[data-tier-level]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.onStartTest({ mode: "60s", difficulty: btn.dataset.tierLevel, category: "All" });
      });
    });
  }
}
