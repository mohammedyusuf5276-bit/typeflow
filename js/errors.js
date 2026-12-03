/**
 * TypeFlow — Error Analytics View
 * Renders personalized diagnostic insights, QWERTY keyboard heatmap,
 * character-type accuracy breakdown, lowest-accuracy/most-mistyped charts,
 * and commonly mistyped words.
 */

import { apiGet, apiPost, escapeHtml } from "./analytics.js";
import { makeLocalDrill } from "./local-drills.js";

const QWERTY_ROWS = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-"],
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'"],
  ["z", "x", "c", "v", "b", "n", "m", ",", ".", "/"],
  [" "],
];

export class ErrorsView {
  constructor({ onStartTest, onToast }) {
    this.onStartTest = onStartTest;
    this.onToast = onToast;
    this.latestData = null;

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.catFilter = document.getElementById("err-filter-category");
    this.emptyEl = document.getElementById("errors-empty");
    this.populatedEl = document.getElementById("errors-populated");
    this.summaryMetaEl = document.getElementById("err-summary-meta");
    this.insightsEl = document.getElementById("err-insights-list");
    this.heatmapEl = document.getElementById("keyboard-heatmap");
    this.inspectorEl = document.getElementById("heatmap-inspector");
    this.catBreakdownEl = document.getElementById("err-category-breakdown");
    this.lowestEl = document.getElementById("err-lowest-chart");
    this.frequentEl = document.getElementById("err-frequent-chart");
    this.wordsEl = document.getElementById("err-words-list");
  }

  _bindEvents() {
    this.catFilter.addEventListener("change", () => this.render());
    document.getElementById("errors-empty-start").addEventListener("click", () => this.onStartTest({}));
    document.getElementById("err-practice-weak-btn").addEventListener("click", async () => {
      const weak = (this.latestData?.lowest_accuracy_chars || [])
        .map((c) => c.char)
        .filter((c) => /^[a-z0-9]$/i.test(c))
        .slice(0, 4);
      try {
        const res = await apiPost("/api/practice/generate", {
          weak_chars: weak.length ? weak : ["r", "t", "e", "s"],
          focus_mode: "weak_chars",
          word_count: 40,
        });
        this.onStartTest({ mode: "passage", passage: res.passage });
      } catch (err) {
        this.onToast("Using a local weak-key practice passage; the Python API is unavailable.");
        this.onStartTest({ mode: "passage", passage: makeLocalDrill({ weakChars: weak.length ? weak : ["r", "t", "e", "s"], focusMode: "weak_chars", wordCount: 40 }).passage });
      }
    });
  }

  async render() {
    const cat = this.catFilter.value;
    const qs = cat && cat !== "All" ? `?category=${encodeURIComponent(cat)}` : "";
    let data;
    try {
      data = await apiGet(`/api/analytics/errors${qs}`);
    } catch (err) {
      let attempts = [];
      try { attempts = JSON.parse(localStorage.getItem("typeflow_local_attempts") || "[]"); } catch { /* ignore */ }
      if (!attempts.length) {
        this.latestData = null;
        this.emptyEl.hidden = false;
        this.populatedEl.hidden = true;
        const message = this.emptyEl.querySelector(".empty-state-inner > p");
        if (message) message.textContent = "Complete a typing test to build local error analytics. Connect the Python API to keep history across devices.";
        return;
      }
      data = this._summarizeLocalAttempts(attempts, cat);
    }
    this.latestData = data;

    if (!data || !data.has_data) {
      this.emptyEl.hidden = false;
      this.populatedEl.hidden = true;
      return;
    }

    this.emptyEl.hidden = true;
    this.populatedEl.hidden = false;
    this.summaryMetaEl.textContent = `Analyzed ${data.total_keystrokes} keystrokes and ${data.total_errors} errors across ${data.total_attempts_analyzed} test(s) (${data.overall_accuracy}% overall keystroke accuracy).`;

    this._renderInsights(data.insights || []);
    this._renderHeatmap(data.keyboard_heatmap || {});
    this._renderCategoryBreakdown(data.category_breakdown || {});
    this._renderBarList(this.lowestEl, data.lowest_accuracy_chars || [], "accuracy");
    this._renderBarList(this.frequentEl, data.most_mistyped_chars || [], "frequency");
    this._renderMistypedWords(data.mistyped_words || []);
  }

