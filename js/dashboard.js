/**
 * TypeFlow â€” Dashboard View Module
 * Renders KPIs, empty state, performance progress chart, daily challenge,
 * personalized focus preview, and recent attempts.
 */

import { apiGet, escapeHtml, formatDateTime, formatDuration } from "./analytics.js";
import { renderProgressChart } from "./charts.js";

export class DashboardView {
  constructor({ onNavigate, onStartTest, onStartDaily, onInspectAttempt }) {
    this.onNavigate = onNavigate;
    this.onStartTest = onStartTest;
    this.onStartDaily = onStartDaily;
    this.onInspectAttempt = onInspectAttempt;

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.greetingEl = document.getElementById("dashboard-greeting");
    this.emptyEl = document.getElementById("dashboard-empty");
    this.populatedEl = document.getElementById("dashboard-populated");

    this.kpiPbWpm = document.getElementById("kpi-pb-wpm");
    this.kpiPbCpm = document.getElementById("kpi-pb-cpm");
    this.kpiAvgWpm = document.getElementById("kpi-avg-wpm");
    this.kpiAvgGross = document.getElementById("kpi-avg-gross");
    this.kpiAvgAcc = document.getElementById("kpi-avg-acc");
    this.kpiBestStreak = document.getElementById("kpi-best-streak");
    this.kpiTotalTests = document.getElementById("kpi-total-tests");
    this.kpiTotalTime = document.getElementById("kpi-total-time");
    this.kpiAvgCpm = document.getElementById("kpi-avg-cpm");

    this.chartContainer = document.getElementById("dash-progress-chart");
    this.rankBodyEl = document.getElementById("dash-rank-body");
    this.emptyRankBodyEl = document.getElementById("dash-rank-body-empty");
    this.challengeStatusEl = document.getElementById("dash-challenge-status");
    this.challengeNameEl = document.getElementById("dash-challenge-name");
    this.challengeMetaEl = document.getElementById("dash-challenge-meta");
    this.challengeLaunchBtn = document.getElementById("dash-challenge-launch");

    this.recBodyEl = document.getElementById("dash-rec-body");
    this.recentListEl = document.getElementById("dash-recent-list");
  }

