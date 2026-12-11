// Filters and ranks the saved scrape in runs/apify-raw.json without API keys.
// Gemini analysis and hook ideas are skipped and marked as unavailable.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { buildOutput, writeOutput } = require('./export_output');

const cfg = {
  adLibraryUrl: 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&is_targeted_country=false&media_type=all&q=%22MySivi%22&search_type=keyword_exact_phrase&sort_data[mode]=total_impressions&sort_data[direction]=desc',
  maxUniqueAds: 10,
  reportTitle: 'Facebook Ad Library Analyzer'
};

function runCode(file, items) {
  const code = fs.readFileSync(path.join(__dirname, 'code', file), 'utf8');
  return vm.runInNewContext(`(async () => {\n${code}\n})()`, {
    $input: { all: () => items, first: () => items[0] },
    $: () => ({ first: () => ({ json: cfg }) }),
    console
  }, { filename: file });
}

(async () => {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'runs', 'apify-raw.json'), 'utf8'));
  const items = (Array.isArray(raw) ? raw : [raw]).map((json) => ({ json }));
  const normalized = await runCode('normalize.js', items);
  const skipped = 'Gemini analysis skipped (offline run)';
  const ranked = (await runCode('score_rank.js', normalized.map(({ json }) => ({
    json: { ...json, analysisError: skipped }
  }))))[0].json;
  const file = writeOutput(buildOutput({
    ranked, hooksError: 'Hook generation skipped (offline run)', mode: 'offline-saved-scrape'
  }));
  console.log(`Ranked ${ranked.ads.length} ads. Output: ${file}`);
})().catch((error) => {
  console.error(error.stack || error);
  process.exit(1);
});
