/**
 * TypeFlow — Shared Analytics Formulas & API Helpers
 * Formulas strictly match backend/analytics.py.
 */

export function computeAttemptMetrics({
  durationSeconds,
  correctChars,
  incorrectChars,
  correctKeystrokes,
  errorCount,
  longestStreak,
}) {
  const safeDuration = Math.max(Number(durationSeconds) || 0, 0.5);
  const minutes = safeDuration / 60.0;

  const safeCorrectChars = Math.max(0, Math.trunc(correctChars || 0));
  const safeIncorrectChars = Math.max(0, Math.trunc(incorrectChars || 0));
  const safeCorrectKeys = Math.max(0, Math.trunc(correctKeystrokes || 0));
  const safeErrorCount = Math.max(0, Math.trunc(errorCount || 0));
  const safeStreak = Math.max(0, Math.trunc(longestStreak || 0));

  const evaluatedChars = safeCorrectChars + safeIncorrectChars;
  const grossWpmRaw = evaluatedChars / 5.0 / minutes;
  const netWpmRaw = Math.max(0.0, grossWpmRaw - safeIncorrectChars / minutes);
  const cpmRaw = safeCorrectChars / minutes;

  const totalKeystrokes = safeCorrectKeys + safeErrorCount;
  const accuracyRaw =
    totalKeystrokes > 0 ? (safeCorrectKeys / totalKeystrokes) * 100.0 : 0.0;

  return {
    duration_seconds: Math.round(safeDuration * 100) / 100,
    gross_wpm: Math.round(grossWpmRaw * 10) / 10,
    net_wpm: Math.round(netWpmRaw * 10) / 10,
    cpm: Math.round(cpmRaw * 10) / 10,
    accuracy: Math.round(Math.min(100, Math.max(0, accuracyRaw)) * 10) / 10,
    correct_chars: safeCorrectChars,
    incorrect_chars: safeIncorrectChars,
    correct_keystrokes: safeCorrectKeys,
    error_count: safeErrorCount,
    total_keystrokes: totalKeystrokes,
    longest_streak: safeStreak,
  };
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

export function formatDateTime(isoString) {
  if (!isoString) return "-";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function charDisplayLabel(ch) {
  if (ch === " ") return "Space";
  if (ch === "\n") return "Enter";
  return ch;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const API_BASE = new URLSearchParams(window.location.search).get("api") || "";

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function handleJsonResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Request failed with status ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export async function apiGet(path) {
  const res = await fetch(apiUrl(path), { headers: { Accept: "application/json" } });
  return handleJsonResponse(res);
}

export async function apiPost(path, body) {
  const res = await fetch(apiUrl(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  return handleJsonResponse(res);
}

export async function apiDelete(path) {
  const res = await fetch(apiUrl(path), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  return handleJsonResponse(res);
}
