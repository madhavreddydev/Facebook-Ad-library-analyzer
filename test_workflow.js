const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const nodes = {};
let inputItems = [];
let context = {};
const binaryStore = {};

function load(name, file) {
  const code = fs.readFileSync(path.join(ROOT, 'code', file), 'utf8');
  nodes[name] = { code, file };
}

async function execute(name, items) {
  const previous = inputItems;
  inputItems = items;
  let contextValue;
  const contextObj = {
    $input: {
      all: () => inputItems,
      item: inputItems[0],
      first: () => inputItems[0]
    },
    $: (nodeName) => ({
      first: () => context[nodeName][0],
      item: context[nodeName][0]
    }),
    $json: inputItems[0]?.json || {},
    $binary: inputItems[0]?.binary || {},
    console,
    Buffer,
    JSON,
    Date,
    Math,
    Number,
    String,
    Object,
    Array,
    RegExp,
    Error,
    encodeURIComponent,
    this: null
  };
  const helpers = {
    getBinaryDataBuffer: async (index, key) => binaryStore[inputItems[index].binary[key].id],
    prepareBinaryData: async (buffer, fileName, mimeType) => {
      const id = `binary-${Object.keys(binaryStore).length + 1}`;
      binaryStore[id] = buffer;
      return { id, fileName, mimeType, data: '' };
    }
  };
  contextObj.this = { helpers };
  contextObj.helpers = helpers;
  const wrapped = `(async () => {\n${nodes[name].code}\n})()`;
  contextValue = await vm.runInNewContext(wrapped, contextObj, { filename: nodes[name].file });
  inputItems = previous;
  if (!contextValue) throw new Error(`${name} returned no value`);
  context[name] = contextValue;
  return contextValue;
}

