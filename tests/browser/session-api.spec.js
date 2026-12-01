import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("two real API sessions stay isolated and the owner's signed-media render completes", async ({ request }, testInfo) => {
  test.setTimeout(120_000);
  async function upload() {
    const response = await request.post("/api/upload", { multipart: {
      kind: "audio",
      file: { name: "original-music.mp3", mimeType: "audio/mpeg", buffer: await readFile(path.resolve("tests/fixtures/repeated-phrase.mp3")) },
    }, headers: { cookie: "" } });
    expect(response.status()).toBe(200);
    return { ...(await response.json()), cookie: response.headers()["set-cookie"].split(";")[0] };
  }
  const owner = await upload();
  const other = await upload();
  const project = { version: 1, audio: { duration: 6, startOffset: 0, endOffset: 1 }, lines: [{ original: "Original test", translation: "One second", start: 0 }] };
  for (const cookie of ["", other.cookie]) {
    const denied = await request.post("/api/render", { headers: { cookie }, data: { audioAssetId: owner.assetId, project } });
    expect(denied.status()).toBe(404);
    expect(denied.headers()["set-cookie"]).toBeUndefined();
    expect((await request.get(`/api/assets/${owner.assetId}`, { headers: { cookie } })).status()).toBe(404);
  }
  const sessionId = owner.cookie.split("=")[1];
  expect((await request.get(`/api/assets/${owner.assetId}?sessionId=${sessionId}`, { headers: { cookie: "" } })).status()).toBe(404);
  expect((await request.post("/api/cleanup", { headers: { cookie: "" }, data: { sessionId } })).status()).toBe(400);
  expect((await request.get(`/api/assets/${owner.assetId}`, { headers: { cookie: owner.cookie } })).status()).toBe(200);
  const invalid = await request.post("/api/render", { headers: { cookie: owner.cookie }, data: { audioAssetId: owner.assetId, project: {} } });
  expect(invalid.status()).toBe(400);
  const started = await request.post("/api/render", { headers: { cookie: owner.cookie }, data: { audioAssetId: owner.assetId, project } });
  expect(started.status()).toBe(200);
  const { jobId } = await started.json();
  expect((await request.get(`/api/render/${jobId}`, { headers: { cookie: other.cookie } })).status()).toBe(404);
  let completed;
  await expect.poll(async () => {
    const response = await request.get(`/api/render/${jobId}`, { headers: { cookie: owner.cookie } });
    expect(response.status()).toBe(200);
    completed = await response.json();
    if (completed.status === "error") throw new Error(`Render failed: ${completed.error}`);
    return completed.status;
  }, { timeout: 90_000, intervals: [500, 1000, 2000] }).toBe("done");
  expect((await request.get(completed.fileUrl, { headers: { cookie: other.cookie } })).status()).toBe(404);
  const video = await request.get(completed.fileUrl, { headers: { cookie: owner.cookie } });
  expect(video.status()).toBe(200);
  expect(video.headers()["content-type"]).toBe("video/mp4");
  const bytes = await video.body();
  expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
  await writeFile(testInfo.outputPath("owned-render.mp4"), bytes);
  for (const session of [owner, other]) {
    expect((await request.post("/api/cleanup", { headers: { cookie: session.cookie }, data: {} })).status()).toBe(200);
  }
});
