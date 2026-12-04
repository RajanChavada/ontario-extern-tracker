// Checks ios/AppStore/metadata/metadata.json against App Store limits and the contract's honesty rules,
// then writes one plain file per field. Run from the repo root: node ios/AppStore/scripts/check-metadata.mjs
import fs from "node:fs"; import assert from "node:assert/strict";
import { SLIDES } from "./make-slides.mjs";
const DIR = "ios/AppStore/metadata";
const m = JSON.parse(fs.readFileSync(`${DIR}/metadata.json`, "utf8"));
const h = JSON.parse(fs.readFileSync("shared/contract.json", "utf8")).honesty;
const description = m.description.join("\n"), reviewNotes = m.reviewNotes.join("\n");

assert.ok(m.name.length <= 30 && m.subtitle.length <= 30, "name/subtitle over 30");
assert.ok(m.promotionalText.length <= 170, "promo over 170");
assert.ok(description.length <= 4000, "description over 4000");
assert.ok(m.keywords.length <= 100 && !m.keywords.includes(", "), "keywords over 100 or space after comma");
assert.ok(m.iap.displayName.length <= 35 && m.iap.description.length <= 55, "IAP name/description too long");
const titleWords = new Set(`${m.name} ${m.subtitle}`.toLowerCase().split(/\s+/));
assert.deepEqual(m.keywords.split(",").filter(k => titleWords.has(k.toLowerCase())), [], "keyword repeats a title/subtitle word");

const slideText = SLIDES.map(s => `${s.head} ${s.sub}`.replace(/<[^>]+>/g, "")).join("\n");
const all = [m.name, m.subtitle, m.promotionalText, description, m.keywords, reviewNotes, m.iap.displayName, m.iap.description, m.iap.reviewNote, slideText].join("\n");
assert.ok(!/[—–]/.test(all), "em or en dash found");
let scrubbed = all; for (const a of h.allowed) scrubbed = scrubbed.split(a).join(" ");
for (const f of [...h.forbidden, ...h.appNeverMentions]) assert.ok(!new RegExp(f, "i").test(scrubbed), `forbidden phrase: ${f}`);
assert.ok(!/\$|CA\$|\d+\.\d\d/.test(slideText), "price on a slide");
assert.ok(!/\b(best|#1|number one)\b/i.test(all), "superlative claim");

const files = { "name.txt": m.name, "subtitle.txt": m.subtitle, "promotional_text.txt": m.promotionalText, "description.txt": description,
  "keywords.txt": m.keywords, "support_url.txt": m.supportUrl, "marketing_url.txt": m.marketingUrl, "privacy_url.txt": m.privacyPolicyUrl,
  "copyright.txt": m.copyright, "primary_category.txt": m.primaryCategory, "review_notes.txt": reviewNotes };
for (const [f, v] of Object.entries(files)) fs.writeFileSync(`${DIR}/${f}`, v + "\n");
console.log(`ok: name ${m.name.length}/30, subtitle ${m.subtitle.length}/30, promo ${m.promotionalText.length}/170, description ${description.length}/4000, keywords ${m.keywords.length}/100`);
