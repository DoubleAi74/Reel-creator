import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";

import {
  __resetYoutubeAudioJobsForTests,
  createOrReuseJob,
  markJobStored,
} from "../../../lib/youtube-audio/job-store";

let cookieSessionId = null;
let tempDir;

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: vi.fn((name) =>
      name === "reel-creator-session" && cookieSessionId
        ? { value: cookieSessionId }
        : undefined,
    ),
  })),
}));

describe("POST /api/cleanup", () => {
  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "cross-lang-cleanup-test-"));
    vi.stubEnv("TMP_DIR", tempDir);
    cookieSessionId = "cleanup-session";
    __resetYoutubeAudioJobsForTests();
  });

  afterEach(async () => {
    await rm(tempDir, { force: true, recursive: true });
    vi.unstubAllEnvs();
    cookieSessionId = null;
    __resetYoutubeAudioJobsForTests();
  });

  it("rejects cleanup while a YouTube audio job is active for the session", async () => {
    const { POST } = await import("./route");
    createOrReuseJob({
      sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      startTime: 0,
      endTime: 2,
      providerId: "auto",
      providerName: "Automatic fallback",
      sessionId: cookieSessionId,
      config: {
        maxQueueDepth: 20,
        maxActivePerSession: 2,
      },
    });

    const response = await POST(
      new Request("http://localhost/api/cleanup", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringContaining("YouTube audio import"),
    });
  });

  it("does not reject cleanup after the YouTube audio job is complete", async () => {
    const { POST } = await import("./route");
    const { job } = createOrReuseJob({
      sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      startTime: 0,
      endTime: 2,
      providerId: "auto",
      providerName: "Automatic fallback",
      sessionId: cookieSessionId,
      config: {
        maxQueueDepth: 20,
        maxActivePerSession: 2,
      },
    });
    markJobStored(job.id, {
      storedAssetPath: null,
      storedAssetContentType: null,
      outputDurationSec: 2,
    });

    const response = await POST(
      new Request("http://localhost/api/cleanup", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
  it("does not accept a body session ID in place of the cookie", async () => {
    cookieSessionId = null;
    const { POST } = await import("./route");
    const response = await POST(new Request("http://localhost/api/cleanup", {
      method: "POST", body: JSON.stringify({ sessionId: "victim-session" }),
    }));
    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

});
