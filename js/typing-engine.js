/**
 * TypeFlow â€” Monkeytype-inspired Typing Practice Engine
 * Handles passage rendering, real-time character evaluation, smooth caret tracking,
 * paste prevention, pause/resume, Web Audio key clicks, and Python backend persistence.
 */

import { apiGet, apiPost, computeAttemptMetrics } from "./analytics.js";

const LOCAL_PASSAGES = [
  { id: "local-1", title: "Small Steps", category: "Everyday English", difficulty: "beginner", text: "Every small step makes a difference. Keep a steady pace, focus on each word, and let practice build confidence over time." },
  { id: "local-2", title: "Clear Thinking", category: "Everyday English", difficulty: "intermediate", text: "Good ideas become useful when we explain them clearly. Take your time, notice each letter, and keep moving forward." },
  { id: "local-3", title: "Business Writing", category: "Business", difficulty: "intermediate", text: "Clear communication helps a team make better decisions. Share the goal, explain the next step, and confirm who owns each task." },
];

const PROGRAMMING_STUDY_PASSAGES = [
  { id: "cs1-two-pointers", title: "CS Basics Â· Two Pointers", category: "Programming", difficulty: "beginner", text: "The two pointers technique uses two indexes to scan data, often from opposite ends or at different speeds. Move a pointer at each step to avoid checking every pair. In a sorted array, move the left pointer up when the sum is too small, and move the right pointer down when the sum is too large. This can reduce a pair search from quadratic time to linear time." },
  { id: "cs1-array", title: "CS Basics Â· Arrays", category: "Programming", difficulty: "beginner", text: "An array stores items in order, and each item can be accessed by its index. Most languages start indexes at zero. Reading an item by index is usually constant time, while inserting in the middle may require shifting later items." },
  { id: "cs1-big-o", title: "CS Basics Â· Big O", category: "Programming", difficulty: "beginner", text: "Big O describes how an algorithm's time or memory use grows as input size grows. Linear time, written O of n, grows with the input. Nested loops over the same input often produce quadratic time, written O of n squared." },
  { id: "cs1-stack-queue", title: "CS Basics Â· Stacks and Queues", category: "Programming", difficulty: "beginner", text: "A stack is last in, first out, like a pile of plates. A queue is first in, first out, like a line of people. Stacks are useful for undo and function calls. Queues are useful for scheduling work in arrival order." },
  { id: "cs1-binary-search", title: "CS Basics Â· Binary Search", category: "Programming", difficulty: "beginner", text: "Binary search works on sorted data. Check the middle item, then discard the half that cannot contain the answer. Repeat until the value is found or no range remains. Its time complexity is logarithmic, or O of log n." },
  { id: "cs1-functions", title: "CS Basics Â· Functions", category: "Programming", difficulty: "beginner", text: "A function is a named block of reusable code. It can accept inputs called parameters and return an output. Small functions make a program easier to test, read, and maintain." },
];

const HARVEY_STYLE_PASSAGES = [
  { id: "harvey-inspired-1", title: "Confident Communication", category: "Harvey Specter", difficulty: "beginner", text: "Confidence comes from preparation. Know the facts, listen carefully, and make your point with calm precision. A strong argument is clear, focused, and supported by evidence." },
  { id: "harvey-inspired-2", title: "Make Your Case", category: "Harvey Specter", difficulty: "intermediate", text: "In a negotiation, understand what matters to the other side before you make an offer. Ask direct questions, explain your reasoning, and stay composed when the conversation gets difficult." },
  { id: "harvey-inspired-3", title: "Professional Focus", category: "Harvey Specter", difficulty: "intermediate", text: "Preparation turns pressure into a plan. Review the details, anticipate objections, and choose the strongest evidence. Speak with purpose, then let your work support your confidence." },
];

const LOCAL_ATTEMPTS_KEY = "typeflow_local_attempts";

