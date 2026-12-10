const result = $input.first().json;
const evidence = result.ads.slice(0, Math.min(5, result.ads.length)).map((ad) => {
  const a = ad.analysis || {};
  return [
    `Ad ID: ${ad.adId}`, `Advertiser: ${ad.pageName}`,
    `Days/variants: ${ad.daysRunning}/${ad.variantCount}`,
    `Hook: ${a.hook || "Not extracted"}`, `Body: ${a.body || "Not extracted"}`,
    `CTA: ${a.cta || "Not extracted"}`, `Language: ${a.language || "Unknown"}`,
    `Gemini observation: ${a.reason || ad.analysisError || "None"}`,
    `Scores: ${JSON.stringify(a.scores || {})}`, `Final score: ${ad.finalScore}/100`
  ].join("\n");
}).join("\n---\n");
const prompt = `You are briefing a creative strategist who will produce the next three ad tests. Use only the evidence below. Do not invent product features, prices, results, discounts, testimonials, or urgency.

Return ONLY valid JSON in exactly this shape:
{
  "hooks": [
    {
      "hook": "A concrete first-3-second hook, including spoken/screen text and the opening visual",
      "angle": "The specific angle being tested",
      "why_test": "Why this is worthwhile based on the observed ads",
      "based_on_ad_ids": ["ad id"]
    }
  ],
  "strategy_note": "One concise observation about the creative pattern worth testing"
}

Rules:
- Return exactly 3 hooks, materially different (not word swaps).
- Make each executable in the first 3 seconds. Include dialogue/screen text plus visual direction.
- Ground each in a specific observed hook, offer, CTA, weakness, or score pattern. Do not write generic filler such as "Unlock the secret", "Game changer", or "You won't believe this".
- If the winning ad is not English, write each hook in that language and add an English gloss in parentheses.
- Do not repeat an existing hook verbatim unless the test is explicitly a variation; say so in why_test.

Observed ad evidence:
${evidence}`;
return [{ json: {
  geminiBody: {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.5 }
  }
} }];