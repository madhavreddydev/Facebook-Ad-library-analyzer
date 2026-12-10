const cfg = $("Assignment config").first().json;
const incoming = $input.item;
// The download node replaces JSON with a binary file payload, so always read
// the ad metadata from its linked Loop Over Items source.
const ad = $("Loop Over Items").item.json;
const maxBytes = Number(cfg.mediaInlineLimitBytes || 14680064);
let mediaStatus = ad.mediaStatus || "Text only — no media URL";
let inlineData = null;

if (incoming.binary && incoming.binary.data) {
  try {
    const buffer = await this.helpers.getBinaryDataBuffer(0, "data");
    if (buffer.length > maxBytes) {
      mediaStatus = `Text only — ${(buffer.length / 1048576).toFixed(1)} MB media exceeds the 14 MB limit`;
    } else if (buffer.length === 0) {
      mediaStatus = "Text only — downloaded media was empty";
    } else {
      const mimeType = incoming.binary.data.mimeType && incoming.binary.data.mimeType !== "application/octet-stream"
        ? incoming.binary.data.mimeType : ad.mediaMime;
      inlineData = { mimeType, data: buffer.toString("base64") };
      mediaStatus = `Attached ${ad.mediaType} (${(buffer.length / 1048576).toFixed(2)} MB)`;
    }
  } catch (error) {
    mediaStatus = `Text only — media read failed: ${error.message}`;
  }
} else if (ad.mediaUrl) {
  const downloadError = incoming.json?.error?.message || incoming.json?.message || "download failed";
  mediaStatus = `Text only — media download failed: ${downloadError}`;
}

const prompt = `You are a senior direct-response creative strategist extracting evidence from ONE Facebook ad. Be specific and literal. Never invent a discount, claim, visual, spoken line, or CTA.

Return ONLY valid JSON with exactly this shape:
{
  "hook": "", "body": "", "cta": "", "language": "",
  "english_translation": "",
  "scores": {"hook": 0, "clarity": 0, "offer": 0, "cta": 0},
  "reason": ""
}

Extraction rules:
- For video: hook means the first 3 seconds. Describe the opening visual and transcribe speech/screen text as closely as possible. For image ads: hook is the headline or first visible line.
- body: the core message after the hook, including concrete benefit, proof, product detail, or offer. Do not substitute generic labels such as "engaging body copy".
- cta: include spoken/on-screen wording and button text. If absent, write "No explicit CTA".
- language: primary language. english_translation: English translation of hook, body, CTA; if already English, write "Already in English".
- scores: integers 0-10 for stopping power of hook, clarity, offer strength/specificity, and CTA clarity. Score only available evidence.
- reason: one sentence naming a concrete strength or weakness useful to a creative strategist.
- If media is not attached, say nothing about unseen visuals or unheard speech. Use supplied copy only and do not claim media was reviewed.

Ad metadata and available copy:
Ad Library ID: ${ad.adId}
Advertiser: ${ad.pageName}
Format: ${ad.displayFormat}
Days running: ${ad.daysRunning}
Variants: ${ad.variantCount}
Headline: ${ad.title || "Not provided"}
Primary text: ${ad.body || "Not provided"}
Button/CTA metadata: ${ad.cta || "Not provided"}
Landing page: ${ad.linkUrl || "Not provided"}
Media handling: ${mediaStatus}
`;
const parts = [{ text: prompt }];
if (inlineData) parts.push({ inlineData });
return [{ json: {
  ad, mediaStatus,
  geminiBody: {
    contents: [{ role: "user", parts }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
  }
} }];