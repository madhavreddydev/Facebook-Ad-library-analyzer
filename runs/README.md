# Live MySivi scrape artifacts

- `apify-raw.json`: 20 items returned by `apify/facebook-ads-scraper` on 2026-12-10 for the assignment's MySivi India active-ads URL.
- `normalized-ads.json`: the 10 active unique ads selected by the workflow's normalization code.

These files contain public ad data and signed Meta CDN media URLs. Media URLs expire; download fresh media through the workflow before a later demo run.

No API tokens are stored in this directory.