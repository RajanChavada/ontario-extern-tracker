// Uploads the listing in ios/AppStore to App Store Connect. Safe to re-run: every step finds before it creates.
// Never submits (asc.mjs blocks submission endpoints). Run from the repo root: node ios/AppStore/scripts/upload.mjs [step ...]
import fs from "node:fs"; import crypto from "node:crypto";
import { get, post, patch, del, APP_ID } from "./asc.mjs";
const m = JSON.parse(fs.readFileSync("ios/AppStore/metadata/metadata.json", "utf8"));
const contract = JSON.parse(fs.readFileSync("shared/contract.json", "utf8"));
const IAP_ID = "6842624637", SHOTS = "ios/AppStore/screenshots/6.9", DISPLAY = process.env.DISPLAY_TYPE || "APP_IPHONE_67";
const rel = (type, id) => ({ data: { type, id } });
const md5 = file => crypto.createHash("md5").update(fs.readFileSync(file)).digest("hex");
const all = async p => { let out = [], next = p; while (next) { const j = await get(next); out = out.concat(j.data); next = j.links?.next?.replace("https://api.appstoreconnect.apple.com", ""); } return out; };

const appInfo = async () => (await get(`/v1/apps/${APP_ID}/appInfos`)).data.find(i => i.attributes.state !== "READY_FOR_DISTRIBUTION");
const version = async () => (await get(`/v1/apps/${APP_ID}/appStoreVersions?filter[versionString]=1.0&filter[platform]=IOS`)).data[0];
const notChina = async () => (await all("/v1/territories?limit=200")).map(t => t.id).filter(id => id !== "CHN");

// Upload one file through a reserve -> PUT parts -> commit flow. `create` reserves and returns the new resource.
async function uploadAsset(file, create, commitPath, type) {
  const buf = fs.readFileSync(file), name = file.split("/").pop();
  const res = (await create({ fileName: name, fileSize: buf.length })).data;
  for (const op of res.attributes.uploadOperations) {
    const headers = Object.fromEntries(op.requestHeaders.map(h => [h.name, h.value]));
    const r = await fetch(op.url, { method: op.method, headers, body: buf.subarray(op.offset, op.offset + op.length) });
    if (!r.ok) throw new Error(`upload part ${name} ${r.status}`);
  }
  await patch(`${commitPath}/${res.id}`, { data: { type, id: res.id, attributes: { uploaded: true, sourceFileChecksum: md5(file) } } });
  for (let i = 0; i < 40; i++) {
    const s = (await get(`${commitPath}/${res.id}`)).data.attributes.assetDeliveryState;
    if (s?.state === "COMPLETE" || s?.state === "FAILED") return `${name} ${s.state}${s.errors?.length ? " " + JSON.stringify(s.errors) : ""}`;
    await new Promise(r => setTimeout(r, 3000));
  }
  return `${name} still processing`;
}