  _bindEvents() {
    document.getElementById("dash-start-btn").addEventListener("click", () => this.onStartTest({}));
    document.getElementById("empty-start-btn").addEventListener("click", () => this.onStartTest({ mode: "60s", difficulty: "beginner" }));
    document.getElementById("dash-daily-btn").addEventListener("click", () => this.onStartDaily());
    document.getElementById("empty-daily-btn").addEventListener("click", () => this.onStartDaily());
    this.challengeLaunchBtn.addEventListener("click", () => this.onStartDaily());
    document.getElementById("dash-new-challenge-btn")?.addEventListener("click", () => {
      this.onStartTest({ mode: "60s", category: "All" });
    });

    document.querySelectorAll("[data-quick-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.onStartTest({
          mode: btn.dataset.quickMode,
          category: btn.dataset.quickCat || "All",
        });
      });
    });
  }

  _setGreeting() {
    const hour = new Date().getHours();
    let label = "Good evening";
    if (hour < 12) label = "Good morning";
    else if (hour < 17) label = "Good afternoon";
    this.greetingEl.textContent = this.userName ? `${label}, ${this.userName}` : `${label} · Workspace Overview`;
  }

  async render() {
    this._setGreeting();
    let summary;
    let recs;
    try {
      [summary, recs] = await Promise.all([
        apiGet("/api/summary"),
        apiGet("/api/recommendations"),
      ]);
    } catch {
      let attempts = [];
      try { attempts = JSON.parse(localStorage.getItem("typeflow_local_attempts") || "[]"); } catch { /* ignore */ }
      if (!attempts.length) {
        this._renderRank(0, this.emptyRankBodyEl);
        this.emptyEl.hidden = false;
        this.populatedEl.hidden = true;
        this.challengeNameEl.textContent = "Start with a sample passage";
        this.challengeMetaEl.textContent = "Local typing works without the Python API.";
        this.challengeStatusEl.textContent = "Ready to practice";
        this.challengeLaunchBtn.textContent = "Try Today's Challenge";
        this.challengeLaunchBtn.disabled = false;
        this.recBodyEl.innerHTML = `<p class="card-subtitle">Complete a test to see personalized recommendations here.</p>`;
        this.recentListEl.innerHTML = `<p class="card-subtitle">Saved history will appear here when the Python API is connected.</p>`;
        const message = this.emptyEl.querySelector(".empty-state-inner > p");
        if (message) message.textContent = "Complete a local typing test to see your saved speed and accuracy here. Connect the Python API for synchronized analytics.";
        return;
      }
      summary = this._summarizeLocalAttempts(attempts);
      recs = { modules: [] };
      this.challengeNameEl.textContent = "Today's local passage";
      this.challengeMetaEl.textContent = "Available offline · results saved in this browser";
      this.challengeStatusEl.textContent = "Ready to practice";
      this.challengeStatusEl.className = "badge badge-amber";
      this.challengeLaunchBtn.textContent = "Try Today's Challenge";
      this.challengeLaunchBtn.disabled = false;
    }

    if (!summary || summary.total_tests === 0) {
      this._renderRank(0, this.emptyRankBodyEl);
      this.emptyEl.hidden = false;
      this.populatedEl.hidden = true;
      return;
    }

    this.emptyEl.hidden = true;
    this.populatedEl.hidden = false;

    this.kpiPbWpm.textContent = summary.personal_best_wpm.toFixed(1);
    this.kpiPbCpm.textContent = `${summary.personal_best_cpm.toFixed(1)} CPM peak`;
    this.kpiAvgWpm.textContent = summary.avg_wpm.toFixed(1);
    this.kpiAvgGross.textContent = `${summary.avg_gross_wpm.toFixed(1)} gross WPM`;
    this.kpiAvgAcc.textContent = `${summary.avg_accuracy.toFixed(1)}%`;
    this.kpiBestStreak.textContent = `${summary.best_streak} char best streak`;
    this.kpiTotalTests.textContent = String(summary.total_tests);
    this.kpiTotalTime.textContent = formatDuration(summary.total_practice_seconds);
    this.kpiAvgCpm.textContent = `${summary.avg_cpm.toFixed(1)} avg CPM`;

    this._renderRank(summary.personal_best_wpm);
    renderProgressChart(this.chartContainer, summary.progress_series || []);
    this._renderDailyChallenge(summary.daily_challenge);
    this._renderRecommendations(recs);
    this._renderRecentAttempts(summary.recent_attempts || [], summary.personal_best_attempt_id);
  }

  _summarizeLocalAttempts(attempts) {
    const total = attempts.length;
    const avg = (key) => attempts.reduce((sum, item) => sum + (Number(item[key]) || 0), 0) / total;
    const best = attempts.reduce((a, b) => (Number(a.net_wpm) > Number(b.net_wpm) ? a : b));
    return {
      total_tests: total,
      personal_best_wpm: Number(best.net_wpm) || 0,
      personal_best_cpm: Number(best.cpm) || 0,
      personal_best_attempt_id: best.id,
      avg_wpm: avg("net_wpm"), avg_gross_wpm: avg("gross_wpm"), avg_accuracy: avg("accuracy"), avg_cpm: avg("cpm"),
      best_streak: Math.max(...attempts.map((item) => Number(item.longest_streak) || 0)),
      total_practice_seconds: attempts.reduce((sum, item) => sum + (Number(item.duration_seconds) || 0), 0),
      progress_series: attempts.slice().reverse().map((item) => ({ ...item, net_wpm: Number(item.net_wpm) || 0, accuracy: Number(item.accuracy) || 0 })),
      recent_attempts: attempts.slice(0, 6),
    };
  }

  _renderRank(bestWpm, target = this.rankBodyEl) {
    if (!target) return;
    const ranks = [
      { name: "Rookie", min: 0 },
      { name: "Novice", min: 20 },
      { name: "Typist", min: 40 },
      { name: "Pro", min: 60 },
      { name: "Elite", min: 80 },
      { name: "Master", min: 100 },
    ];
    const score = Math.max(0, Number(bestWpm) || 0);
    let currentIndex = ranks.reduce((found, rank, index) => score >= rank.min ? index : found, 0);
    const current = ranks[currentIndex];
    const next = ranks[currentIndex + 1];
    const progress = next
      ? Math.min(100, Math.max(0, ((score - current.min) / (next.min - current.min)) * 100))
      : 100;
    const ladder = ranks.slice().reverse().map((rank, index) => {
      const originalIndex = ranks.length - index - 1;
      const active = originalIndex === currentIndex;
      return `<li class="rank-row${active ? " is-current" : ""}"${active ? ' aria-current="step"' : ""}><span class="rank-position">${ranks.length - originalIndex}</span><span class="rank-name">${rank.name}</span><span class="rank-threshold">${rank.min}+ WPM</span>${active ? '<span class="rank-you">YOU</span>' : ""}</li>`;
    }).join("");
    const nextLabel = next ? `${(next.min - score).toFixed(1)} WPM to ${next.name}` : "Top rank reached";
    target.innerHTML = `<div class="rank-current"><strong>${current.name}</strong><span>${score.toFixed(1)} best WPM</span></div><div class="rank-progress" role="progressbar" aria-label="Progress to next typing rank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress)}"><span style="width:${progress}%"></span></div><p class="rank-next">${nextLabel}</p><ol class="rank-list">${ladder}</ol>`;
  }

  _renderDailyChallenge(daily) {
    if (!daily || !daily.passage) {
      this.challengeNameEl.textContent = "Unavailable";
      this.challengeMetaEl.textContent = "";
      return;
    }
    const p = daily.passage;
    this.challengeNameEl.textContent = p.title;
    this.challengeMetaEl.textContent = `${p.category} Â· ${p.difficulty} Â· ${daily.date}`;

    if (daily.completed_today && daily.today_attempt) {
      this.challengeStatusEl.textContent = `Completed Â· ${daily.today_attempt.net_wpm} WPM`;
      this.challengeStatusEl.className = "badge badge-success";
      this.challengeLaunchBtn.textContent = "Retry Daily Challenge";
    } else {
      this.challengeStatusEl.textContent = "Daily Challenge";
      this.challengeStatusEl.className = "badge badge-amber";
      this.challengeLaunchBtn.textContent = "Practice Daily Challenge";
    }
  }

  _renderRecommendations(recs) {
    const modules = (recs?.modules || []).slice(0, 2);
    if (modules.length === 0) {
      this.recBodyEl.innerHTML = `<p class="card-subtitle">Complete another test to refine targeted recommendations.</p>`;
      return;
    }
    this.recBodyEl.innerHTML = modules
      .map(
        (m, idx) => `
        <div class="rec-mini-item">
          <span class="rec-mini-title">${escapeHtml(m.title)}</span>
          <span class="rec-mini-reason">${escapeHtml(m.reason)}</span>
          <button type="button" class="text-link" data-dash-rec="${idx}" style="align-self:flex-start;margin-top:2px;">${escapeHtml(m.action_label)} &rarr;</button>
        </div>`
      )
      .join("");

    this.recBodyEl.querySelectorAll("[data-dash-rec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mod = modules[Number(btn.dataset.dashRec)];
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

  _renderRecentAttempts(attempts, pbId) {
    if (attempts.length === 0) {
      this.recentListEl.innerHTML = `<p class="card-subtitle">Complete a test to see recent results here.</p>`;
      return;
    }

    this.recentListEl.innerHTML = attempts
      .map(
        (a) => `
        <div class="recent-row">
          <div>
            <div class="recent-title">${escapeHtml(a.passage_title)} ${a.id === pbId ? '<span class="badge badge-amber">PB</span>' : ""}</div>
            <div class="recent-sub">${escapeHtml(a.category)} Â· ${escapeHtml(a.difficulty)} Â· ${escapeHtml(a.mode)}</div>
          </div>
          <div class="recent-sub">${formatDateTime(a.created_at)}</div>
          <div class="num-mono"><strong>${Number(a.net_wpm).toFixed(1)}</strong> WPM</div>
          <div class="num-mono">${Number(a.accuracy).toFixed(1)}%</div>
          <div class="num-mono">${a.error_count} err</div>
          <div>
            <button type="button" class="btn btn-secondary btn-sm" data-inspect-id="${escapeHtml(a.id)}">Inspect</button>
          </div>
        </div>`
      )
      .join("");

    this.recentListEl.querySelectorAll("[data-inspect-id]").forEach((btn) => {
      btn.addEventListener("click", () => this.onInspectAttempt(btn.dataset.inspectId));
    });
  }
}

