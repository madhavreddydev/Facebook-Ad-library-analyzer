// SAMPLE FIELD MAP: update these path lists when sample_ad.json is available.
// Paths are checked in order. All other nodes use normalized names.
const cfg = $("Assignment config").first().json;
const maxAds = Number(cfg.maxUniqueAds || 10);
const now = Date.now();

const pick = (obj, paths) => {
  for (const path of paths) {
    let value = obj;
    for (const key of path.split(".")) {
      if (value === null || value === undefined) break;
      value = value[key];
    }
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
};

const text = (value) => {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(" ");
  if (typeof value === "object") {
    for (const key of ["text", "body", "title", "name", "value"]) {
      if (value[key] !== undefined && value[key] !== value) {
        const nested = text(value[key]);
        if (nested) return nested;
      }
    }
  }
  return "";
};

const parseDate = (value) => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number" || /^\d{9,13}$/.test(String(value))) {
    const n = Number(value);
    const date = new Date(n < 100000000000 ? n * 1000 : n);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const asArray = (value) => Array.isArray(value) ? value : [];

let rawAds = [];
for (const item of $input.all()) {
  const json = item.json;
  if (Array.isArray(json)) rawAds.push(...json);
  else if (Array.isArray(json.items)) rawAds.push(...json.items);
  else if (Array.isArray(json.data)) rawAds.push(...json.data);
  else rawAds.push(json);
}
rawAds = rawAds.filter((ad) => ad && typeof ad === "object");

const seen = new Set();
const normalized = [];

for (const raw of rawAds) {
  const snapshot = pick(raw, ["snapshot", "adSnapshot", "ad_snapshot"]) || raw;
  const cards = asArray(pick(snapshot, ["cards"]));
  const videos = asArray(pick(snapshot, ["videos"]));
  const images = asArray(pick(snapshot, ["images"]));
  const firstCard = cards[0] || {};

  const adId = text(pick(raw, [
    "adArchiveID", "adArchiveId", "ad_archive_id", "adID", "adId", "id"
  ]));

  const activeValue = pick(raw, [
    "isActive", "is_active", "active", "snapshot.isActive", "snapshot.is_active"
  ]);
  const endDate = parseDate(pick(raw, [
    "endDateFormatted", "end_date_formatted", "endDate", "end_date", "snapshot.endDate"
  ]));
  let isActive;
  if (typeof activeValue === "boolean") isActive = activeValue;
  else if (typeof activeValue === "string") {
    isActive = !["false", "0", "inactive", "no"].includes(activeValue.toLowerCase());
  } else {
    // Active-only URLs can omit the flag. A past end date means inactive.
    isActive = !endDate || endDate.getTime() >= now;
  }
  if (!isActive) continue;

  const pageName = text(pick(snapshot, ["pageName", "page_name", "page.name"]))
    || text(pick(raw, ["pageName", "page_name"]))
    || "Unknown advertiser";

  const body = text(pick(snapshot, ["body.text", "body"]))
    || text(pick(raw, ["body.text", "body", "ad_creative_bodies.0"]))
    || text(pick(firstCard, ["body", "body.text"]));

  const title = text(pick(snapshot, ["title", "linkDescription", "link_description"]))
    || text(pick(raw, ["title", "ad_creative_link_titles.0"]))
    || text(pick(firstCard, ["title", "linkDescription", "link_description"]));

  const cta = text(pick(snapshot, ["ctaText", "cta_text", "ctaType", "cta_type"]))
    || text(pick(raw, ["ctaText", "cta_text", "ctaType", "cta_type"]))
    || text(pick(firstCard, ["ctaText", "cta_text", "ctaType", "cta_type"]));

  const linkUrl = text(pick(snapshot, ["linkUrl", "link_url"]))
    || text(pick(firstCard, ["linkUrl", "link_url"]))
    || text(pick(raw, ["linkUrl", "link_url"]));

  const startDate = parseDate(pick(raw, [
    "startDateFormatted", "start_date_formatted", "startDate", "start_date", "snapshot.startDate"
  ]));
  const effectiveEnd = endDate && endDate.getTime() < now ? endDate : new Date(now);
  const daysRunning = startDate
    ? Math.max(0, Math.floor((effectiveEnd.getTime() - startDate.getTime()) / 86400000))
    : 0;

  const collationCount = Number(pick(raw, ["collationCount", "collation_count", "ads_count"])) || 0;
  const variantCount = Math.max(1, cards.length, videos.length, images.length, collationCount);

  let mediaUrl = "";
  let mediaType = "none";
  let mediaMime = "";
  const mediaSources = [...cards, ...videos, ...images];
  for (const media of mediaSources) {
    const candidate = text(pick(media, [
      "videoHdUrl", "video_hd_url", "videoSdUrl", "video_sd_url", "videoUrl", "video_url"
    ]));
    if (candidate) {
      mediaUrl = candidate;
      mediaType = "video";
      mediaMime = "video/mp4";
      break;
    }
  }
  if (!mediaUrl) {
    for (const media of mediaSources) {
      const candidate = text(pick(media, [
        "originalImageUrl", "original_image_url", "resizedImageUrl",
        "resized_image_url", "imageUrl", "image_url", "url",
        "videoPreviewImageUrl", "video_preview_image_url"
      ]));
      if (candidate) {
        mediaUrl = candidate;
        mediaType = "image";
        mediaMime = /\.png(?:\?|$)/i.test(candidate) ? "image/png" : "image/jpeg";
        break;
      }
    }
  }

  const libraryUrl = text(pick(raw, ["adLibraryUrl", "ad_library_url", "url"]))
    || (adId ? `https://www.facebook.com/ads/library/?id=${encodeURIComponent(adId)}` : "");

  const dedupeKey = adId || [pageName, title, body, startDate?.toISOString()].join("|").toLowerCase();
  if (seen.has(dedupeKey)) continue;
  seen.add(dedupeKey);

  normalized.push({
    adId: adId || `unknown-${normalized.length + 1}`,
    adLibraryUrl: libraryUrl,
    pageName,
    title,
    body,
    cta,
    linkUrl,
    displayFormat: text(pick(snapshot, ["displayFormat", "display_format"])) || mediaType,
    startDate: startDate ? startDate.toISOString() : "",
    endDate: endDate ? endDate.toISOString() : "",
    daysRunning,
    variantCount,
    mediaType,
    mediaMime,
    mediaUrl,
    mediaStatus: mediaUrl ? "Pending download" : "Text only — no media URL",
    rawAdsSeen: rawAds.length,
    activeUniqueAtSelection: 0
  });
}

normalized.sort((a, b) =>
  b.daysRunning - a.daysRunning ||
  b.variantCount - a.variantCount ||
  a.adId.localeCompare(b.adId)
);

const selected = normalized.slice(0, maxAds);
for (const ad of selected) ad.activeUniqueAtSelection = normalized.length;

if (!selected.length) {
  throw new Error("Apify returned no active, unique ads. Check the Ad Library URL and field map.");
}

return selected.map((ad) => ({ json: ad }));