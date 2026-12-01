import { beforeEach, expect, it, vi } from "vitest";
import { __resetYoutubeAudioJobsForTests, createOrReuseJob, markJobStored } from "../../../../lib/youtube-audio/job-store";

let caller;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => caller ? { value: caller } : undefined }) }));
vi.mock("../../../../lib/youtube-audio/ingest-completed-job", () => ({
  ingestCompletedYoutubeJob: vi.fn(async () => ({ assetId: "owned-asset" })),
  publicYoutubeAsset: vi.fn((asset) => asset),
}));
import { ingestCompletedYoutubeJob } from "../../../../lib/youtube-audio/ingest-completed-job";
import { GET } from "./route";
let job;
beforeEach(() => {
  __resetYoutubeAudioJobsForTests();
  ingestCompletedYoutubeJob.mockClear();
  caller = "owner-session";
  ({ job } = createOrReuseJob({ sourceUrl: "https://www.youtube.com/watch?v=abcdefghijk", startTime: 0, endTime: 2, providerId: "auto", sessionId: caller, config: { maxQueueDepth: 20, maxActivePerSession: 2 } }));
});
const poll = () => GET(new Request("http://localhost/status"), { params: { jobId: job.id } });
it.each([null, "other-session"])("denies pending and completed conversion results to %s", async (session) => {
  caller = session;
  expect((await poll()).status).toBe(404);
  markJobStored(job.id, { outputDurationSec: 2, storedAssetPath: "fixture.mp3" });
  expect((await poll()).status).toBe(404);
  expect(ingestCompletedYoutubeJob).not.toHaveBeenCalled();
});
it("allows the admitted session to poll and attach its result", async () => {
  expect((await poll()).status).toBe(200);
  markJobStored(job.id, { outputDurationSec: 2, storedAssetPath: "fixture.mp3" });
  expect((await poll()).status).toBe(200);
  expect(ingestCompletedYoutubeJob).toHaveBeenCalledWith(expect.objectContaining({ id: job.id }), caller);
});
