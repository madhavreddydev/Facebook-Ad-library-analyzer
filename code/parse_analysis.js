const request = $("Build Gemini request").item.json;
const ad = request.ad;
const response = $input.item.json;
const fallback = {
  hook: "", body: "", cta: "", language: "Unknown", english_translation: "",
  scores: { hook: 0, clarity: 0, offer: 0, cta: 0 }, reason: ""
};
const extractJson = (value) => {
  if (!value) return null;
  if (typeof value === "object") return value;
  const cleaned = String(value).trim()
    .replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(cleaned); }
  catch (_) {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw _;
  }
};
const score = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : 0;
};
let analysis = { ...fallback, scores: { ...fallback.scores } };
let analysisError = "";
let rawModelText = "";
try {
  if (response.error) {
    throw new Error(response.error.message || response.error.error?.message || JSON.stringify(response.error));
  }
  rawModelText = response.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  if (!rawModelText) throw new Error("Gemini returned no candidate text");
  const parsed = extractJson(rawModelText);
  analysis = {
    hook: String(parsed.hook ?? ""),
    body: String(parsed.body ?? ""),
    cta: String(parsed.cta ?? ""),
    language: String(parsed.language ?? "Unknown"),
    english_translation: String(parsed.english_translation ?? ""),
    scores: {
      hook: score(parsed.scores?.hook), clarity: score(parsed.scores?.clarity),
      offer: score(parsed.scores?.offer), cta: score(parsed.scores?.cta)
    },
    reason: String(parsed.reason ?? "")
  };
  if (!analysis.hook && !analysis.body && !analysis.cta) {
    throw new Error("Gemini JSON contained no extracted ad content");
  }
} catch (error) {
  analysisError = `Analysis failed: ${error.message}`;
  analysis.reason = analysisError;
}
return [{ json: {
  ...ad, mediaStatus: request.mediaStatus, analysis, analysisError,
  rawModelText: analysisError ? rawModelText.slice(0, 2000) : ""
} }];