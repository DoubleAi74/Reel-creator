import { requestSessionId } from "../../../lib/accounts/request-context.js";
import { withMutationGuard, SESSION_COOKIE_OPTIONS } from "../../../lib/security/mutation-guard.js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  SESSION_COOKIE_NAME,
  MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES,
  storeUploadedAsset,
  sweepExpiredSessions,
} from "@/lib/files";
import { removeRenderJobsForSessions } from "@/lib/render/store";

async function handlePOST(request) {
  try {
    const cookieStore = await cookies();
    const formData = await request.formData();
    const file = formData.get("file");
    const kind = formData.get("kind");
    const sessionId =
      requestSessionId(cookieStore) ?? crypto.randomUUID();
    const asset = await storeUploadedAsset({
      file,
      kind: typeof kind === "string" ? kind : "audio",
      sessionId,
    });
    const sweptSessionIds = await sweepExpiredSessions({
      excludeSessionIds: [sessionId],
    });

    removeRenderJobsForSessions(sweptSessionIds);

    console.info("[upload] ok", {
      kind: asset.kind,
      sizeBytes: asset.sizeBytes,
      mimeType: file?.type || null,
    });

    const response = NextResponse.json({
      assetId: asset.assetId,
      durationSec: asset.durationSec,
      kind: asset.kind,
      name: asset.name,
      sizeBytes: asset.sizeBytes,
    });

    if (!requestSessionId(cookieStore)) {
      response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
        ...SESSION_COOKIE_OPTIONS,
        maxAge: 60 * 60 * 24,
        path: "/",
        sameSite: "lax",
      });
    }

    return response;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Upload failed unexpectedly.";

    console.warn("[upload] failed", {
      message,
      vercel: process.env.VERCEL === "1",
    });

    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export const POST = withMutationGuard(handlePOST, { resource: "upload", limit: 30, maxBytes: Math.max(MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES) + 1024 * 1024 });
