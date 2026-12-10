# Facebook Ad Library Analyzer — n8n

An importable n8n workflow that scrapes up to 20 Facebook Ad Library results, selects at most 10 active unique ads, extracts and scores each creative with Gemini, ranks the ads, suggests three grounded hooks, and outputs a browser-printable HTML report.

## Deliverables

- `workflow.json` — import into n8n. No API keys are stored in it.
- `sample-report.html` — synthetic preview only; replace by running the workflow.
- `sample-report.pdf` — synthetic preview only; regenerate from the real report before submission.
- `code/` — human-readable copies of the Code node logic.
- `test_workflow.js` — local synthetic test harness (not part of the n8n import).
- `sample_ad.json` — sanitized field-name reference captured from the live MySivi actor response.

## 1. Start n8n

```bash
npx n8n
```

Open the local URL shown by n8n, then import `workflow.json`.

## 2. Add credentials (not values in the JSON)

Create two **Header Auth** credentials in n8n and select them in the nodes below.

| Credential name | Header name | Header value |
|---|---|---|
| `Apify Header Auth` | `Authorization` | `Bearer <APIFY_TOKEN>` |
| `Gemini Header Auth` | `x-goog-api-key` | `<GEMINI_API_KEY>` |

Nodes using them:

- `Apify | Run actor + get items` → Apify Header Auth
- `Gemini | Extract + score ad` → Gemini Header Auth
- `Gemini | 3 hooks to test` → Gemini Header Auth

Do not put keys in the Set node, Code nodes, sticky notes, or exported JSON.

## 3. Configure and run

1. Open **Assignment config**. It is preconfigured with the MySivi India active-ads URL supplied for this assignment.
2. Confirm the URL uses the intended country, active status, and exact-phrase search. No URL edit is needed unless the assignment link changes.
3. Check that `geminiModel` matches the exact model available to your free API key. The brief specifies `gemini-3.8-flash`, so that is the default.
4. Execute **When clicking ‘Test workflow’**.
5. Wait for the loop: each ad is followed by a 15-second wait. Ten ads can take several minutes, especially with video.

## 4. Reconcile `sample_ad.json` before the real run

`sample_ad.json` was captured from the live MySivi scrape and is included in the project. The mapper was checked against its actual fields, including `adArchiveID`, `isActive`, `startDateFormatted`, `endDateFormatted`, `snapshot.body.text`, `snapshot.cards`, and media URLs.

Before recording:

1. Open **Filter, dedupe + select 10**.
2. Review the path lists under `SAMPLE FIELD MAP` against `sample_ad.json`.
3. If the actor schema changes, update only those path lists. The rest of the workflow consumes normalized fields and should not need changes.
4. Run the Apify node alone and inspect one item, then run the full workflow.

## 5. Download the report and make the PDF

1. Open **Build downloadable HTML report** after a successful run.
2. Download the `data` binary file named `facebook-ad-analysis-YYYY-MM-DD.html`.
3. Open it in Chrome or Safari.
4. Verify the winner, all ad rows, failures/text-only labels, translations, and three hooks.
5. Print → Save as PDF. The report includes a landscape print layout.
6. Replace the synthetic `sample-report.html` and `sample-report.pdf` in this folder with the real outputs before submitting.

## Processing behavior

- **Selection:** filters obvious inactive/ended ads, deduplicates by ad archive ID, sorts by days running and variants, and keeps 10.
- **Days running:** UTC start date to today (or end date when ended).
- **Variants:** maximum of creative card/video/image arrays and the actor’s collation count, with at least one variant per unique ad.
- **Media:** downloads the first available video or image. Videos/images up to 14 MB are base64-inlined for Gemini; larger media falls back to text only.
- **Failures:** download failures and Gemini failures are marked on that ad; the loop continues.
- **Score:** `40% × days/maxDays + 30% × variants/maxVariants + 30% × (average Gemini score/10)`. The report displays this on a 0–100 scale.
- **Per-ad Gemini fields:** `hook`, `body`, `cta`, `language`, `english_translation`, `scores.hook`, `scores.clarity`, `scores.offer`, `scores.cta`, `reason`.

## Live demo checklist

- Show `Assignment config` with the preconfigured MySivi URL but no keys.
- Show the Apify credential screen with values masked.
- Run once, then inspect a normalized ad and one Gemini response.
- Explain why one ad was selected as likely best using all three score components.
- Show the generated report and print it to PDF.
- Mention the limitation: no CTR, conversions, or spend data; the winner is an estimate.

## Validation already performed

`node test_workflow.js` passes synthetic checks for active filtering, deduplication, variant counting, scoring, per-ad failure continuation, three-hook parsing, and HTML generation. `workflow.json` also passes JSON/connection/credential checks and embedded JavaScript syntax checks, and imports into an isolated n8n instance (`n8n@1.123.106`). The sample PDF/HTML use synthetic data and are not evidence of a live run.