export class TypingEngine {
  constructor({ onTestSaved, onTestCompleted, onToast, getSettings, updateSoundSetting }) {
    this.onTestSaved = onTestSaved;
    this.onTestCompleted = onTestCompleted;
    this.onToast = onToast;
    this.getSettings = getSettings;
    this.updateSoundSetting = updateSoundSetting;

    this.passages = [];
    this.currentPassage = null;
    this.isDailyChallenge = false;

    this.mode = "60s";
    this.categoryFilter = "All";
    this.difficultyFilter = "All";
    this.wordsOnly = false;
    this.caseSensitive = false;
    this.lastMissedKey = null;

    // Session state
    this.started = false;
    this.paused = false;
    this.finished = false;
    this.submitting = false;

    this.cursor = 0;
    this.lastMissedKey = null;
    this.userChars = [];
    this.charSpans = [];
    this.wordAtIndex = [];

    this.correctKeystrokes = 0;
    this.errorCount = 0;
    this.currentStreak = 0;
    this.longestStreak = 0;
    this.charStats = {};
    this.mistypedWords = {};
    this.timeline = [];

    this.startMs = 0;
    this.pausedTotalMs = 0;
    this.pauseStartedMs = 0;
    this.lastTimelineSecond = 0;
    this.timerId = null;

    this.audioCtx = null;
    this.previousWpm = 0;

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.stageEl = document.getElementById("typing-stage");
    this.inputEl = document.getElementById("typing-input");
    this.passageEl = document.getElementById("typing-passage");
    this.caretEl = document.getElementById("typing-caret");
    this.paceCaretEl = document.getElementById("pace-caret");
    this.focusOverlay = document.getElementById("stage-focus-overlay");
    this.pauseOverlay = document.getElementById("stage-pause-overlay");

    this.titleEl = document.getElementById("practice-passage-title");
    this.metaEl = document.getElementById("practice-passage-meta");
    this.progressEl = document.getElementById("practice-progress-text");

    this.liveTimerLabelEl = document.getElementById("live-timer-label");
    this.liveTimerEl = document.getElementById("live-timer");
    this.liveWpmEl = document.getElementById("live-wpm");
    this.liveAccEl = document.getElementById("live-acc");
    this.liveErrorsEl = document.getElementById("live-errors");
    this.liveStreakEl = document.getElementById("live-streak");

    this.modeButtons = Array.from(document.querySelectorAll(".mt-opt[data-mode]"));
    this.catSelect = document.getElementById("filter-category");
    this.diffSelect = document.getElementById("filter-difficulty");
    this.soundBtn = document.getElementById("practice-sound-toggle");
    this.soundLabel = document.getElementById("practice-sound-label");

    this.restartBtn = document.getElementById("btn-restart-test");
    this.newPassageBtn = document.getElementById("btn-new-passage");
    this.pauseBtn = document.getElementById("btn-pause-test");
    this.resumeOverlayBtn = document.getElementById("overlay-resume-btn");
    this.practiceFingerGuide = document.querySelector(".practice-finger-guide");
    this.wordsOnlyToggle = document.getElementById("words-only-toggle");
    this.caseSensitiveToggle = document.getElementById("case-sensitive-toggle");
    this.customDurationInput = document.getElementById("custom-duration-input");
    this.customDuration = Number(this.customDurationInput?.value) || 60;
  }

