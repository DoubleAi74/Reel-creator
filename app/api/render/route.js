import { requestSessionId } from "../../../lib/accounts/request-context.js";
import { assertAssetReadConfiguration } from "../../../lib/security/asset-read-token.js";
import { withMutationGuard } from "../../../lib/security/mutation-guard.js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  readAssetMetadata,
  SESSION_COOKIE_NAME,
  touchSessionAndSweep,
} from "@/lib/files";
import { validateProjectInput } from "@/lib/validate";
import { normalizeTextLayerMode } from "@/lib/render/formats";
import { runRenderJob } from "@/lib/render/render-job";
import {
  createRenderJob,
  enqueueRenderJob,
  findInFlightRenderForSession,
  removeRenderJobsForSessions,
} from "@/lib/render/store";

export const runtime = "nodejs";
function createJsonResponse(payload, { status = 200 } = {}) {
  return NextResponse.json(payload, { status });
}
function badRequest(message, status = 400) {
  return createJsonResponse({ error: message }, { status });
}

async function handlePOST(request) {
  try {
    const cookieStore = await cookies();
    const sessionIdFromCookie = requestSessionId(cookieStore);

    const payload = await request.json();
    const audioAssetId = payload?.audioAssetId;
    const backgroundAssetId = payload?.backgroundAssetId;
    const transparent = payload?.transparent === true;
    const textLayerMode = transparent
      ? normalizeTextLayerMode(payload?.textLayerMode)
      : null;

    if (typeof audioAssetId !== "string" || audioAssetId.length === 0) {
      return badRequest("audioAssetId is required.");
    }

    if (
      backgroundAssetId != null &&
      (typeof backgroundAssetId !== "string" || backgroundAssetId.length === 0)
    ) {
      return badRequest("backgroundAssetId must be a non-empty string.");
    }

    const sessionId = sessionIdFromCookie;
    if (!sessionId) return badRequest("Audio asset not found.", 404);
    let background;
    try {
      const audio = await readAssetMetadata(sessionId, audioAssetId);
      if (audio.kind !== "audio") return badRequest("Audio asset not found.", 404);
      if (backgroundAssetId) {
        background = await readAssetMetadata(sessionId, backgroundAssetId);
        if (!["image", "video"].includes(background.kind)) return badRequest("Background asset not found.", 404);
      }
    } catch {
      return badRequest("Asset not found.", 404);
    }
    const project = validateProjectInput(payload?.project);
    const sectionEnd = project.audio.endOffset ?? project.audio.duration;
    if (!(project.audio.duration > 0) || !(sectionEnd > project.audio.startOffset)) {
      return badRequest("The project must include a non-empty audio section.");
    }
    if (!transparent && ["image", "video"].includes(project.background.type) && !backgroundAssetId) {
      return badRequest("Upload the project background before exporting.");
    }
    if (!transparent && background && background.kind !== project.background.type) {
      return badRequest("The uploaded background does not match the project background type.");
    }
    if (!transparent && project.background.type === "video" && !(background?.durationSec > 0)) {
      return badRequest("The video background must have a valid duration.");
    }
    try {
      assertAssetReadConfiguration();
    } catch {
      return badRequest("Render media access is not configured. Contact the operator.", 503);
    }
    const sweptSessionIds = await touchSessionAndSweep(sessionId);

    removeRenderJobsForSessions(sweptSessionIds);

    const inFlightJob = findInFlightRenderForSession(sessionId);

    if (inFlightJob) {
      return createJsonResponse(
        {
          error:
            "A render is already queued or running for this session. Wait for it to finish before starting another.",
          jobId: inFlightJob.jobId,
        },
        { status: 409 },
      );
    }

    const job = createRenderJob({
      projectTitle: payload?.project?.meta?.title,
      sessionId,
      textLayerMode,
      transparent,
    });

    enqueueRenderJob(job.jobId, () =>
      runRenderJob({
        audioAssetId,
        backgroundAssetId,
        job,
        project,
        requestUrl: process.env.APP_ORIGIN || request.url,
        textLayerMode,
        transparent,
      }),
    );

    return createJsonResponse({ jobId: job.jobId });
  } catch (error) {
    return badRequest(
      error instanceof Error ? error.message : "Render could not be started.",
    );
  }
}

export const POST = withMutationGuard(handlePOST, { resource: "render", limit: 10, maxBytes: 1024 * 1024 });
