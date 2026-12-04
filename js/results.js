/**
 * TypeFlow — Typing Results Dashboard View
 * Renders Monkeytype-style hero metrics, PB/previous comparisons,
 * 4 vanilla SVG charts, and weak-area practice triggers.
 */

import { apiGet, apiPost, charDisplayLabel, escapeHtml, formatDuration } from "./analytics.js";
import { makeLocalDrill } from "./local-drills.js";
import {
  renderAccuracyProgressionChart,
  renderHistoricalPerformanceChart,
  renderSpeedVsAccuracyScatter,
  renderTimelineChart,
} from "./charts.js";

export class ResultsView {
  constructor({ onStartTest, onNavigate, onToast }) {
    this.onStartTest = onStartTest;
    this.onNavigate = onNavigate;
    this.onToast = onToast;

    this.currentAttempt = null;
    this.currentComparison = null;

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.emptyEl = document.getElementById("results-empty");
    this.populatedEl = document.getElementById("results-populated");

    this.metaEl = document.getElementById("results-meta");
    this.passageNameEl = document.getElementById("results-passage-name");

    this.netWpmEl = document.getElementById("res-net-wpm");
    this.pbBadgeEl = document.getElementById("res-pb-badge");
    this.accuracyEl = document.getElementById("res-accuracy");
    this.prevDeltaEl = document.getElementById("res-prev-delta");
    this.testTypeEl = document.getElementById("res-test-type");
    this.pbDeltaEl = document.getElementById("res-pb-delta");

    this.grossWpmEl = document.getElementById("res-gross-wpm");
    this.cpmEl = document.getElementById("res-cpm");
    this.charCountsEl = document.getElementById("res-char-counts");
    this.errorsEl = document.getElementById("res-errors");
    this.streakEl = document.getElementById("res-streak");
    this.durationEl = document.getElementById("res-duration");
    this.wordsEl = document.getElementById("res-words");
    this.sessionErrorsEl = document.getElementById("res-session-errors");

    this.timelineChartEl = document.getElementById("res-timeline-chart");
    this.accuracyChartEl = document.getElementById("res-accuracy-chart");
    this.scatterChartEl = document.getElementById("res-scatter-chart");
    this.historyChartEl = document.getElementById("res-history-chart");
  }

  _bindEvents() {
    document.getElementById("results-empty-start").addEventListener("click", () => this.onStartTest({}));
    document.getElementById("res-next-btn").addEventListener("click", () => this.onStartTest({}));
    document.getElementById("res-repeat-btn").addEventListener("click", () => {
      if (!this.currentAttempt) {
        this.onStartTest({});
        return;
      }
      this.onStartTest({
        mode: this.currentAttempt.mode,
        category: this.currentAttempt.category,
        difficulty: this.currentAttempt.difficulty,
        passageId: this.currentAttempt.passage_id,
      });
    });

    document.getElementById("res-weak-btn").addEventListener("click", async () => {
      await this._launchWeakAreaDrill();
    });
  }

  async _launchWeakAreaDrill() {
    const weakChars = [];
    if (this.currentAttempt?.char_stats) {
      const sorted = Object.entries(this.currentAttempt.char_stats)
        .filter(([ch, st]) => ch.trim() && st.errors > 0)
        .sort((a, b) => b[1].errors - a[1].errors)
        .map(([ch]) => ch);
      weakChars.push(...sorted.slice(0, 4));
    }
    try {
      const data = await apiPost("/api/practice/generate", {
        weak_chars: weakChars.length > 0 ? weakChars : ["e", "r", "t", "s"],
        focus_mode: "weak_chars",
        word_count: 40,
      });
      this.onStartTest({ mode: "passage", passage: data.passage });
    } catch (err) {
      this.onToast("Using a local weak-area practice passage; the Python API is unavailable.");
      this.onStartTest({ mode: "passage", passage: makeLocalDrill({ weakChars: weakChars.length ? weakChars : ["e", "r", "t", "s"], focusMode: "weak_chars", wordCount: 40 }).passage });
    }
  }

  async renderFromResponse(response) {
    this.currentAttempt = response.attempt;
    this.currentComparison = response.comparison;
    const summary = response.summary || (await apiGet("/api/summary"));
    this._renderAll(this.currentAttempt, this.currentComparison, summary.progress_series || []);
  }

  async renderLocalAttempt(attempt) {
    this.currentAttempt = attempt;
    this.currentComparison = null;
    let progressSeries = [];
    try {
      const summary = await apiGet("/api/summary");
      progressSeries = summary.progress_series || [];
    } catch {
      try {
        progressSeries = JSON.parse(localStorage.getItem("typeflow_local_attempts") || "[]").slice().reverse();
      } catch { /* Results are still shown without the chart history. */ }
    }
    this._renderAll(attempt, null, progressSeries);
    this.prevDeltaEl.textContent = "Session complete";
    this.pbDeltaEl.textContent = "Saved in this browser";
  }

  async renderById(attemptId) {
    if (!attemptId) {
      await this.renderLatest();
      return;
    }
    try {
      const [detail, summary] = await Promise.all([
        apiGet(`/api/attempts/${encodeURIComponent(attemptId)}`),
        apiGet("/api/summary"),
      ]);
      this.currentAttempt = detail.attempt;
      this.currentComparison = detail.comparison;
      this._renderAll(detail.attempt, detail.comparison, summary.progress_series || []);
      return;
    } catch (err) {
      const attempts = this._getLocalAttempts();
      const localAttempt = attempts.find((attempt) => String(attempt.id) === String(attemptId));
      if (!localAttempt) throw err;
      this.currentAttempt = localAttempt;
      this.currentComparison = null;
      this._renderAll(localAttempt, null, attempts.slice().reverse());
    }
  }