  _bindEvents() {
    this.modeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.setMode(btn.dataset.mode);
      });
    });

    this.customDurationInput?.addEventListener("change", () => {
      this.customDuration = Math.min(600, Math.max(5, Number(this.customDurationInput.value) || 60));
      this.customDurationInput.value = String(this.customDuration);
      this.setMode("custom");
    });
    document.getElementById("custom-duration-mode")?.addEventListener("click", () => this.setMode("custom"));
    this.wordsOnlyToggle?.addEventListener("click", () => {
      this.wordsOnly = !this.wordsOnly;
      this.wordsOnlyToggle.setAttribute("aria-pressed", String(this.wordsOnly));
      if (this.currentPassage) this.setPassage(this.sourcePassage || this.currentPassage, this.isDailyChallenge);
    });
    this.caseSensitiveToggle?.addEventListener("click", () => {
      this.caseSensitive = !this.caseSensitive;
      this.caseSensitiveToggle.setAttribute("aria-pressed", String(this.caseSensitive));
      if (this.currentPassage) this.setPassage(this.sourcePassage || this.currentPassage, this.isDailyChallenge);
    });

    this.catSelect.addEventListener("change", () => {
      this.categoryFilter = this.catSelect.value;
      this.loadNextPassage();
    });

    this.diffSelect.addEventListener("change", () => {
      this.difficultyFilter = this.diffSelect.value;
      this.loadNextPassage();
    });

    this.soundBtn.addEventListener("click", () => {
      const next = !this.getSettings().soundEnabled;
      this.updateSoundSetting(next);
      this.syncSettingsUI();
    });

    this.restartBtn.addEventListener("click", () => {
      this.loadNextPassage();
      this.focusInput();
    });
    this.newPassageBtn.addEventListener("click", () => {
      this.loadNextPassage();
      this.focusInput();
    });
    this.pauseBtn.addEventListener("click", () => this.togglePause());
    this.resumeOverlayBtn.addEventListener("click", () => this.resume());

    this.stageEl.addEventListener("click", () => {
      if (!this.paused) {
        this.focusInput();
      }
    });

    this.inputEl.addEventListener("focus", () => {
      this.focusOverlay.hidden = true;
    });

    this.inputEl.addEventListener("blur", () => {
      if (!this.finished && !this.paused && document.getElementById("view-practice").hidden === false) {
        this.focusOverlay.hidden = false;
      }
      document.body.classList.remove("is-typing-active");
    });

    // Strict paste & drop prevention
    const blockPaste = (e) => {
      e.preventDefault();
      this.onToast("Pasting is disabled during typing tests.", "error");
    };
    this.inputEl.addEventListener("paste", blockPaste);
    this.inputEl.addEventListener("drop", blockPaste);
    this.stageEl.addEventListener("paste", blockPaste);
    this.stageEl.addEventListener("drop", blockPaste);
    this.inputEl.addEventListener("beforeinput", (e) => {
      if (e.inputType === "insertFromPaste" || e.inputType === "insertFromDrop") {
        e.preventDefault();
        this.onToast("Pasting is disabled during typing tests.", "error");
      }
    });

    this.inputEl.addEventListener("keydown", (e) => this._handleKeyDown(e));
    // Fallback for mobile virtual keyboards where keydown key can be "Unidentified"
    this.inputEl.addEventListener("input", () => {
      const val = this.inputEl.value;
      if (val && val.length > 0) {
        for (const ch of val) {
          if (ch !== "\n") {
            this._processTypedChar(ch);
          }
        }
      }
      this.inputEl.value = "";
    });

    window.addEventListener("resize", () => {
      if (!document.getElementById("view-practice").hidden) {
        this._updateCaret();
      }
    });
  }

  async init() {
    const settings = this.getSettings();
    this.mode = settings.defaultMode || "60s";
    this.difficultyFilter = settings.defaultDifficulty || "All";
    this.syncSettingsUI();

    try {
      const data = await apiGet("/api/passages");
      this.passages = [...(data.passages || []), ...LOCAL_PASSAGES, ...PROGRAMMING_STUDY_PASSAGES, ...HARVEY_STYLE_PASSAGES];
    } catch {
      this.passages = [...LOCAL_PASSAGES, ...PROGRAMMING_STUDY_PASSAGES, ...HARVEY_STYLE_PASSAGES];
    }

    await this._loadPreviousPace();

    if (!this.currentPassage && this.passages.length > 0) {
      this.loadNextPassage();
    }
  }

  async _loadPreviousPace() {
    try {
      const attempts = JSON.parse(localStorage.getItem(LOCAL_ATTEMPTS_KEY) || "[]");
      if (attempts.length) this.previousWpm = Number(attempts[0].net_wpm) || 0;
    } catch { /* Ignore restricted browser storage. */ }
    if (this.previousWpm > 0) return;
    try {
      const summary = await apiGet("/api/summary");
      this.previousWpm = Number(summary.recent_attempts?.[0]?.net_wpm) || 0;
    } catch { /* No previous result to compare yet. */ }
  }

  syncSettingsUI() {
    const settings = this.getSettings();
    const soundOn = Boolean(settings.soundEnabled);
    this.soundBtn.setAttribute("aria-pressed", String(soundOn));
    this.soundLabel.textContent = soundOn ? "Sound On" : "Sound Off";

    this.modeButtons.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.mode === this.mode));
    });
    const customBtn = document.getElementById("custom-duration-mode");
    if (customBtn) customBtn.setAttribute("aria-pressed", String(this.mode === "custom"));
    if (this.customDurationInput) this.customDurationInput.value = String(this.customDuration);
    this.catSelect.value = this.categoryFilter;
    this.diffSelect.value = this.difficultyFilter;
  }

  setMode(mode) {
    this.mode = mode;
    this.syncSettingsUI();
    this.resetSession();
  }

  async startConfiguredSession({ mode, category, difficulty, passage = null, isDaily = false }) {
    if (mode) this.mode = mode;
    if (category) this.categoryFilter = category;
    if (difficulty) this.difficultyFilter = difficulty;
    this.syncSettingsUI();

    if (this.passages.length === 0) {
      try {
        const data = await apiGet("/api/passages");
        this.passages = [...(data.passages || []), ...LOCAL_PASSAGES, ...PROGRAMMING_STUDY_PASSAGES, ...HARVEY_STYLE_PASSAGES];
      } catch {
        this.passages = [...LOCAL_PASSAGES, ...PROGRAMMING_STUDY_PASSAGES, ...HARVEY_STYLE_PASSAGES];
      }
    }

    if (passage) {
      this.setPassage(passage, isDaily);
    } else {
      this.loadNextPassage();
    }
    this.focusInput();
  }

  loadNextPassage() {
    let categoryPool = this.passages;
    if (this.categoryFilter !== "All") {
      categoryPool = categoryPool.filter((p) => p.category === this.categoryFilter);
    }
    // Keep the selected category even when its passages do not have the
    // currently selected difficulty. Otherwise changing categories can leave
    // the old passage on screen because the filtered pool is empty.
    let pool = this.difficultyFilter === "All"
      ? categoryPool
      : categoryPool.filter((p) => p.difficulty === this.difficultyFilter);
    if (!pool.length) pool = categoryPool;
    if (!pool.length) return;

    const activeId = this.sourcePassage?.id || this.currentPassage?.id;
    const candidates = pool.length > 1 && activeId
      ? pool.filter((p) => p.id !== activeId)
      : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    this.setPassage(chosen, false);
  }

  setPassage(passage, isDaily = false) {
    this.sourcePassage = passage;
    this.lastTimedPassageId = passage.id;
    const text = this.wordsOnly ? this._makeRandomWords(passage.text, 40) : passage.text;
    this.currentPassage = { ...passage, text };
    this.isDailyChallenge = isDaily;
    this.resetSession();
  }

  _makeRandomWords(sourceText, count = 40) {
    const words = String(sourceText || "").match(/[\p{L}\p{N}]+/gu) || [];
    if (!words.length) return "";
    const randomized = [];
    for (let i = 0; i < count; i += 1) {
      randomized.push(words[Math.floor(Math.random() * words.length)]);
    }
    return randomized.join(" ");
  }

  _normalizeForComparison(value) {
    const text = String(value ?? "");
    return this.caseSensitive ? text : text.toLocaleLowerCase();
  }

  _isCharCorrect(typed, expected) {
    return this._normalizeForComparison(typed) === this._normalizeForComparison(expected);
  }

  resetSession() {
    this._stopTimer();
    document.body.classList.remove("is-typing-active");

    this.started = false;
    this.paused = false;
    this.finished = false;
    this.submitting = false;

    this.cursor = 0;
    this.lastMissedKey = null;
    this.correctKeystrokes = 0;
    this.errorCount = 0;
    this.currentStreak = 0;
    this.longestStreak = 0;
    this.charStats = {};
    this.mistypedWords = {};
    this.timeline = [];
    this.startMs = 0;
    this.pausedTotalMs = 0;
    this.pauseStartedMs = 0;
    this.lastTimelineSecond = 0;
    this.stageEl.classList.toggle("is-timed-line", this._targetDurationSeconds() !== null);

    this.pauseOverlay.hidden = true;
    this.focusOverlay.hidden = document.activeElement === this.inputEl;
    this.pauseBtn.disabled = true;
    this.pauseBtn.textContent = "Pause";

    if (!this.currentPassage) return;

    const text = this.currentPassage.text;
    this.userChars = new Array(text.length).fill(null);
    // Rebuild character spans for the selected passage. Reusing spans left the
    // previous sentence visible after changing passages with different text.
    this.charSpans = [];
    this.passageEl.innerHTML = "";
    this._buildWordMap(text);
    this._renderPassage(text);

    this.titleEl.textContent = this.currentPassage.title;
    const badgeParts = [this.currentPassage.category, this._cap(this.currentPassage.difficulty)];
    if (this.isDailyChallenge) badgeParts.unshift("Daily Challenge");
    this.metaEl.textContent = badgeParts.join(" Â· ");

    this.passageEl.style.transform = "translateY(0px)";
    this._updateLiveTelemetry();
    requestAnimationFrame(() => this._updateCaret());
  }

  _buildWordMap(text) {
    this.wordAtIndex = new Array(text.length).fill("");
    let i = this.charSpans.length;
    while (i < text.length) {
      if (text[i] === " ") {
        i += 1;
        continue;
      }
      let end = i;
      while (end < text.length && text[end] !== " ") {
        end += 1;
      }
      const rawWord = text.slice(i, end);
      const cleanWord = rawWord.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
      for (let k = i; k < end; k += 1) {
        this.wordAtIndex[k] = cleanWord || rawWord;
      }
      i = end;
    }
  }

  _renderPassage(text) {
    if (!this.charSpans.length) {
      this.passageEl.innerHTML = "";
      this.charSpans = new Array(text.length);
    }

    const startIndex = this.charSpans.findIndex((span) => !span);
    let i = startIndex;
    if (i < 0) i = text.length;
    const fragment = document.createDocumentFragment();
    while (i < text.length) {
      if (text[i] === " ") {
        const spaceSpan = document.createElement("span");
        spaceSpan.className = "ch";
        spaceSpan.textContent = " ";
        this.charSpans[i] = spaceSpan;
        fragment.appendChild(spaceSpan);
        i += 1;
        continue;
      }

      const wordWrap = document.createElement("span");
      wordWrap.className = "word-token";
      wordWrap.style.display = "inline-block";

      while (i < text.length && text[i] !== " ") {
        const chSpan = document.createElement("span");
        chSpan.className = "ch";
        chSpan.textContent = text[i];
        this.charSpans[i] = chSpan;
        wordWrap.appendChild(chSpan);
        i += 1;
      }
      fragment.appendChild(wordWrap);
    }
    if (fragment.childNodes.length) this.passageEl.appendChild(fragment);

    if (this.charSpans[this.cursor]) {
      this.charSpans[this.cursor].classList.add("ch-current");
    }
    this._updateFingerGuide();
  }

  _fingerZoneFor(char) {
    if (char === " ") return "thumb";
    const key = char.toLowerCase();
    if ("qaz".includes(key)) return "left-pinky";
    if ("wsx".includes(key)) return "left-ring";
    if ("edc".includes(key)) return "left-middle";
    if ("rfvtgb".includes(key)) return "left-index";
    if ("yhnujm".includes(key)) return "right-index";
    if ("ik,".includes(key)) return "right-middle";
    if ("ol.".includes(key)) return "right-ring";
    return "right-pinky";
  }

  _updateFingerGuide() {
    if (!this.practiceFingerGuide || !this.currentPassage) return;
    this.practiceFingerGuide.querySelectorAll(".finger-row [data-finger]").forEach((el) => el.classList.remove("is-next-finger", "is-missed-key"));
    if (this.cursor >= this.currentPassage.text.length) return;
    const expected = this.currentPassage.text[this.cursor];
    const zone = this._fingerZoneFor(expected);
    const key = expected.toLowerCase();
    const matching = [...this.practiceFingerGuide.querySelectorAll(".finger-row [data-key]")].filter((el) => el.dataset.key === key);
    matching.forEach((el) => el.classList.add(this.lastMissedKey === key ? "is-missed-key" : "is-next-finger"));
    this.practiceFingerGuide.dataset.nextFinger = zone;
  }

  focusInput() {
    this.inputEl.focus({ preventScroll: true });
    this.focusOverlay.hidden = true;
  }

  _handleKeyDown(e) {
    if (e.key === "Tab") {
      e.preventDefault();
      if (!this.paused) {
        this.loadNextPassage();
        this.focusInput();
      }
      return;
    }

    if (this.finished) return;

    if (e.key === "Escape") {
      e.preventDefault();
      if (this.started) {
        this.togglePause();
      }
      return;
    }

    if (this.paused) return;

    // Block paste shortcuts explicitly
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
      e.preventDefault();
      this.onToast("Pasting is disabled during typing tests.", "error");
      return;
    }

    if (e.key === "Backspace") {
      e.preventDefault();
      this._handleBackspace();
      return;
    }

    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this._processTypedChar(e.key);
    }
  }

  _startSessionIfNeeded() {
    if (this.started) return;
    this.started = true;
    this.startMs = performance.now();
    this.pauseBtn.disabled = false;
    document.body.classList.add("is-typing-active");

    this.timerId = window.setInterval(() => this._onTick(), 200);
  }

  _processTypedChar(key) {
    if (!this.currentPassage || this.finished || this.paused) return;
    const text = this.currentPassage.text;
    if (this.cursor >= text.length) return;

    this._startSessionIfNeeded();

    const idx = this.cursor;
    const expected = text[idx];
    const isCorrect = this._isCharCorrect(key, expected);
    this.lastMissedKey = isCorrect ? null : expected.toLowerCase();

    if (!this.charStats[expected]) {
      this.charStats[expected] = { attempts: 0, errors: 0, substitutions: {} };
    }
    this.charStats[expected].attempts += 1;

    if (isCorrect) {
      this.correctKeystrokes += 1;
      this.currentStreak += 1;
      if (this.currentStreak > this.longestStreak) {
        this.longestStreak = this.currentStreak;
      }
    } else {
      this.errorCount += 1;
      this.currentStreak = 0;
      this.charStats[expected].errors += 1;
      this.charStats[expected].substitutions[key] =
        (this.charStats[expected].substitutions[key] || 0) + 1;

      const word = this.wordAtIndex[idx];
      if (word) {
        this.mistypedWords[word] = (this.mistypedWords[word] || 0) + 1;
      }
    }

    this.userChars[idx] = key;
    const span = this.charSpans[idx];
    span.classList.remove("ch-current", "ch-correct", "ch-incorrect");
    span.classList.add(isCorrect ? "ch-correct" : "ch-incorrect");

    this.cursor += 1;
    if (this.cursor < text.length) {
      this.charSpans[this.cursor].classList.add("ch-current");
    }
    this._updateFingerGuide();

    this._playKeyClick(!isCorrect);
    this._updateCaret();
    this._updateLiveTelemetry();
    this._updatePaceCaret();

    if (this.cursor >= text.length) {
      if (this._targetDurationSeconds() !== null) {
        this._appendTimedWords();
      } else {
        this.finishSession("completed");
      }
    }
  }

  _appendTimedWords() {
    const previousText = this.currentPassage.text;
    const activeId = this.sourcePassage?.id || this.currentPassage.id;
    const available = this.passages.length ? this.passages : LOCAL_PASSAGES;
    const pool = this.categoryFilter === "All"
      ? available
      : available.filter((item) => item.category === this.categoryFilter);
    if (!pool.length) return;
    const candidates = pool.filter((item) => item.id !== this.lastTimedPassageId && item.id !== activeId);
    const fallback = pool.filter((item) => item.id !== this.lastTimedPassageId);
    const choices = candidates.length ? candidates : fallback.length ? fallback : pool;
    const selected = choices[Math.floor(Math.random() * choices.length)];
    if (!selected?.text) return;
    this.lastTimedPassageId = selected.id;
    const nextText = this.wordsOnly ? this._makeRandomWords(selected.text, 40) : selected.text;
    const addition = ` ${nextText}`;
    this.currentPassage = { ...this.currentPassage, text: previousText + addition };
    this.userChars.push(...new Array(addition.length).fill(null));
    this._buildWordMap(this.currentPassage.text);
    // The passage renderer appends spans into existing null slots. Extend the
    // span index first so newly appended timed-test characters get evaluated
    // and painted just like the original passage.
    this.charSpans.push(...new Array(addition.length).fill(null));
    this._renderPassage(this.currentPassage.text);
    if (this.charSpans[this.cursor]) this.charSpans[this.cursor].classList.add("ch-current");
    this.progressEl.textContent = `${this.cursor} / âˆž chars`;
    this._updateFingerGuide();
    this._updateCaret();
    this._updatePaceCaret();
  }

  _handleBackspace() {
    if (!this.started || this.paused || this.finished || this.cursor <= 0) return;

    const text = this.currentPassage.text;
    if (this.cursor < text.length) {
      this.charSpans[this.cursor].classList.remove("ch-current");
    }

    this.cursor -= 1;
    this.userChars[this.cursor] = null;
    this.lastMissedKey = null;
    const span = this.charSpans[this.cursor];
    span.classList.remove("ch-correct", "ch-incorrect");
    span.classList.add("ch-current");

    this._updateFingerGuide();

    this._updateCaret();
    this._updateLiveTelemetry();
  }

  _elapsedSeconds() {
    if (!this.started) return 0;
    const now = this.paused ? this.pauseStartedMs : performance.now();
    return Math.max(0, (now - this.startMs - this.pausedTotalMs) / 1000);
  }

  _targetDurationSeconds() {
    if (this.mode === "30s") return 30;
    if (this.mode === "60s") return 60;
    if (this.mode === "120s") return 120;
    if (this.mode === "custom") return this.customDuration;
    if (this.mode === "passage") return this.customDuration;
    return null;
  }

  _countFinalChars() {
    const text = this.currentPassage ? this.currentPassage.text : "";
    let correctChars = 0;
    let incorrectChars = 0;
    for (let i = 0; i < this.cursor; i += 1) {
      if (this._isCharCorrect(this.userChars[i], text[i])) {
        correctChars += 1;
      } else {
        incorrectChars += 1;
      }
    }
    return { correctChars, incorrectChars };
  }

  _onTick() {
    if (!this.started || this.paused || this.finished) return;
    const elapsed = this._elapsedSeconds();
    const targetSec = this._targetDurationSeconds();

    const wholeSec = Math.floor(elapsed);
    if (wholeSec > this.lastTimelineSecond && wholeSec >= 1) {
      this.lastTimelineSecond = wholeSec;
      const { correctChars, incorrectChars } = this._countFinalChars();
      const snap = computeAttemptMetrics({
        durationSeconds: Math.max(wholeSec, 1),
        correctChars,
        incorrectChars,
        correctKeystrokes: this.correctKeystrokes,
        errorCount: this.errorCount,
        longestStreak: this.longestStreak,
      });
      this.timeline.push({
        second: wholeSec,
        wpm: snap.net_wpm,
        raw_wpm: snap.gross_wpm,
        accuracy: snap.accuracy,
        errors: this.errorCount,
      });
    }

    this._updateLiveTelemetry();
    this._updatePaceCaret();

    if (targetSec !== null && elapsed >= targetSec) {
      this.finishSession("timeout");
    }
  }

  _updatePaceCaret() {
    if (!this.paceCaretEl) return;
    if (!this.started || this.paused || this.finished || !this.charSpans.length) {
      this.paceCaretEl.hidden = true;
      return;
    }
    const ghostWpm = this.previousWpm > 0 ? this.previousWpm : 40;
    const ghostLabel = this.paceCaretEl.querySelector("span");
    if (ghostLabel) ghostLabel.textContent = `Ghost · ${Math.round(ghostWpm)} WPM`;
    const predictedIndex = Math.min(this.charSpans.length - 1, Math.floor((ghostWpm * 5 * this._elapsedSeconds()) / 60));
    const target = this.charSpans[predictedIndex];
    if (!target) return;
    const stageRect = this.stageEl.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    this.paceCaretEl.hidden = false;
    this.paceCaretEl.style.transform = `translate(${Math.round(targetRect.left - stageRect.left)}px, ${Math.round(targetRect.top - stageRect.top)}px)`;
  }

  _updateLiveTelemetry() {
    const elapsed = this._elapsedSeconds();
    const targetSec = this._targetDurationSeconds();

    if (targetSec !== null) {
      this.liveTimerLabelEl.textContent = "Remaining";
      const rem = Math.max(0, Math.ceil(targetSec - elapsed));
      this.liveTimerEl.textContent = `${rem}s`;
    } else {
      this.liveTimerLabelEl.textContent = "Elapsed";
      this.liveTimerEl.textContent = `${Math.floor(elapsed)}s`;
    }

    const { correctChars, incorrectChars } = this._countFinalChars();
    if (!this.started || elapsed < 0.4) {
      this.liveWpmEl.textContent = "0";
      this.liveAccEl.textContent = "100%";
    } else {
      const m = computeAttemptMetrics({
        durationSeconds: elapsed,
        correctChars,
        incorrectChars,
        correctKeystrokes: this.correctKeystrokes,
        errorCount: this.errorCount,
        longestStreak: this.longestStreak,
      });
      this.liveWpmEl.textContent = String(Math.round(m.net_wpm));
      this.liveAccEl.textContent = `${m.accuracy}%`;
    }

    this.liveErrorsEl.textContent = String(this.errorCount);
    this.liveStreakEl.textContent = String(this.currentStreak);

    const totalLen = this.currentPassage ? this.currentPassage.text.length : 0;
    this.progressEl.textContent = `${this.cursor} / ${totalLen} chars`;
  }

  _updateCaret() {
    if (!this.currentPassage || !this.caretEl || !this.passageEl) return;
    const text = this.currentPassage.text;
    const targetIdx = Math.min(this.cursor, text.length - 1);
    const span = this.charSpans[targetIdx];
    if (!span) return;

    const spanRect = span.getBoundingClientRect();
    const stageRect = this.stageEl.getBoundingClientRect();
    const passageRect = this.passageEl.getBoundingClientRect();

    // Un-transformed coordinates inside passageEl
    let x = spanRect.left - passageRect.left;
    const y = spanRect.top - passageRect.top;

    if (this.cursor >= text.length) {
      x += spanRect.width;
    }

    // Keep active line scrolled smoothly within stage
    // Use layout offsets for stage coordinates. The bounding rectangle already
    // includes the previous translate, so using its stage delta here feeds the
    // old scroll amount back into the next one and makes the caret oscillate.
    const passageLeft = this.passageEl.offsetLeft;
    const passageTop = this.passageEl.offsetTop;
    if (this._targetDurationSeconds() !== null) {
      const visibleCaretX = stageRect.width * 0.34;
      const caretLayoutX = x + passageLeft;
      const scrollX = Math.max(0, caretLayoutX - visibleCaretX);
      this.passageEl.style.transform = `translate(${-scrollX}px, 0px)`;
      this.caretEl.style.transform = `translate(${Math.round(caretLayoutX - scrollX)}px, ${Math.round(y + passageTop + 3)}px)`;
      return;
    }

    const maxVisibleTop = stageRect.height - 105;
    const caretLayoutY = y + passageTop;
    const shiftY = caretLayoutY > maxVisibleTop ? Math.max(0, caretLayoutY - 58) : 0;
    this.passageEl.style.transform = `translateY(-${shiftY}px)`;

    const caretX = x + passageLeft;
    const caretY = caretLayoutY - shiftY;

    this.caretEl.style.transform = `translate(${Math.round(caretX)}px, ${Math.round(caretY + 3)}px)`;
  }

  togglePause() {
    if (!this.started || this.finished) return;
    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  pause() {
    if (!this.started || this.paused || this.finished) return;
    this.paused = true;
    this.pauseStartedMs = performance.now();
    this._stopTimer();
    document.body.classList.remove("is-typing-active");
    this.pauseOverlay.hidden = false;
    this.pauseBtn.textContent = "Resume";
  }

  resume() {
    if (!this.paused || this.finished) return;
    this.pausedTotalMs += performance.now() - this.pauseStartedMs;
    this.pauseStartedMs = 0;
    this.paused = false;
    this.pauseOverlay.hidden = true;
    this.pauseBtn.textContent = "Pause";
    document.body.classList.add("is-typing-active");
    this.timerId = window.setInterval(() => this._onTick(), 200);
    this.focusInput();
  }

  _stopTimer() {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  async finishSession(reason) {
    if (this.finished || this.submitting) return;
    this.finished = true;
    this.submitting = true;
    this._stopTimer();
    document.body.classList.remove("is-typing-active");

    const targetSec = this._targetDurationSeconds();
    let durationSeconds = this._elapsedSeconds();
    if (reason === "timeout" && targetSec !== null) {
      durationSeconds = targetSec;
    }
    durationSeconds = Math.max(0.5, Math.round(durationSeconds * 100) / 100);

    const { correctChars, incorrectChars } = this._countFinalChars();
    if (this.correctKeystrokes + this.errorCount === 0) {
      this.onToast("Type at least one character before completing a test.", "error");
      this.resetSession();
      return;
    }

    const finalSnap = computeAttemptMetrics({
      durationSeconds,
      correctChars,
      incorrectChars,
      correctKeystrokes: this.correctKeystrokes,
      errorCount: this.errorCount,
      longestStreak: this.longestStreak,
    });

    const typedText = this.userChars.filter((ch) => ch !== null).join("");
    const expectedWords = this.currentPassage.text.trim().split(/\s+/);
    const typedWords = typedText.trim().split(/\s+/).filter(Boolean);
    const wordWasCompleted = typedText.length >= this.currentPassage.text.length || /\s$/.test(typedText);
    const wordsTyped = wordWasCompleted ? typedWords.length : Math.max(0, typedWords.length - 1);
    finalSnap.words_typed = wordsTyped;
    finalSnap.correct_words = typedWords.slice(0, wordsTyped).filter((word, index) => this._normalizeForComparison(word) === this._normalizeForComparison(expectedWords[index])).length;

    const finalSec = Math.max(1, Math.round(durationSeconds));
    if (this.timeline.length === 0 || this.timeline[this.timeline.length - 1].second < finalSec) {
      this.timeline.push({
        second: finalSec,
        wpm: finalSnap.net_wpm,
        raw_wpm: finalSnap.gross_wpm,
        accuracy: finalSnap.accuracy,
        errors: this.errorCount,
      });
    }

    const payload = {
      passage_id: this.currentPassage.id,
      passage_title: this.currentPassage.title,
      category: this.currentPassage.category,
      difficulty: this.currentPassage.difficulty,
      mode: this.mode,
      duration_seconds: durationSeconds,
      words_typed: finalSnap.words_typed,
      correct_words: finalSnap.correct_words,
      words_per_minute: Math.round((finalSnap.words_typed / (durationSeconds / 60)) * 10) / 10,
      correct_chars: correctChars,
      incorrect_chars: incorrectChars,
      correct_keystrokes: this.correctKeystrokes,
      error_count: this.errorCount,
      longest_streak: this.longestStreak,
      char_stats: this.charStats,
      mistyped_words: this.mistypedWords,
      timeline: this.timeline,
      is_daily_challenge: this.isDailyChallenge,
    };

    try {
      const response = await apiPost("/api/attempts", payload);
      this.onTestSaved(response);
    } catch (err) {
      try {
        const saved = JSON.parse(localStorage.getItem(LOCAL_ATTEMPTS_KEY) || "[]");
        payload.id = `local-${Date.now()}`;
        payload.created_at = new Date().toISOString();
        payload.net_wpm = finalSnap.net_wpm;
        payload.gross_wpm = finalSnap.gross_wpm;
        payload.cpm = finalSnap.cpm;
        payload.accuracy = finalSnap.accuracy;
        payload.words_typed = finalSnap.words_typed;
        saved.unshift(payload);
        localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(saved.slice(0, 100)));
      } catch {
        // Keep the session result usable even when browser storage is disabled.
      }
      this.onTestCompleted?.(payload);
      this.onToast("Test complete. Results are shown; this session is saved in this browser.", "info");
      this.submitting = false;
    }
  }

  _playKeyClick(isError) {
    if (!this.getSettings().soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume();
      }

      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = isError ? "triangle" : "sine";
      osc.frequency.value = isError ? 170 : 540;

      const now = this.audioCtx.currentTime;
      gain.gain.setValueAtTime(isError ? 0.06 : 0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } catch {
      // Ignore Web Audio restrictions
    }
  }

  _cap(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}

