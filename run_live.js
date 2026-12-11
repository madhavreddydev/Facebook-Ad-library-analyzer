const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { buildOutput, writeOutput } = require('./export_output');

const ROOT = __dirname;
const RUNS = path.join(ROOT, 'runs');
const ANALYSES = path.join(RUNS, 'analyses');
fs.mkdirSync(ANALYSES, { recursive: true });

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) throw new Error('GEMINI_API_KEY is not set');
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readCode = (name) => fs.readFileSync(path.join(ROOT, 'code', name), 'utf8');

async function runCode(file, inputItems, refs, helpers = {}) {
  const context = {
    $input: {
      all: () => inputItems,
      item: inputItems[0],
      first: () => inputItems[0],
      last: () => inputItems[inputItems.length - 1]
    },
    $: (name) => ({
      first: () => refs[name][0],
      last: () => refs[name][refs[name].length - 1],
      item: refs[name][0],
      all: () => refs[name],
      itemMatching: (i) => refs[name][i]
    }),
    console, Buffer, JSON, Date, Math, Number, String, Object, Array, RegExp, Error,
    encodeURIComponent, setTimeout, clearTimeout,
    this: { helpers }
  };
  context.helpers = helpers;
  return vm.runInNewContext(`(async () => {\n${readCode(file)}\n})()`, context, { filename: file });
}

async function callGemini(body, label) {
  const attempts = 7;
  let lastError = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'x-goog-api-key': API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const text = await response.text();
      if (response.ok) {
        console.log(`${label}: HTTP ${response.status} on attempt ${attempt}`);
        return JSON.parse(text);
      }
      lastError = `HTTP ${response.status}: ${text.slice(0, 500)}`;
      // Retry transient capacity/rate errors. Mark all other errors without retrying.
      if (![429, 500, 502, 503, 504].includes(response.status)) break;
    } catch (error) {
      lastError = error.message;
    }
    if (attempt < attempts) {
      const delay = Math.min(60000, 5000 * Math.pow(2, attempt - 1));
      console.log(`${label}: ${lastError}; retrying in ${delay / 1000}s`);
      await sleep(delay);
    }
  }
  throw new Error(`${label}: ${lastError}`);
}

(async () => {
  const ads = JSON.parse(fs.readFileSync(path.join(RUNS, 'normalized-ads.json'), 'utf8'));
  const media = JSON.parse(fs.readFileSync(path.join(RUNS, 'media-preflight.json'), 'utf8'));
  const mediaById = new Map(media.map((item) => [item.adId, item]));
  const cfg = {
    adLibraryUrl: 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&is_targeted_country=false&media_type=all&q=%22MySivi%22&search_type=keyword_exact_phrase&sort_data[mode]=total_impressions&sort_data[direction]=desc',
    mediaInlineLimitBytes: 14680064,
    waitSeconds: 15,
    geminiModel: MODEL,
    reportTitle: 'Facebook Ad Library Analyzer'
  };

  const extracted = [];
  for (let i = 0; i < ads.length; i++) {
    const ad = ads[i];
    const adMedia = mediaById.get(ad.adId);
    const binary = {};
    const helpers = {};
    if (adMedia?.localPath && fs.existsSync(adMedia.localPath)) {
      const buffer = fs.readFileSync(adMedia.localPath);
      binary.data = {
        id: `local-${ad.adId}`,
        mimeType: adMedia.downloadedMimeType || 'video/mp4',
        fileName: path.basename(adMedia.localPath),
        fileSize: buffer.length
      };
      helpers.getBinaryDataBuffer = async () => buffer;
    }
    const built = await runCode('build_request.js', [{ json: {}, binary }], {
      'Loop Over Items': [{ json: ad }],
      'Assignment config': [{ json: cfg }]
    }, helpers);
    const request = built[0].json;
    const cachePath = path.join(ANALYSES, `${ad.adId}.json`);
    let parsed;
    if (fs.existsSync(cachePath) && process.env.FORCE_REANALYSIS !== '1') {
      parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      console.log(`${i + 1}/${ads.length} ${ad.adId}: using cached analysis`);
    } else {
      try {
        const response = await callGemini(request.geminiBody, `${i + 1}/${ads.length} ${ad.adId}`);
        const result = await runCode('parse_analysis.js', [{ json: response }], {
          'Build Gemini request': [{ json: request }],
          'Assignment config': [{ json: cfg }]
        });
        parsed = result[0].json;
      } catch (error) {
        parsed = {
          ...ad,
          mediaStatus: request.mediaStatus,
          analysis: {
            hook: '', body: '', cta: '', language: 'Unknown', english_translation: '',
            scores: { hook: 0, clarity: 0, offer: 0, cta: 0 }, reason: `Analysis failed: ${error.message}`
          },
          analysisError: `Analysis failed: ${error.message}`,
          rawModelText: ''
        };
      }
      fs.writeFileSync(cachePath, JSON.stringify(parsed, null, 2));
    }
    extracted.push(parsed);
    console.log(`   hook: ${(parsed.analysis?.hook || parsed.analysisError || '').slice(0, 130)}`);
    if (i < ads.length - 1) await sleep(15000);
  }

  const scored = await runCode('score_rank.js', extracted.map((json) => ({ json })), {
    'Assignment config': [{ json: cfg }]
  });
  const ranked = scored[0].json;
  fs.writeFileSync(path.join(RUNS, 'ranked-results.json'), JSON.stringify(ranked, null, 2));

  const hookReqResult = await runCode('build_hooks_request.js', [{ json: ranked }], {
    'Assignment config': [{ json: cfg }]
  });
  let hooksResponse;
  try {
    hooksResponse = await callGemini(hookReqResult[0].json.geminiBody, '3 hooks to test');
  } catch (error) {
    hooksResponse = { error: { message: error.message } };
  }
  fs.writeFileSync(path.join(RUNS, 'hooks-response.json'), JSON.stringify(hooksResponse, null, 2));

  let reportFile;
  const reportHelpers = {
    prepareBinaryData: async (buffer, fileName, mimeType) => {
      reportFile = { buffer, fileName, mimeType };
      return { fileName, mimeType, data: '' };
    }
  };
  const report = await runCode('report.js', [{ json: hooksResponse }], {
    'Score + rank': [{ json: ranked }],
    'Assignment config': [{ json: cfg }]
  }, reportHelpers);
  const fileName = reportFile?.fileName || `facebook-ad-analysis-${new Date().toISOString().slice(0, 10)}.html`;
  fs.writeFileSync(path.join(RUNS, fileName), reportFile.buffer);
  fs.writeFileSync(path.join(RUNS, 'report.json'), JSON.stringify(report[0].json, null, 2));
  const { hooks, hooksError, strategyNote } = report[0].json;
  const outputFile = writeOutput(buildOutput({ ranked, hooks, hooksError, strategyNote, mode: 'live-gemini' }));
  console.log(`\nCompleted ${extracted.length} ads. Winner: ${ranked.winner.adId} (${ranked.winner.finalScore}/100)`);
  console.log(`Report: ${path.join(RUNS, fileName)}`);
  console.log(`Output: ${outputFile}`);
})().catch((error) => {
  console.error(error.stack || error);
  process.exit(1);
});