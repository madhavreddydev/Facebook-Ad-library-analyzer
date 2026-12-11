const fs = require('fs');
const path = require('path');

const OUTPUT_PATH = path.join(__dirname, 'output.json');

function buildOutput({ ranked, hooks = [], hooksError = '', strategyNote = '', mode }) {
  const params = new URL(ranked.adLibraryUrl).searchParams;
  const aiCount = ranked.ads.filter((ad) => !ad.analysisError).length;
  const ads = ranked.ads.map((ad) => {
    const analyzed = !ad.analysisError;
    return {
      rank: ad.rank,
      adId: ad.adId,
      pageName: ad.pageName,
      title: ad.title,
      body: ad.body,
      cta: ad.cta,
      adLibraryUrl: ad.adLibraryUrl,
      landingPageUrl: ad.linkUrl,
      format: ad.displayFormat,
      mediaType: ad.mediaType,
      startDate: ad.startDate || null,
      endDate: ad.endDate || null,
      daysRunning: ad.daysRunning,
      variantCount: ad.variantCount,
      finalScore: ad.finalScore,
      scoreParts: { ...ad.scoreParts, aiComponent: analyzed ? ad.scoreParts.aiComponent : null },
      aiAverage: analyzed ? ad.aiAverage : null,
      aiAnalysis: analyzed ? ad.analysis : null,
      analysisError: ad.analysisError || null
    };
  });
  return {
    query: {
      searchTerm: (params.get('q') || '').replace(/^"|"$/g, ''),
      country: params.get('country'),
      activeStatus: params.get('active_status'),
      url: ranked.adLibraryUrl
    },
    generatedAt: ranked.generatedAt,
    mode,
    summary: {
      adsScraped: ranked.rawAdsSeen,
      activeUniqueAds: ranked.activeUniqueAtSelection,
      adsRanked: ads.length,
      adsAnalyzedByAi: aiCount
    },
    scoring: {
      ...ranked.scoring,
      note: aiCount === ads.length
        ? 'All score components available.'
        : 'Ads without AI analysis get 0 for the Gemini component, so their maximum score is 70.'
    },
    likelyBestAdId: ranked.winner.adId,
    ads,
    hooks,
    hooksError: hooksError || null,
    strategyNote: strategyNote || null
  };
}

// Writes to a temp file and parses it back, so a bad run never leaves a broken output.json.
function writeOutput(data, file = OUTPUT_PATH) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  JSON.parse(fs.readFileSync(temp, 'utf8'));
  fs.renameSync(temp, file);
  return file;
}

module.exports = { buildOutput, writeOutput };
