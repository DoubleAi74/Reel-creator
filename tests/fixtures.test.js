import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAssetFilePath, probeMediaDurationSec, storeUploadedAsset } from "../lib/files";
const exec = promisify(execFile);
let temp;
beforeEach(async () => { temp = await mkdtemp(path.join(os.tmpdir(), "cross-lang-fixtures-")); vi.stubEnv("TMP_DIR", temp); });
afterEach(async () => { await rm(temp, { force: true, recursive: true }); vi.unstubAllEnvs(); });
it.each([["mandarin", 10.64], ["repeated-phrase", 6], ["silence", 2], ["ambiguous", 3]])("accepts playable %s audio with measured duration", async (name, seconds) => {
  const bytes = await readFile(new URL(`./fixtures/${name}.mp3`, import.meta.url));
  const asset = await storeUploadedAsset({ sessionId: "fixture-session", kind: "audio", file: new File([bytes], `${name}.mp3`, { type: "audio/mpeg" }) });
  const duration = await probeMediaDurationSec(await getAssetFilePath("fixture-session", asset.assetId));
  expect(duration).toBeGreaterThan(seconds - 0.2);
  expect(duration).toBeLessThan(seconds + 0.2);
  const { stdout } = await exec("ffmpeg", ["-v", "error", "-i", await getAssetFilePath("fixture-session", asset.assetId), "-f", "null", "-"]);
  expect(stdout).toBe("");
});
it("rejects a renamed text file as invalid audio", async () => {
  const bytes = await readFile(new URL("./fixtures/malformed.mp3", import.meta.url));
  await expect(storeUploadedAsset({ sessionId: "fixture-session", kind: "audio", file: new File([bytes], "malformed.mp3", { type: "audio/mpeg" }) })).rejects.toThrow();
});