const steps = {
  async localizations() {
    const info = await appInfo(), ver = await version(), out = [];
    const infoLocs = (await get(`/v1/appInfos/${info.id}/appInfoLocalizations`)).data;
    const infoAttrs = { name: m.name, subtitle: m.subtitle, ...(m.privacyPolicyUrl ? { privacyPolicyUrl: m.privacyPolicyUrl } : {}) };
    const verAttrs = { description: m.description.join("\n"), keywords: m.keywords, promotionalText: m.promotionalText, supportUrl: m.supportUrl, marketingUrl: m.marketingUrl };
    for (const locale of m.locales) {
      const il = infoLocs.find(l => l.attributes.locale === locale);
      if (il) await patch(`/v1/appInfoLocalizations/${il.id}`, { data: { type: "appInfoLocalizations", id: il.id, attributes: infoAttrs } });
      else await post("/v1/appInfoLocalizations", { data: { type: "appInfoLocalizations", attributes: { locale, ...infoAttrs }, relationships: { appInfo: rel("appInfos", info.id) } } });
      // Creating an appInfo localization also creates the version localization, so look it up afterwards.
      const vl = (await get(`/v1/appStoreVersions/${ver.id}/appStoreVersionLocalizations`)).data.find(l => l.attributes.locale === locale);
      if (vl) await patch(`/v1/appStoreVersionLocalizations/${vl.id}`, { data: { type: "appStoreVersionLocalizations", id: vl.id, attributes: verAttrs } });
      else await post("/v1/appStoreVersionLocalizations", { data: { type: "appStoreVersionLocalizations", attributes: { locale, ...verAttrs }, relationships: { appStoreVersion: rel("appStoreVersions", ver.id) } } });
      out.push(`${locale} ${il ? "updated" : "created"}`);
    }
    return out.join(", ");
  },
  async primaryLocale() {
    await patch(`/v1/apps/${APP_ID}`, { data: { type: "apps", id: APP_ID, attributes: { primaryLocale: "en-CA" } } });
    return "primaryLocale now " + (await get(`/v1/apps/${APP_ID}`)).data.attributes.primaryLocale;
  },
  async version() {
    const ver = await version();
    await patch(`/v1/appStoreVersions/${ver.id}`, { data: { type: "appStoreVersions", id: ver.id, attributes: { copyright: m.copyright, releaseType: m.releaseType } } });
    return `copyright + releaseType ${m.releaseType}`;
  },
  async category() {
    const info = await appInfo();
    await patch(`/v1/appInfos/${info.id}`, { data: { type: "appInfos", id: info.id, relationships: { primaryCategory: rel("appCategories", m.primaryCategory) } } });
    return m.primaryCategory;
  },
  async ageRating() {
    const info = await appInfo(), id = (await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`)).data.id;
    const NONE = ["alcoholTobaccoOrDrugUseOrReferences", "contests", "gamblingSimulated", "gunsOrOtherWeapons", "medicalOrTreatmentInformation", "profanityOrCrudeHumor",
      "sexualContentGraphicAndNudity", "sexualContentOrNudity", "horrorOrFearThemes", "matureOrSuggestiveThemes", "violenceCartoonOrFantasy", "violenceRealisticProlongedGraphicOrSadistic", "violenceRealistic"];
    const NO = ["advertising", "gambling", "healthOrWellnessTopics", "lootBox", "messagingAndChat", "parentalControls", "ageAssurance", "userGeneratedContent", "unrestrictedWebAccess", "socialMedia"];
    const attributes = Object.fromEntries([...NONE.map(k => [k, "NONE"]), ...NO.map(k => [k, false])]);
    await patch(`/v1/ageRatingDeclarations/${id}`, { data: { type: "ageRatingDeclarations", id, attributes } });
    return "all NONE / false";
  },
  async screenshots() {
    const ver = await version(), files = fs.readdirSync(SHOTS).filter(f => f.endsWith(".png")).sort(), out = [];
    for (const vl of (await get(`/v1/appStoreVersions/${ver.id}/appStoreVersionLocalizations`)).data.filter(l => m.locales.includes(l.attributes.locale))) {
      let set = (await get(`/v1/appStoreVersionLocalizations/${vl.id}/appScreenshotSets`)).data.find(s => s.attributes.screenshotDisplayType === DISPLAY);
      set ??= (await post("/v1/appScreenshotSets", { data: { type: "appScreenshotSets", attributes: { screenshotDisplayType: DISPLAY }, relationships: { appStoreVersionLocalization: rel("appStoreVersionLocalizations", vl.id) } } })).data;
      // Keep a screenshot only if the same file, byte for byte, is still in the folder. Delete the rest.
      const have = new Set();
      for (const s of (await get(`/v1/appScreenshotSets/${set.id}/appScreenshots`)).data) {
        const f = s.attributes.fileName;
        if (files.includes(f) && s.attributes.sourceFileChecksum === md5(`${SHOTS}/${f}`)) { have.add(f); continue; }
        await del(`/v1/appScreenshots/${s.id}`);
        out.push(`${vl.attributes.locale} deleted ${f}`);
      }
      for (const f of files.filter(f => !have.has(f)))
        out.push(`${vl.attributes.locale} ` + await uploadAsset(`${SHOTS}/${f}`, a => post("/v1/appScreenshots", { data: { type: "appScreenshots", attributes: a, relationships: { appScreenshotSet: rel("appScreenshotSets", set.id) } } }), "/v1/appScreenshots", "appScreenshots"));
      // Show them in file-name order.
      const now = (await get(`/v1/appScreenshotSets/${set.id}/appScreenshots`)).data.sort((a, b) => a.attributes.fileName.localeCompare(b.attributes.fileName));
      await patch(`/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, { data: now.map(s => ({ type: "appScreenshots", id: s.id })) });
    }
    return out.join("; ") || "already uploaded";
  },
  async appPrice() {
    const free = (await all(`/v1/apps/${APP_ID}/appPricePoints?filter[territory]=CAN&limit=200`)).find(p => Number(p.attributes.customerPrice) === 0);
    await post("/v1/appPriceSchedules", { data: { type: "appPriceSchedules", relationships: { app: rel("apps", APP_ID), baseTerritory: rel("territories", "CAN"), manualPrices: { data: [{ type: "appPrices", id: "${p0}" }] } } },
      included: [{ type: "appPrices", id: "${p0}", attributes: { startDate: null }, relationships: { appPricePoint: rel("appPricePoints", free.id) } }] });
    return "Free, base territory CAN";
  },
  async availability() {
    const ids = await notChina();
    await post("/v2/appAvailabilities", { data: { type: "appAvailabilities", attributes: { availableInNewTerritories: true }, relationships: { app: rel("apps", APP_ID),
      territoryAvailabilities: { data: [...ids, "CHN"].map(t => ({ type: "territoryAvailabilities", id: `\${${t}}` })) } } },
      included: [...ids, "CHN"].map(t => ({ type: "territoryAvailabilities", id: `\${${t}}`, attributes: { available: t !== "CHN" }, relationships: { territory: rel("territories", t) } })) });
    return `${ids.length} territories, CHN off`;
  },
  async iapLocalization() {
    const have = (await get(`/v2/inAppPurchases/${IAP_ID}/inAppPurchaseLocalizations`)).data, out = [];
    for (const locale of m.locales) {
      const attributes = { name: m.iap.displayName, description: m.iap.description }, l = have.find(x => x.attributes.locale === locale);
      if (l) await patch(`/v1/inAppPurchaseLocalizations/${l.id}`, { data: { type: "inAppPurchaseLocalizations", id: l.id, attributes } });
      else await post("/v1/inAppPurchaseLocalizations", { data: { type: "inAppPurchaseLocalizations", attributes: { locale, ...attributes }, relationships: { inAppPurchaseV2: rel("inAppPurchases", IAP_ID) } } });
      out.push(`${locale} ${l ? "updated" : "created"}`);
    }
    await patch(`/v2/inAppPurchases/${IAP_ID}`, { data: { type: "inAppPurchases", id: IAP_ID, attributes: { reviewNote: m.iap.reviewNote } } });
    return out.join(", ") + ", reviewNote set";
  },
  async iapPrice() {
    const cents = contract.pass.priceCents / 100;
    const pp = (await all(`/v2/inAppPurchases/${IAP_ID}/pricePoints?filter[territory]=CAN&limit=200`)).find(p => Number(p.attributes.customerPrice) === cents);
    await post("/v1/inAppPurchasePriceSchedules", { data: { type: "inAppPurchasePriceSchedules", relationships: { inAppPurchase: rel("inAppPurchases", IAP_ID), baseTerritory: rel("territories", "CAN"),
      manualPrices: { data: [{ type: "inAppPurchasePrices", id: "${p0}" }] } } },
      included: [{ type: "inAppPurchasePrices", id: "${p0}", attributes: { startDate: null }, relationships: { inAppPurchaseV2: rel("inAppPurchases", IAP_ID), inAppPurchasePricePoint: rel("inAppPurchasePricePoints", pp.id) } }] });
    return `CA$${pp.attributes.customerPrice}, base CAN`;
  },
  async iapAvailability() {
    const ids = await notChina();
    await post("/v1/inAppPurchaseAvailabilities", { data: { type: "inAppPurchaseAvailabilities", attributes: { availableInNewTerritories: true }, relationships: { inAppPurchase: rel("inAppPurchases", IAP_ID),
      availableTerritories: { data: ids.map(id => ({ type: "territories", id })) } } } });
    return `${ids.length} territories, CHN off`;
  },
  async iapScreenshot() {
    let replaced = "";
    try {
      const s = (await get(`/v2/inAppPurchases/${IAP_ID}/appStoreReviewScreenshot`)).data;
      if (s && s.attributes.sourceFileChecksum === md5(m.iap.reviewScreenshot)) return `already there: ${s.attributes.fileName} ${s.attributes.assetDeliveryState?.state}`;
      if (s) { await del(`/v1/inAppPurchaseAppStoreReviewScreenshots/${s.id}`); replaced = "replaced old one, "; }
    } catch {}
    return replaced + await uploadAsset(m.iap.reviewScreenshot, a => post("/v1/inAppPurchaseAppStoreReviewScreenshots", { data: { type: "inAppPurchaseAppStoreReviewScreenshots", attributes: a, relationships: { inAppPurchaseV2: rel("inAppPurchases", IAP_ID) } } }),
      "/v1/inAppPurchaseAppStoreReviewScreenshots", "inAppPurchaseAppStoreReviewScreenshots");
  },
  async reviewDetail() {
    const ver = await version(), attributes = { notes: m.reviewNotes.join("\n"), demoAccountRequired: false, contactFirstName: "Rajan", contactLastName: "Chavada", contactEmail: contract.brand.contactEmail };
    let d; try { d = (await get(`/v1/appStoreVersions/${ver.id}/appStoreReviewDetail`)).data; } catch {}
    if (d) await patch(`/v1/appStoreReviewDetails/${d.id}`, { data: { type: "appStoreReviewDetails", id: d.id, attributes } });
    else await post("/v1/appStoreReviewDetails", { data: { type: "appStoreReviewDetails", attributes, relationships: { appStoreVersion: rel("appStoreVersions", ver.id) } } });
    return `notes set, demoAccountRequired false, contact phone NOT set`;
  },
};

for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(steps)) {
  try { console.log(`ok   ${name}: ${await steps[name]()}`); } catch (e) { console.log(`FAIL ${name}: ${e.message}`); }
}