  _summarizeLocalAttempts(attempts, category) {
    const chosen = category === "All" ? attempts : attempts.filter((item) => item.category === category);
    const keys = {};
    const categories = {};
    const words = {};
    let totalErrors = 0;
    let totalKeys = 0;
    chosen.forEach((attempt) => {
      Object.entries(attempt.char_stats || {}).forEach(([ch, stat]) => {
        const tried = Number(stat.attempts) || Number(stat.correct) + Number(stat.errors) || 0;
        const errors = Number(stat.errors) || 0;
        const entry = keys[ch] || (keys[ch] = { attempts: 0, errors: 0, substitutions: {} });
        entry.attempts += tried;
        entry.errors += errors;
        Object.entries(stat.substitutions || {}).forEach(([typed, count]) => { entry.substitutions[typed] = (entry.substitutions[typed] || 0) + count; });
        totalKeys += tried;
        totalErrors += errors;
      });
      Object.entries(attempt.mistyped_words || {}).forEach(([word, count]) => { words[word] = (words[word] || 0) + count; });
    });
    Object.entries(keys).forEach(([ch, stat]) => {
      const group = /[a-z]/i.test(ch) ? "letters" : /\d/.test(ch) ? "digits" : ch === " " ? "spaces" : "punctuation";
      const item = categories[group] || (categories[group] = { attempts: 0, errors: 0 });
      item.attempts += stat.attempts;
      item.errors += stat.errors;
    });
    const charStats = Object.entries(keys).map(([ch, stat]) => ({ char: ch, accuracy: stat.attempts ? ((stat.attempts - stat.errors) / stat.attempts) * 100 : 100, attempts: stat.attempts, errors: stat.errors, substitutions: stat.substitutions }));
    const hasErrors = totalErrors > 0;
    Object.values(keys).forEach((stat) => {
      stat.accuracy = stat.attempts ? ((stat.attempts - stat.errors) / stat.attempts) * 100 : 100;
      stat.correct = stat.attempts - stat.errors;
    });
    const coaching = [];
    if (chosen.length >= 2) {
      const weakLetters = charStats.filter((item) => /^[a-z]$/i.test(item.char) && item.errors > 0).sort((a, b) => b.errors - a.errors).slice(0, 3);
      const weakWords = Object.entries(words).sort((a, b) => b[1] - a[1]).slice(0, 3);
      if (weakLetters.length) coaching.push(`Focus on the ${weakLetters.map((item) => `“${item.char}” (${item.errors} errors)`).join(", ")} keys. Add a short, accurate drill for these letters to your next practice session.`);
      if (weakWords.length) coaching.push(`Review ${weakWords.map(([word, count]) => `“${word}” (${count} errors)`).join(", ")}. Slow down on these words, then build speed while keeping them accurate.`);
      if (!coaching.length) coaching.push("Your recent sessions show no repeated letter or word errors yet. Keep practicing and check back after a few more tests.");
    }
    return {
      has_data: true, total_keystrokes: totalKeys, total_errors: totalErrors,
      total_attempts_analyzed: chosen.length, overall_accuracy: totalKeys ? (((totalKeys - totalErrors) / totalKeys) * 100).toFixed(1) : "100.0",
      keyboard_heatmap: keys,
      category_breakdown: categories,
      lowest_accuracy_chars: charStats.filter((item) => item.attempts).sort((a,b) => a.accuracy-b.accuracy).slice(0, 8),
      most_mistyped_chars: charStats.filter((item) => item.errors).sort((a,b) => b.errors-a.errors).slice(0, 8),
      mistyped_words: Object.entries(words).map(([word, errors]) => ({ word, errors })).sort((a,b) => b.errors-a.errors).slice(0, 10),
      insights: chosen.length >= 2 ? [{ type: "weak_keys", title: "What to work on next", message: coaching.join(" ") }] : hasErrors ? [{ type: "weak_keys", title: "Early error patterns", message: `There are ${totalErrors} errors so far. Complete one more test to get recommendations for recurring letter and word mistakes.` }] : [],
    };
  }

  _renderInsights(insights) {
    if (insights.length === 0) {
      this.insightsEl.innerHTML = `<p class="card-subtitle">Complete more sessions for deeper diagnostic insights.</p>`;
      return;
    }
    this.insightsEl.innerHTML = insights
      .map(
        (item) => `
        <article class="insight-box type-${escapeHtml(item.type)}">
          <h3>${escapeHtml(item.title)}</h3>
          <p>${escapeHtml(item.message)}</p>
        </article>`
      )
      .join("");
  }