(async () => {
  load('Assignment config', 'normalize.js');
  load('Filter, dedupe + select 10', 'normalize.js');
  load('Build Gemini request', 'build_request.js');
  load('Parse analysis + keep going', 'parse_analysis.js');
  load('Score + rank', 'score_rank.js');
  load('Build hook-test brief', 'build_hooks_request.js');
  load('Build downloadable HTML report', 'report.js');
  context['Assignment config'] = [{ json: {
    adLibraryUrl: 'https://www.facebook.com/ads/library/?active_status=active&q=example',
    maxUniqueAds: 10,
    mediaInlineLimitBytes: 14680064,
    waitSeconds: 15,
    geminiModel: 'gemini-3.8-flash',
    reportTitle: 'Facebook Ad Library Analyzer'
  }}];

  const now = Math.floor(Date.now() / 1000);
  const raw = [
    {
      adArchiveID: '111', startDate: now - 40 * 86400,
      snapshot: {
        pageName: 'Aster Skin', body: { text: 'SPF that leaves no white cast. Try the gel for 30 days.' },
        title: 'No white cast. No sticky finish.', ctaText: 'Shop now', displayFormat: 'VIDEO',
        videos: [{ videoHdUrl: 'https://example.test/video.mp4' }], cards: []
      }
    },
    {
      adArchiveID: '111', startDate: now - 40 * 86400,
      snapshot: { pageName: 'Aster Skin', body: { text: 'duplicate' }, title: 'duplicate' }
    },
    {
      adArchiveID: '222', startDate: now - 20 * 86400,
      snapshot: {
        pageName: 'Aster Skin', body: { text: 'Finally: a sunscreen you will actually reapply.' },
        title: 'Your 2 PM reapplication, solved', ctaText: 'Learn more', displayFormat: 'IMAGE',
        images: [{ originalImageUrl: 'https://example.test/image.jpg' }],
        cards: [{ title: 'A' }, { title: 'B' }]
      }
    },
    {
      adArchiveID: '333', startDate: now - 10 * 86400, endDate: now - 86400,
      snapshot: { pageName: 'Ended advertiser', body: { text: 'should be excluded' } }
    }
  ];

  const normalized = await execute('Filter, dedupe + select 10', [{ json: raw }]);
  if (normalized.length !== 2) throw new Error(`Expected 2 active unique ads, got ${normalized.length}`);
  if (normalized[0].json.adId !== '111' || normalized[0].json.daysRunning < 39) {
    throw new Error('Normalization did not preserve IDs/days');
  }
  if (normalized[1].json.variantCount !== 2) throw new Error('Variant count failed');

  // Each iteration has one current item in Loop Over Items.
  const extracted = [];
  for (let i = 0; i < normalized.length; i++) {
    const ad = normalized[i].json;
    context['Loop Over Items'] = [normalized[i]];
    const built = await execute('Build Gemini request', [{ json: {}, binary: { data: { id: 'unused' } } }]);
    if (built[0].json.geminiBody.generationConfig.responseMimeType !== 'application/json') {
      throw new Error('Gemini JSON MIME type not set');
    }
    let gemini;
    if (i === 0) {
      gemini = [{ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({
        hook: 'Close-up of gel disappearing on skin. “No white cast.”',
        body: 'A lightweight SPF gel positioned for daily reapplication without a sticky finish.',
        cta: 'Spoken “try it for 30 days” + Shop now button',
        language: 'English', english_translation: 'Already in English',
        scores: { hook: 8, clarity: 9, offer: 7, cta: 8 },
        reason: 'The visible texture demonstration supports the specific no-white-cast promise.'
      }) }] } }] } }];
    } else {
      gemini = [{ json: { error: { message: 'Synthetic per-ad failure' } } }];
    }
    extracted.push(...await execute('Parse analysis + keep going', gemini));
  }

  const scored = await execute('Score + rank', extracted);
  const result = scored[0].json;
  if (result.ads.length !== 2) throw new Error('Scoring lost rows');
  if (result.winner.adId !== '111') throw new Error('Unexpected winner');
  const expected = 0.4 * 1 + 0.3 * 0.5 + 0.3 * 0.8;
  if (Math.abs(result.winner.finalScore01 - expected) > 0.0001) {
    throw new Error(`Score formula mismatch: got ${result.winner.finalScore01}, expected ${expected}`);
  }

  load('Build Gemini request', 'build_request.js');
  load('Parse analysis + keep going', 'parse_analysis.js');
  load('Score + rank', 'score_rank.js');
  const hookReq = await execute('Build hook-test brief', [{ json: result }]);
  if (!hookReq[0].json.geminiBody.contents[0].parts[0].text.includes('Observed ad evidence')) {
    throw new Error('Hook brief did not include ad evidence');
  }
  const hookResponse = [{ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({
    hooks: [
      { hook: 'Show the gel on one half of a face. “This is SPF with no white cast.”', angle: 'Visual proof', why_test: 'The leading ad uses visible texture proof.', based_on_ad_ids: ['111'] },
      { hook: 'Hold up the bottle at 2 PM. “Your reapplication reminder.”', angle: 'Usage moment', why_test: 'The second ad identifies reapplication as a use case.', based_on_ad_ids: ['222'] },
      { hook: 'Three fingers, one pump. “The amount you actually need.”', angle: 'Application instruction', why_test: 'Test a concrete demonstration instead of a generic product claim.', based_on_ad_ids: ['111'] }
    ], strategy_note: 'Test visible proof against a reapplication moment; both are present in the source set.'
  }) }] } }] } }];
  load('Build downloadable HTML report', 'report.js');
  const report = await execute('Build downloadable HTML report', hookResponse);
  if (report[0].json.hooks.length !== 3) throw new Error('Report lacks three hooks');
  if (report[0].json.likelyBestAd.adId !== '111') throw new Error('Report winner mismatch');
  const html = binaryStore[report[0].binary.data.id].toString();
  for (const required of ['Likely best ad', 'Synthetic per-ad failure', '3 new hooks to test', 'Limitation:', 'No white cast', 'All analyzed ads']) {
    if (!html.includes(required)) throw new Error(`Report missing: ${required}`);
  }
  const samplePath = path.join(ROOT, 'sample-report.html');
  fs.writeFileSync(samplePath, html);
  console.log('PASS: normalization, dedupe, active filter, scoring, per-ad failure, 3 hooks, HTML output');
  console.log(`Winner: ${result.winner.adId}, score ${result.winner.finalScore}/100`);
  console.log(`Sample report: ${samplePath}`);

  // Verify the exported workflow structure and credential hygiene.
  const workflow = JSON.parse(fs.readFileSync(path.join(ROOT, 'workflow.json'), 'utf8'));
  const names = new Set(workflow.nodes.map((n) => n.name));
  for (const [from, output] of Object.entries(workflow.connections)) {
    if (!names.has(from)) throw new Error(`Connection source missing: ${from}`);
    for (const branch of output.main) {
      for (const target of branch) {
        if (!names.has(target.node)) throw new Error(`Connection target missing: ${target.node}`);
      }
    }
  }
  const serialized = JSON.stringify(workflow);
  for (const forbidden of ['AIza', 'apify_api_', 'Bearer ey', 'x-goog-api-key:']) {
    if (serialized.includes(forbidden)) throw new Error(`Potential secret in workflow: ${forbidden}`);
  }
  if (workflow.connections['Loop Over Items'].main[0][0].node !== 'Score + rank') {
    throw new Error('Loop done output is not wired to Score + rank');
  }
  if (workflow.connections['Loop Over Items'].main[1][0].node !== 'Has downloadable media?') {
    throw new Error('Loop output is not wired to per-ad work');
  }
  console.log('PASS: workflow connections and credential hygiene');
})().catch((error) => {
  console.error(error.stack || error);
  process.exit(1);
});