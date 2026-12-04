/**
 * TypeFlow — Typing History View
 * Filterable persistent attempt table, PB badges, 2-attempt comparison modal,
 * individual record deletion, and confirmed Clear History.
 */

import { apiDelete, apiGet, escapeHtml, formatDateTime, formatDuration } from "./analytics.js";

export class HistoryView {
  constructor({ onInspectAttempt, onStartTest, openConfirmDialog, onToast }) {
    this.onInspectAttempt = onInspectAttempt;
    this.onStartTest = onStartTest;
    this.openConfirmDialog = openConfirmDialog;
    this.onToast = onToast;

    this.attempts = [];
    this.selectedIds = new Set();

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.searchInput = document.getElementById("hist-search");
    this.catSelect = document.getElementById("hist-category");
    this.diffSelect = document.getElementById("hist-difficulty");
    this.dateSelect = document.getElementById("hist-date-range");

    this.compareBtn = document.getElementById("hist-compare-btn");
    this.clearBtn = document.getElementById("hist-clear-btn");

    this.emptyEl = document.getElementById("history-empty");
    this.populatedEl = document.getElementById("history-populated");
    this.tbodyEl = document.getElementById("history-tbody");

    this.compareDialog = document.getElementById("compare-dialog");
    this.compareBody = document.getElementById("compare-dialog-body");
  }

  _bindEvents() {
    [this.catSelect, this.diffSelect, this.dateSelect].forEach((el) => {
      el.addEventListener("change", () => this.render());
    });

    let debounceTimer = null;
    this.searchInput.addEventListener("input", () => {
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => this.render(), 180);
    });

    document.getElementById("history-empty-start").addEventListener("click", () => this.onStartTest({}));

    this.compareBtn.addEventListener("click", () => this._openComparison());

