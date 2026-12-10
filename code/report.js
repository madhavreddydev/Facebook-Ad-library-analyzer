const base = $("Score + rank").first().json;
const response = $input.first().json;
const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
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

let hooks = [];
let strategyNote = "";
let hooksError = "";
try {
  if (response.error) throw new Error(response.error.message || JSON.stringify(response.error));
  const modelText = response.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  if (!modelText) throw new Error("Gemini returned no hook suggestions");
  const parsed = extractJson(modelText);
  hooks = (Array.isArray(parsed.hooks) ? parsed.hooks : []).slice(0, 3).map((item) => {
    if (typeof item === "string") return { hook: item, angle: "", why_test: "", based_on_ad_ids: [] };
    return {
      hook: String(item.hook || ""), angle: String(item.angle || ""),
      why_test: String(item.why_test || ""),
      based_on_ad_ids: Array.isArray(item.based_on_ad_ids) ? item.based_on_ad_ids : []
    };
  }).filter((item) => item.hook);
  strategyNote = String(parsed.strategy_note || "");
  if (hooks.length !== 3) throw new Error(`Expected 3 hooks, received ${hooks.length}`);
} catch (error) {
  hooksError = `Hook generation failed: ${error.message}`;
}

if (!hooks.length) {
  hooks = base.ads.slice(0, 3).map((ad, index) => ({
    hook: `Open with the first line/visual from ad ${ad.adId}, then test: "${(ad.analysis?.hook || ad.title || ad.body || "State the concrete offer").slice(0, 120)}"`,
    angle: index === 0 ? "Rebuild the strongest observed opening" : "Reframe an observed message as the opening",
    why_test: `Fallback derived only from ad ${ad.adId}; rerun the hooks node for model-written variants.`,
    based_on_ad_ids: [ad.adId]
  }));
  while (hooks.length < 3) {
    hooks.push({
      hook: "Show the product/use case in the first frame, then state the clearest observed offer verbatim.",
      angle: "Offer-first fallback",
      why_test: "Fallback used because there was not enough extracted copy for a model-generated variant.",
      based_on_ad_ids: base.ads[0] ? [base.ads[0].adId] : []
    });
  }
  strategyNote = "Fallback hooks are explicitly marked because the Gemini suggestion call did not return three usable hooks.";
}

const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-GB", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
}) : "Unknown";
const winner = base.winner;
const bestScores = winner.analysis?.scores || {};
const rows = base.ads.map((ad) => {
  const a = ad.analysis || {};
  const s = a.scores || {};
  const status = ad.analysisError
    ? `<span class="bad">${escapeHtml(ad.analysisError)}</span>`
    : `<span class="ok">Analyzed</span><br><small>${escapeHtml(ad.mediaStatus)}</small>`;
  return `<tr class="${ad.likelyBest ? "winner-row" : ""}">
    <td class="rank">${ad.rank}${ad.likelyBest ? " ★" : ""}</td>
    <td><strong>${escapeHtml(ad.pageName)}</strong><br><small><a href="${escapeHtml(ad.adLibraryUrl)}">Ad ${escapeHtml(ad.adId)}</a> · ${escapeHtml(ad.displayFormat)}</small></td>
    <td>${escapeHtml(a.hook || "—")}<br><small>${escapeHtml(a.language || "")}</small></td>
    <td>${escapeHtml(a.body || "—")}</td>
    <td>${escapeHtml(a.cta || "—")}</td>
    <td class="num">${ad.daysRunning}<br><small>${escapeHtml(fmtDate(ad.startDate))}</small></td>
    <td class="num">${ad.variantCount}</td>
    <td class="num">${ad.aiAverage.toFixed(1)}<br><small>H ${Number(s.hook || 0)} · C ${Number(s.clarity || 0)} · O ${Number(s.offer || 0)} · CTA ${Number(s.cta || 0)}</small></td>
    <td class="num score">${ad.finalScore.toFixed(1)}<br><small>${(ad.scoreParts.daysComponent * 100).toFixed(0)}% D · ${(ad.scoreParts.variantsComponent * 100).toFixed(0)}% V · ${(ad.scoreParts.aiComponent * 100).toFixed(0)}% AI</small></td>
    <td>${status}</td></tr>`;
}).join("");
const hookCards = hooks.map((item, index) => `<div class="hook">
  <div class="hook-number">0${index + 1}</div><div><h3>${escapeHtml(item.hook)}</h3>
  ${item.angle ? `<p><strong>Test angle:</strong> ${escapeHtml(item.angle)}</p>` : ""}
  ${item.why_test ? `<p><strong>Why test it:</strong> ${escapeHtml(item.why_test)}</p>` : ""}
  ${item.based_on_ad_ids.length ? `<p class="small">Based on ad ${escapeHtml(item.based_on_ad_ids.join(", "))}</p>` : ""}
  </div></div>`).join("");