  async renderLatest() {
    if (this.currentAttempt) {
      let progressSeries = [];
      try {
        const summary = await apiGet("/api/summary");
        progressSeries = summary.progress_series || [];
      } catch {
        progressSeries = this._getLocalAttempts().slice().reverse();
      }
      this._renderAll(this.currentAttempt, this.currentComparison, progressSeries);
      return;
    }
    let latest;
    let progressSeries = [];
    try {
      const summary = await apiGet("/api/summary");
      latest = summary.recent_attempts?.[0];
      progressSeries = summary.progress_series || [];
    } catch {
      const attempts = this._getLocalAttempts();
      latest = attempts[0];
      progressSeries = attempts.slice().reverse();
    }
    if (!latest) {
      this.emptyEl.hidden = false;
      this.populatedEl.hidden = true;
      return;
    }
    if (latest.timeline || latest.char_stats) {
      this.currentAttempt = latest;
      this.currentComparison = null;
      this._renderAll(latest, null, progressSeries);
    } else {
      await this.renderById(latest.id);
    }
  }

  _getLocalAttempts() {
    try {
      return JSON.parse(localStorage.getItem("typeflow_local_attempts") || "[]");
    } catch {
      return [];
    }
  }

  _renderAll(attempt, comparison, progressSeries) {
    if (!attempt) {
      this.emptyEl.hidden = false;
      this.populatedEl.hidden = true;
      return;
    }

    this.emptyEl.hidden = true;
    this.populatedEl.hidden = false;

    this.metaEl.textContent = `${attempt.category} · ${attempt.difficulty} · ${attempt.mode}`;
    this.passageNameEl.textContent = attempt.passage_title;

    this.netWpmEl.textContent = Number(attempt.net_wpm).toFixed(1);
    this.accuracyEl.textContent = `${Number(attempt.accuracy).toFixed(1)}%`;
    this.testTypeEl.textContent = `${attempt.mode} (${attempt.difficulty})`;

    const isPb = Boolean(comparison?.is_new_personal_best);
    this.pbBadgeEl.hidden = !isPb;

    if (!comparison || comparison.is_first_attempt) {
      this.prevDeltaEl.textContent = "First baseline attempt recorded";
      this.pbDeltaEl.textContent = "Baseline set";
    } else {
      const wDelta = comparison.prev_delta_wpm ?? 0;
      const aDelta = comparison.prev_delta_accuracy ?? 0;
      const wSign = wDelta >= 0 ? "+" : "";
      const aSign = aDelta >= 0 ? "+" : "";
      this.prevDeltaEl.textContent = `vs prev: ${wSign}${wDelta} WPM, ${aSign}${aDelta}%`;

      const pbDelta = comparison.pb_delta_wpm ?? 0;
      const pbSign = pbDelta >= 0 ? "+" : "";
      this.pbDeltaEl.textContent = isPb
        ? `New PB (${pbSign}${pbDelta} WPM)`
        : `${pbSign}${pbDelta} WPM (${comparison.previous_best_wpm})`;
    }

    this.grossWpmEl.textContent = Number(attempt.gross_wpm).toFixed(1);
    this.cpmEl.textContent = Number(attempt.cpm).toFixed(1);
    this.charCountsEl.textContent = `${attempt.correct_chars} / ${attempt.incorrect_chars}`;
    this.errorsEl.textContent = String(attempt.error_count);
    this.streakEl.textContent = `${attempt.longest_streak} chars`;
    this.durationEl.textContent = formatDuration(attempt.duration_seconds);
    if (this.wordsEl) this.wordsEl.textContent = String(attempt.words_typed ?? Math.floor((attempt.correct_chars || 0) / 5));

    this._renderSessionErrors(attempt);

    renderTimelineChart(this.timelineChartEl, attempt.timeline || []);
    renderAccuracyProgressionChart(this.accuracyChartEl, attempt.timeline || []);
    renderSpeedVsAccuracyScatter(this.scatterChartEl, progressSeries, attempt.id);
    renderHistoricalPerformanceChart(this.historyChartEl, progressSeries);
  }

  _renderSessionErrors(attempt) {
    const charErrors = Object.entries(attempt.char_stats || {})
      .filter(([, st]) => st.errors > 0)
      .sort((a, b) => b[1].errors - a[1].errors)
      .slice(0, 8);
    const words = Object.entries(attempt.mistyped_words || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    if (charErrors.length === 0 && words.length === 0) {
      this.sessionErrorsEl.innerHTML = `<span class="badge badge-success">Clean run — zero character errors recorded</span>`;
      return;
    }

    const charHtml = charErrors
      .map(
        ([ch, st]) =>
          `<span class="word-chip"><strong>${escapeHtml(charDisplayLabel(ch))}</strong><span class="word-chip-count">${st.errors} err</span></span>`
      )
      .join("");
    const wordHtml = words
      .map(
        ([w, count]) =>
          `<span class="word-chip">${escapeHtml(w)}<span class="word-chip-count">${count}</span></span>`
      )
      .join("");

    this.sessionErrorsEl.innerHTML = `
      <div>
        <div class="kpi-label" style="margin-bottom:6px;">Mistyped Characters</div>
        <div class="word-chips">${charHtml || '<span class="card-subtitle">None</span>'}</div>
      </div>
      <div>
        <div class="kpi-label" style="margin-bottom:6px;">Mistyped Words</div>
        <div class="word-chips">${wordHtml || '<span class="card-subtitle">None</span>'}</div>
      </div>
    `;
  }
}
