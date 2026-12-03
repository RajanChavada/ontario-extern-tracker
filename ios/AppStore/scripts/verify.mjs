// GET-only check of what is in App Store Connect now. Prints Markdown for UPLOAD_REPORT.md.
// Run from the repo root: node ios/AppStore/scripts/verify.mjs
import { get, APP_ID } from "./asc.mjs";
const IAP_ID = "6842624637";
const safe = async p => { try { return await get(p); } catch (e) { return { error: e.message.slice(0, 200) }; } };
const out = [], say = s => out.push(s);

const app = (await get(`/v1/apps/${APP_ID}`)).data.attributes;
say(`- App: ${app.name}, bundle ${app.bundleId}, SKU ${app.sku}, primary locale **${app.primaryLocale}**`);
const info = (await get(`/v1/apps/${APP_ID}/appInfos?include=primaryCategory`)).data[0];
say(`- Primary category: **${info.relationships.primaryCategory.data?.id ?? "not set"}**. Age rating: **${info.attributes.appStoreAgeRating}**`);
for (const l of (await get(`/v1/appInfos/${info.id}/appInfoLocalizations`)).data) {
  const a = l.attributes;
  say(`- App info ${a.locale}: name "${a.name}", subtitle "${a.subtitle}", privacyPolicyUrl ${a.privacyPolicyUrl ?? "**empty**"}`);
}
const ver = (await get(`/v1/apps/${APP_ID}/appStoreVersions?include=build`)).data[0], va = ver.attributes;
say(`- Version ${va.versionString}: state ${va.appStoreState}, releaseType **${va.releaseType}**, copyright "${va.copyright}", build attached: ${ver.relationships.build.data?.id ?? "**none**"}`);
for (const l of (await get(`/v1/appStoreVersions/${ver.id}/appStoreVersionLocalizations`)).data) {
  const a = l.attributes;
  say(`- Version text ${a.locale}: description ${a.description?.length ?? 0} chars, keywords ${a.keywords?.length ?? 0} chars, promo ${a.promotionalText?.length ?? 0} chars, support ${a.supportUrl}, marketing ${a.marketingUrl}`);
  for (const s of (await get(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets`)).data) {
    const shots = (await get(`/v1/appScreenshotSets/${s.id}/appScreenshots`)).data;
    const states = shots.map(x => x.attributes.assetDeliveryState?.state);
    say(`  - Screenshots ${s.attributes.screenshotDisplayType}: ${shots.length}, states ${[...new Set(states)].join(", ")} (${shots.map(x => x.attributes.fileName).join(", ")})`);
  }
}
const review = await safe(`/v1/appStoreVersions/${ver.id}/appStoreReviewDetail`);
say(`- App Review details: ${review.data ? "set" : "**not set** (" + (review.error ?? "none") + ")"}`);
const price = await safe(`/v1/appPriceSchedules/${APP_ID}/manualPrices?include=appPricePoint,territory`);
const apt = price.included?.find(i => i.type === "appPricePoints");
say(`- App price: ${apt ? `customer price ${apt.attributes.customerPrice} in ${price.included.find(i => i.type === "territories")?.id ?? "base territory"}` : price.error}`);
const avail = await safe(`/v1/apps/${APP_ID}/appAvailabilityV2`);
if (avail.data) {
  let terr = [], next = `/v2/appAvailabilities/${avail.data.id}/territoryAvailabilities?limit=200&include=territory`;
  while (next) { const j = await get(next); terr = terr.concat(j.data); next = j.links?.next?.replace("https://api.appstoreconnect.apple.com", ""); }
  const on = terr.filter(t => t.attributes.available).length, chn = terr.find(t => t.relationships.territory.data.id === "CHN");
  say(`- App availability: ${on} territories available, China mainland available: ${chn?.attributes.available}, new territories: ${avail.data.attributes.availableInNewTerritories}`);
} else say(`- App availability: ${avail.error}`);

const iap = (await get(`/v2/inAppPurchases/${IAP_ID}`)).data.attributes;
say(`- IAP ${iap.productId}: **${iap.state}**, ${iap.inAppPurchaseType}, review note ${iap.reviewNote ? "set" : "empty"}`);
for (const l of (await get(`/v2/inAppPurchases/${IAP_ID}/inAppPurchaseLocalizations`)).data) say(`  - ${l.attributes.locale}: "${l.attributes.name}" / "${l.attributes.description}"`);
const ps = await safe(`/v1/inAppPurchasePriceSchedules/${IAP_ID}/manualPrices?include=inAppPurchasePricePoint,territory`);
const pp = ps.included?.find(i => i.type === "inAppPurchasePricePoints");
say(`  - Price: ${pp ? `${pp.attributes.customerPrice} in ${ps.included.find(i => i.type === "territories")?.id ?? "base territory"}` : ps.error}`);
const shot = await safe(`/v2/inAppPurchases/${IAP_ID}/appStoreReviewScreenshot`);
say(`  - Review screenshot: ${shot.data ? `${shot.data.attributes.fileName} ${shot.data.attributes.assetDeliveryState?.state}` : "none"}`);
const ia = await safe(`/v2/inAppPurchases/${IAP_ID}/inAppPurchaseAvailability`);
if (ia.data) { const t = await get(`/v1/inAppPurchaseAvailabilities/${ia.data.id}/availableTerritories?limit=200`); say(`  - Availability: ${t.data.length} territories, includes CHN: ${t.data.some(x => x.id === "CHN")}`); }

const builds = (await get(`/v1/builds?filter[app]=${APP_ID}&include=preReleaseVersion&limit=10`));
if (!builds.data.length) say("- Builds: none visible yet");
for (const b of builds.data) {
  const pre = builds.included?.find(i => i.id === b.relationships.preReleaseVersion.data?.id)?.attributes.version;
  say(`- Build ${pre} (${b.attributes.version}): processing **${b.attributes.processingState}**, usesNonExemptEncryption ${b.attributes.usesNonExemptEncryption}, uploaded ${b.attributes.uploadedDate}`);
}
console.log(out.join("\n"));