const translationRows = base.ads.map((ad) => `<details>
  <summary>#${ad.rank} ${escapeHtml(ad.pageName)} — ${escapeHtml(ad.analysis?.language || "Unknown")}</summary>
  <p><strong>English translation:</strong> ${escapeHtml(ad.analysis?.english_translation || "Not available")}</p>
  <p><strong>Analyst observation:</strong> ${escapeHtml(ad.analysis?.reason || ad.analysisError || "Not available")}</p>
  <p><strong>Media status:</strong> ${escapeHtml(ad.mediaStatus || "Unknown")}</p>
</details>`).join("");

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(base.reportTitle)}</title>
<style>
:root{--ink:#17211b;--muted:#647067;--line:#dce2dd;--paper:#f5f6f2;--card:#fff;--green:#176b45;--lime:#dff36a;--red:#a43832}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.wrap{max-width:1400px;margin:auto;padding:42px}header{border-bottom:3px solid var(--ink);padding-bottom:22px;margin-bottom:26px}h1{font-size:34px;line-height:1.1;margin:0 0 8px;letter-spacing:-1px}h2{font-size:22px;margin:34px 0 14px;letter-spacing:-.3px}h3{font-size:16px;margin:0 0 8px}p{margin:7px 0}a{color:var(--green);text-decoration:none}small,.small{color:var(--muted);font-size:11px}.meta{display:flex;gap:18px;flex-wrap:wrap;color:var(--muted)}.grid{display:grid;grid-template-columns:1.35fr 1fr;gap:18px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:22px}.winner{background:var(--ink);color:#fff;border:0}.winner small,.winner a{color:#cbd5ce}.winner .tag{display:inline-block;background:var(--lime);color:var(--ink);padding:4px 10px;border-radius:99px;font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.7px}.winner h2{margin:12px 0 8px;font-size:28px}.winner blockquote{font-size:18px;line-height:1.45;margin:16px 0;border-left:3px solid var(--lime);padding-left:14px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:16px}.stat{border-top:1px solid #465048;padding-top:8px}.stat b{display:block;font-size:21px}.formula{font-size:12px}.table-wrap{overflow-x:auto;background:#fff;border:1px solid var(--line);border-radius:12px}table{border-collapse:collapse;width:100%;min-width:1250px}th{text-align:left;background:#e9ede8;font-size:11px;text-transform:uppercase;letter-spacing:.5px;padding:11px 9px;vertical-align:bottom}td{padding:12px 9px;border-top:1px solid var(--line);vertical-align:top;max-width:270px}.winner-row{background:#f3f8d9}.rank{font-weight:800;font-size:17px}.num{text-align:center;white-space:nowrap}.score{font-size:17px;font-weight:800}.ok{color:var(--green);font-weight:700}.bad{color:var(--red);font-weight:700}.hook{display:flex;gap:16px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px;margin:12px 0}.hook-number{font-size:28px;font-weight:800;color:#8ba62b;min-width:46px}details{background:#fff;border:1px solid var(--line);border-radius:8px;padding:11px 14px;margin:8px 0}summary{cursor:pointer;font-weight:650}.limitation{border-left:5px solid #c37a23;background:#fff7e9;padding:16px 20px;margin-top:26px}footer{margin-top:28px;padding-top:16px;border-top:1px solid var(--line);color:var(--muted);font-size:12px}.notice{background:#fff0ee;border:1px solid #e8b9b3;color:var(--red);padding:12px 16px;border-radius:8px}@media(max-width:850px){.grid{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,1fr)}.wrap{padding:20px}}@media print{body{background:#fff}.wrap{max-width:none;padding:0}.card,.hook,details{break-inside:avoid}tr{break-inside:avoid}.table-wrap{overflow:visible}table{min-width:0;font-size:9px}th,td{padding:6px;max-width:170px}h2{margin-top:22px}a{color:inherit}@page{size:A4 landscape;margin:10mm}}
</style></head><body><main class="wrap">
<header><div class="meta"><span>Creative evidence report</span><span>${escapeHtml(new Date(base.generatedAt).toLocaleString("en-GB", { timeZone: "Asia/Kolkata" }))} IST</span></div><h1>${escapeHtml(base.reportTitle)}</h1><div class="meta"><span>${base.rawAdsSeen} scraped</span><span>${base.activeUniqueAtSelection} active + unique</span><span>${base.analyzedCount} analyzed</span><span>Source: <a href="${escapeHtml(base.adLibraryUrl)}">Facebook Ad Library</a></span></div></header>
<section class="grid"><article class="card winner"><span class="tag">Likely best ad · estimate</span><h2>#${winner.rank} ${escapeHtml(winner.pageName)}</h2><p>${escapeHtml(winner.why)}</p><blockquote>${escapeHtml(winner.analysis?.hook || "Extraction unavailable")}</blockquote><p><strong>Why it works / what to verify:</strong> ${escapeHtml(winner.analysis?.reason || winner.why)}</p><div class="stats"><div class="stat"><b>${winner.daysRunning}</b>days running</div><div class="stat"><b>${winner.variantCount}</b>variants</div><div class="stat"><b>${winner.aiAverage.toFixed(1)}/10</b>avg Gemini score</div><div class="stat"><b>${winner.finalScore.toFixed(1)}</b>final / 100</div></div></article>
<aside class="card"><h2>How the winner was estimated</h2><p class="formula"><strong>Final score = 40% longevity + 30% variants + 30% Gemini score.</strong><br>Longevity is normalized by the longest-running ad (${base.maxDays} days). Variants are normalized by the largest variant count (${base.maxVariants}). Gemini is the mean of hook, clarity, offer, and CTA, each scored 0–10.</p><p class="formula"><strong>Winner components:</strong><br>Days ${(winner.scoreParts.daysComponent * 100).toFixed(0)}% × 40% + variants ${(winner.scoreParts.variantsComponent * 100).toFixed(0)}% × 30% + Gemini ${(winner.scoreParts.aiComponent * 100).toFixed(0)}% × 30% = <strong>${winner.finalScore.toFixed(1)}/100</strong>.</p><p class="formula"><strong>Gemini subscores:</strong> Hook ${Number(bestScores.hook || 0)}/10 · Clarity ${Number(bestScores.clarity || 0)}/10 · Offer ${Number(bestScores.offer || 0)}/10 · CTA ${Number(bestScores.cta || 0)}/10.</p><p class="small">Selection takes up to 10 active, deduplicated ads. Creative arrays are counted as variants; only the first downloadable creative is sent for multimodal analysis.</p></aside></section>
<h2>All analyzed ads</h2><div class="table-wrap"><table><thead><tr><th>Rank</th><th>Advertiser / ad</th><th>Extracted hook</th><th>Body</th><th>CTA</th><th>Days</th><th>Variants</th><th>Gemini avg</th><th>Final score</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
<h2>3 new hooks to test</h2>${hooksError ? `<p class="notice">${escapeHtml(hooksError)}. Transparent fallback hooks are shown below.</p>` : ""}${strategyNote ? `<p><strong>Test strategy:</strong> ${escapeHtml(strategyNote)}</p>` : ""}${hookCards}
<h2>Extraction notes & translations</h2>${translationRows}
<div class="limitation"><strong>Limitation:</strong> Facebook Ad Library does not provide CTR, conversions, or spend for these ads. The winner is an estimate based on longevity, variant count, and Gemini's creative assessment—not proof of performance.</div>
<footer>Generated by an n8n workflow using Apify + Gemini. Open this HTML in a browser and print to PDF. Media is analyzed only when attached; text-only fallbacks and failed analyses are marked above.</footer>
</main></body></html>`;
const fileName = `facebook-ad-analysis-${new Date(base.generatedAt).toISOString().slice(0, 10)}.html`;
const file = await this.helpers.prepareBinaryData(Buffer.from(html, "utf8"), fileName, "text/html");
return [{ json: {
  fileName, likelyBestAd: base.winner, ads: base.ads, hooks, hooksError,
  strategyNote, generatedAt: base.generatedAt
}, binary: { data: file } }];