  _renderHeatmap(heatmap) {
    this.heatmapEl.innerHTML = "";
    QWERTY_ROWS.forEach((row) => {
      const rowEl = document.createElement("div");
      rowEl.className = "kb-row";

      row.forEach((key) => {
        const info = heatmap[key];
        let tier = "hm-none";
        let accText = "—";
        if (info && info.attempts > 0) {
          accText = `${Math.round(info.accuracy)}%`;
          if (info.accuracy >= 96) tier = "hm-high";
          else if (info.accuracy >= 90) tier = "hm-mid";
          else tier = "hm-low";
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `kb-key ${tier} ${key === " " ? "kb-space" : ""}`;
        const label = key === " " ? "SPACE" : key.toUpperCase();
        btn.innerHTML = `<span class="kb-char">${escapeHtml(label)}</span><span class="kb-acc">${accText}</span>`;
        btn.setAttribute(
          "aria-label",
          info ? `${label} key: ${info.accuracy}% accuracy, ${info.errors} errors in ${info.attempts} attempts` : `${label} key: no data`
        );

        const inspect = () => {
          if (!info) {
            this.inspectorEl.textContent = `Key "${label}": No keystrokes recorded in this filter yet.`;
          } else {
            this.inspectorEl.textContent = `Key "${label}": ${info.accuracy}% accuracy · ${info.errors} error(s) out of ${info.attempts} keystroke(s).`;
          }
        };
        btn.addEventListener("mouseenter", inspect);
        btn.addEventListener("focus", inspect);
        btn.addEventListener("click", inspect);
        rowEl.appendChild(btn);
      });

      this.heatmapEl.appendChild(rowEl);
    });
  }

  _renderCategoryBreakdown(breakdown) {
    const items = [
      { key: "letters", label: "Letters (a-z)" },
      { key: "uppercase", label: "Capitalization (Shift)" },
      { key: "spaces", label: "Spacebar" },
      { key: "punctuation", label: "Punctuation & Symbols" },
      { key: "digits", label: "Numbers (0-9)" },
    ];

    this.catBreakdownEl.innerHTML = items
      .map(({ key, label }) => {
        const st = breakdown[key] || { attempts: 0, errors: 0, accuracy: null };
        const has = st.attempts > 0;
        const accuracy = st.accuracy ?? (st.attempts ? ((st.attempts - st.errors) / st.attempts) * 100 : null);
        const pct = has ? accuracy : 0;
        const barColor = !has ? "var(--border)" : pct >= 95 ? "var(--success)" : pct >= 88 ? "var(--amber)" : "var(--danger)";
        return `
          <div class="meter-card">
            <div class="meter-top">
              <span>${escapeHtml(label)}</span>
              <span class="num-mono">${has ? `${pct}%` : "No data"}</span>
            </div>
            <div class="meter-track">
              <div class="meter-fill" style="width:${pct}%;background:${barColor};"></div>
            </div>
            <div class="meter-meta">${st.errors} err / ${st.attempts} attempts</div>
          </div>`;
      })
      .join("");
  }

  _renderBarList(container, items, mode) {
    if (!items || items.length === 0) {
      container.innerHTML = `<p class="card-subtitle">No character errors recorded in this category.</p>`;
      return;
    }

    const maxErrors = Math.max(1, ...items.map((c) => c.errors));
    container.innerHTML = items
      .map((c) => {
        const widthPct = mode === "accuracy" ? Math.max(4, 100 - c.accuracy) : Math.max(6, (c.errors / maxErrors) * 100);
        const rightText =
          mode === "accuracy"
            ? `${c.accuracy}% (${c.errors}/${c.attempts})`
            : `${c.errors} err${c.top_substitution_label ? ` → '${c.top_substitution_label}'` : ""}`;
        return `
          <div class="bar-row">
            <span class="bar-key">${escapeHtml(c.label)}</span>
            <div class="bar-track">
              <div class="bar-fill ${mode === "accuracy" ? "fill-amber" : ""}" style="width:${widthPct.toFixed(1)}%"></div>
            </div>
            <span class="bar-val">${escapeHtml(rightText)}</span>
          </div>`;
      })
      .join("");
  }

  _renderMistypedWords(words) {
    if (!words || words.length === 0) {
      this.wordsEl.innerHTML = `<p class="card-subtitle">No mistyped words recorded yet.</p>`;
      return;
    }
    this.wordsEl.innerHTML = words
      .map(
        (w) => `
        <span class="word-chip">
          <span>${escapeHtml(w.word)}</span>
          <span class="word-chip-count">${w.errors}</span>
        </span>`
      )
      .join("");
  }
}
