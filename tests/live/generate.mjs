import { readFile } from "node:fs/promises";

if (process.env.RUN_LIVE_PROVIDER_TESTS !== "1" || !process.env.LIVE_APP_URL) {
  throw new Error("Paid diagnostic disabled. Set RUN_LIVE_PROVIDER_TESTS=1 and LIVE_APP_URL explicitly; optionally provide LIVE_UNLOCK_COOKIE. Use only a disposable test session.");
}
const base = new URL(process.env.LIVE_APP_URL);
const cookies = new Map();
for (const part of (process.env.LIVE_UNLOCK_COOKIE || "").split(";")) {
  const index = part.indexOf("=");
  if (index > 0) cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
}
async function api(url, options = {}) {
  const response = await fetch(new URL(url, base), {
    ...options,
    headers: { ...options.headers, cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; ") },
    signal: AbortSignal.timeout(300_000),
  });
  for (const value of response.headers.getSetCookie()) {
    const pair = value.split(";")[0];
    const index = pair.indexOf("=");
    cookies.set(pair.slice(0, index), pair.slice(index + 1));
  }
  const result = await response.json();
  if (!response.ok) throw new Error(`Diagnostic request failed (${response.status}); no automatic retry.`);
  return result;
}
const form = new FormData();
form.append("kind", "audio");
form.append("file", new Blob([await readFile(new URL("../fixtures/mandarin.mp3", import.meta.url))], { type: "audio/mpeg" }), "mandarin.mp3");
const asset = await api("/api/upload", { method: "POST", body: form });
let result = await api("/api/ai/transcribe", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ audioAssetId: asset.assetId, audio: { duration: 10.637914, startOffset: 0 }, phase: "generate", sourceLanguage: "zh", save: false, saveOnCompletion: false }),
});
const deadline = Date.now() + 300_000;
while (!["done", "error"].includes(result.status) && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  result = await api(`/api/ai/transcribe/${result.jobId}`);
}
const expected = (await readFile(new URL("../fixtures/mandarin.txt", import.meta.url), "utf8")).trim();
const actual = result.result?.lines?.map((line) => line.original).join("") || "";
const normalize = (text) => text.replace(/[\p{P}\s]/gu, "");
console.log(JSON.stringify({ status: result.status, expected, actual, exactSourcePreserved: normalize(expected) === normalize(actual) }, null, 2));
if (result.status !== "done" || normalize(expected) !== normalize(actual)) process.exitCode = 1;
// No public save, conversion, payment or retry. Remove disposable local assets.
if (["done", "error"].includes(result.status)) await api("/api/cleanup", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
