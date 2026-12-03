const WORDS = [
  "steady", "bright", "simple", "practice", "keyboard", "focus", "little", "summer", "green", "silver",
  "morning", "quiet", "strong", "people", "better", "letter", "window", "garden", "wonder", "stream",
  "planet", "travel", "friend", "circle", "answer", "future", "gentle", "rhythm", "typing", "progress",
];

export function makeLocalDrill({ weakChars = [], focusMode = "weak_chars", wordCount = 40 } = {}) {
  const chars = weakChars.map((ch) => ch.toLowerCase()).filter((ch) => /^[a-z]$/.test(ch));
  const target = Math.max(12, Math.min(80, Number(wordCount) || 40));
  const words = [];
  for (let i = 0; i < target; i += 1) {
    const seed = WORDS[(i * 7 + Math.floor(i / WORDS.length)) % WORDS.length];
    if (focusMode === "weak_chars" && chars.length) {
      const ch = chars[i % chars.length];
      const candidates = WORDS.filter((word) => word.includes(ch));
      words.push(candidates.length ? candidates[(i + Math.floor(i / chars.length)) % candidates.length] : seed);
    } else {
      words.push(seed);
    }
  }
  const text = words.join(" ");
  return {
    passage: {
      id: `local-drill-${Date.now()}`,
      title: focusMode === "weak_chars" ? `Weak-key drill: ${chars.join(" ") || "letters"}` : "Word practice drill",
      category: "Everyday English",
      difficulty: "beginner",
      text,
    },
  };
}