    this.clearBtn.addEventListener("click", async () => {
      const ok = await this.openConfirmDialog({
        title: "Clear all typing history?",
        message: "This will permanently delete all saved typing attempts from backend/data/attempts.json.",
        confirmLabel: "Clear History",
      });
      if (!ok) return;
      try {
        await apiDelete("/api/attempts");
        this.selectedIds.clear();
        this.onToast("All typing history cleared.");
        await this.render();
      } catch (err) {
        this.onToast(`Failed to clear history: ${err.message}`, "error");
      }
    });
  }

  _dateFromValue() {
    const mode = this.dateSelect.value;
    if (mode === "all") return "";
    const now = new Date();
    if (mode === "today") {
      return now.toISOString().slice(0, 10);
    }
    const days = mode === "7d" ? 7 : 30;
    const past = new Date(now.getTime() - days * 86400 * 1000);
    return past.toISOString().slice(0, 10);
  }

  async render() {
    const params = new URLSearchParams();
    if (this.catSelect.value !== "All") params.set("category", this.catSelect.value);
    if (this.diffSelect.value !== "All") params.set("difficulty", this.diffSelect.value);
    const dateFrom = this._dateFromValue();
    if (dateFrom) params.set("date_from", dateFrom);
    if (this.searchInput.value.trim()) params.set("search", this.searchInput.value.trim());

    const qs = params.toString() ? `?${params.toString()}` : "";
    let pbId = null;
    try {
      const [attRes, sumRes] = await Promise.all([
        apiGet(`/api/attempts${qs}`),
        apiGet("/api/summary"),
      ]);
      this.attempts = attRes.attempts || [];
      pbId = sumRes.personal_best_attempt_id;
      this.clearBtn.disabled = (sumRes.total_tests || 0) === 0;
    } catch (err) {
      let localAttempts = [];
      try { localAttempts = JSON.parse(localStorage.getItem("typeflow_local_attempts") || "[]"); } catch { /* ignore unavailable storage */ }
      if (!localAttempts.length) throw err;
      const search = this.searchInput.value.trim().toLocaleLowerCase();
      const dateFrom = this._dateFromValue();
      this.attempts = localAttempts.filter((attempt) => {
        if (this.catSelect.value !== "All" && attempt.category !== this.catSelect.value) return false;
        if (this.diffSelect.value !== "All" && attempt.difficulty !== this.diffSelect.value) return false;
        if (dateFrom && String(attempt.created_at || "").slice(0, 10) < dateFrom) return false;
        if (search && !`${attempt.passage_title || ""} ${attempt.category || ""} ${attempt.mode || ""}`.toLocaleLowerCase().includes(search)) return false;
        return true;
      });
      const best = localAttempts.reduce((a, b) => Number(a.net_wpm) >= Number(b.net_wpm) ? a : b);
      pbId = best.id;
      this.clearBtn.disabled = true;
    }

    // Keep selection valid
    const validIds = new Set(this.attempts.map((a) => a.id));
    for (const id of [...this.selectedIds]) {
      if (!validIds.has(id)) this.selectedIds.delete(id);
    }
    this._updateCompareBtn();

    if (this.attempts.length === 0) {
      this.emptyEl.hidden = false;
      this.populatedEl.hidden = true;
      return;
    }

    this.emptyEl.hidden = true;
    this.populatedEl.hidden = false;

    this.tbodyEl.innerHTML = this.attempts
      .map((a) => {
        const isChecked = this.selectedIds.has(a.id);
        const isPb = a.id === pbId;
        return `
          <tr>
            <td data-label="Compare">
              <input type="checkbox" class="compare-check" data-id="${escapeHtml(a.id)}" aria-label="Select attempt ${escapeHtml(a.passage_title)} for comparison" ${isChecked ? "checked" : ""}>
            </td>
            <th scope="row">${escapeHtml(formatDateTime(a.created_at))}</th>
            <td data-label="Passage">
              <div><strong>${escapeHtml(a.passage_title)}</strong> ${isPb ? '<span class="badge badge-amber">PB</span>' : ""}</div>
              <div class="recent-sub">${escapeHtml(a.category)}</div>
            </td>
            <td data-label="Mode / Level">${escapeHtml(a.mode)} · ${escapeHtml(a.difficulty)}</td>
            <td data-label="Net WPM" class="num-mono"><strong>${Number(a.net_wpm).toFixed(1)}</strong></td>
            <td data-label="CPM" class="num-mono">${Number(a.cpm).toFixed(1)}</td>
            <td data-label="Accuracy" class="num-mono">${Number(a.accuracy).toFixed(1)}%</td>
            <td data-label="Errors" class="num-mono">${a.error_count}</td>
            <td data-label="Duration" class="num-mono">${escapeHtml(formatDuration(a.duration_seconds))}</td>
            <td data-label="Actions">
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-view-id="${escapeHtml(a.id)}">View</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-del-id="${escapeHtml(a.id)}" aria-label="Delete attempt ${escapeHtml(a.passage_title)}">Delete</button>
              </div>
            </td>
          </tr>`;
      })
      .join("");

    this.tbodyEl.querySelectorAll(".compare-check").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.dataset.id;
        if (cb.checked) {
          if (this.selectedIds.size >= 2) {
            cb.checked = false;
            this.onToast("Select up to 2 attempts to compare.", "error");
            return;
          }
          this.selectedIds.add(id);
        } else {
          this.selectedIds.delete(id);
        }
        this._updateCompareBtn();
      });
    });

    this.tbodyEl.querySelectorAll("[data-view-id]").forEach((btn) => {
      btn.addEventListener("click", () => this.onInspectAttempt(btn.dataset.viewId));
    });

    this.tbodyEl.querySelectorAll("[data-del-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delId;
        const ok = await this.openConfirmDialog({
          title: "Delete this attempt?",
          message: "This record will be permanently removed from your typing history.",
          confirmLabel: "Delete",
        });
        if (!ok) return;
        try {
          await apiDelete(`/api/attempts/${encodeURIComponent(id)}`);
          this.selectedIds.delete(id);
          this.onToast("Attempt deleted.");
          await this.render();
        } catch (err) {
          this.onToast(`Delete failed: ${err.message}`, "error");
        }
      });
    });
  }

  _updateCompareBtn() {
    const count = this.selectedIds.size;
    this.compareBtn.textContent = `Compare Selected (${count}/2)`;
    this.compareBtn.disabled = count !== 2;
  }

  _openComparison() {
    const ids = [...this.selectedIds];
    if (ids.length !== 2) return;
    const [a, b] = ids.map((id) => this.attempts.find((item) => item.id === id)).filter(Boolean);
    if (!a || !b) return;

    const renderCol = (item, other, label) => {
      const wpmDiff = (item.net_wpm - other.net_wpm).toFixed(1);
      const accDiff = (item.accuracy - other.accuracy).toFixed(1);
      return `
        <div class="compare-col">
          <div class="eyebrow">${label}</div>
          <h2 style="margin:0 0 4px;font-size:15px;">${escapeHtml(item.passage_title)}</h2>
          <p class="recent-sub" style="margin:0 0 12px;">${escapeHtml(formatDateTime(item.created_at))} · ${escapeHtml(item.mode)} (${escapeHtml(item.difficulty)})</p>
          <div class="compare-metric"><span>Net WPM</span><strong class="num-mono">${item.net_wpm} (${Number(wpmDiff) >= 0 ? "+" : ""}${wpmDiff})</strong></div>
          <div class="compare-metric"><span>Gross WPM</span><strong class="num-mono">${item.gross_wpm}</strong></div>
          <div class="compare-metric"><span>CPM</span><strong class="num-mono">${item.cpm}</strong></div>
          <div class="compare-metric"><span>Accuracy</span><strong class="num-mono">${item.accuracy}% (${Number(accDiff) >= 0 ? "+" : ""}${accDiff}%)</strong></div>
          <div class="compare-metric"><span>Total Mistakes</span><strong class="num-mono">${item.error_count}</strong></div>
          <div class="compare-metric"><span>Longest Streak</span><strong class="num-mono">${item.longest_streak} chars</strong></div>
          <div class="compare-metric"><span>Duration</span><strong class="num-mono">${formatDuration(item.duration_seconds)}</strong></div>
        </div>`;
    };

    this.compareBody.innerHTML = renderCol(a, b, "Attempt A") + renderCol(b, a, "Attempt B");
    this.compareDialog.showModal();
  }
}
