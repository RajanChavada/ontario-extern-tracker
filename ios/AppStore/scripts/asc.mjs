// App Store Connect API helper. Reads the key BY PATH only and never prints it.
import crypto from "node:crypto"; import fs from "node:fs"; import os from "node:os";
const KID = process.env.ASC_KEY_ID || "N73GJUDU3L", ISS = process.env.ASC_ISSUER_ID || "617c6704-dca1-4fcf-8cbd-da7c1e452478";
const KEY = fs.readFileSync(process.env.ASC_KEY_PATH || `${os.homedir()}/.appstoreconnect/private_keys/AuthKey_${KID}.p8`);
export const APP_ID = "6842622506";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token() {
  const n = Math.floor(Date.now() / 1000);
  const h = b64({ alg: "ES256", kid: KID, typ: "JWT" }), b = b64({ iss: ISS, iat: n, exp: n + 600, aud: "appstoreconnect-v1" });
  return `${h}.${b}.` + crypto.sign("sha256", Buffer.from(`${h}.${b}`), { key: KEY, dsaEncoding: "ieee-p1363" }).toString("base64url");
}
// Hard limit from the brief: never create a submission.
const BLOCKED = /reviewSubmission|appStoreVersionSubmission|appStoreVersionReleaseRequest/;
export async function api(method, path, body) {
  if (method !== "GET" && BLOCKED.test(path)) throw new Error(`blocked by brief: ${method} ${path}`);
  const r = await fetch("https://api.appstoreconnect.apple.com" + path, {
    method, headers: { authorization: "Bearer " + token(), "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${JSON.stringify(j.errors || j).slice(0, 1500)}`);
  return j;
}
export const get = p => api("GET", p);
export const post = (p, b) => api("POST", p, b);
export const patch = (p, b) => api("PATCH", p, b);
export const del = p => api("DELETE", p);
