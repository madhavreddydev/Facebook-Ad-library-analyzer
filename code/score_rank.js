const rowsById = new Map();
for (const item of $input.all()) {
  const row = item.json;
  if (row?.adId) rowsById.set(row.adId, row);
}
const rows = [...rowsById.values()];
if (!rows.length) throw new Error("No analyzed ads reached the scoring step.");
const maxDays = Math.max(0, ...rows.map((row) => Number(row.daysRunning) || 0));
const maxVariants = Math.max(0, ...rows.map((row) => Number(row.variantCount) || 0));
const ranked = rows.map((row) => {
  const scores = row.analysis?.scores || {};
  const aiAverage = row.analysisError ? 0 :
    [scores.hook, scores.clarity, scores.offer, scores.cta]
      .reduce((sum, value) => sum + (Number(value) || 0), 0) / 4;
  const daysComponent = maxDays ? (Number(row.daysRunning) || 0) / maxDays : 0;
  const variantsComponent = maxVariants ? (Number(row.variantCount) || 0) / maxVariants : 0;
  const aiComponent = aiAverage / 10;
  const finalScore01 = 0.4 * daysComponent + 0.3 * variantsComponent + 0.3 * aiComponent;
  return {
    ...row,
    aiAverage: Number(aiAverage.toFixed(2)),
    scoreParts: {
      daysComponent: Number(daysComponent.toFixed(4)),
      variantsComponent: Number(variantsComponent.toFixed(4)),
      aiComponent: Number(aiComponent.toFixed(4))
    },
    finalScore01: Number(finalScore01.toFixed(4)),
    finalScore: Number((finalScore01 * 100).toFixed(1))
  };
}).sort((a, b) =>
  b.finalScore01 - a.finalScore01 || b.aiAverage - a.aiAverage ||
  b.daysRunning - a.daysRunning || a.adId.localeCompare(b.adId)
).map((row, index) => ({ ...row, rank: index + 1, likelyBest: index === 0 }));

const cfg = $("Assignment config").first().json;
const winner = ranked[0];
const winnerWhy = winner.analysisError
  ? `It ranked first on available data, but its Gemini analysis failed: ${winner.analysisError}`
  : `${winner.pageName} ran ${winner.daysRunning} days with ${winner.variantCount} variant(s), and its extracted creative averaged ${winner.aiAverage}/10. ${winner.analysis?.reason || ""}`;
return [{ json: {
  reportTitle: cfg.reportTitle || "Facebook Ad Library Analyzer",
  adLibraryUrl: cfg.adLibraryUrl,
  generatedAt: new Date().toISOString(),
  rawAdsSeen: Number(ranked[0]?.rawAdsSeen || ranked.length),
  activeUniqueAtSelection: Number(ranked[0]?.activeUniqueAtSelection || ranked.length),
  analyzedCount: ranked.length,
  maxDays, maxVariants,
  scoring: { daysWeight: 0.4, variantsWeight: 0.3, geminiWeight: 0.3, displayedScale: "0-100" },
  winner: { ...winner, why: winnerWhy },
  ads: ranked
} }];