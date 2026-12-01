import { isPublishedLesson } from "./lesson-visibility";
import { currentPrincipal, requestViewer } from "../accounts/request-context";
import { ownsResource, canReadLesson, lessonVisibilityFilter } from "../accounts/permissions";
import { legacySessionId } from "../accounts/storage-scope";
import { SESSION_COOKIE_NAME } from "../files.js";

function asTrimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseCookieHeader(cookieHeader) {
  const cookies = new Map();

  for (const part of asTrimmedString(cookieHeader).split(";")) {
    const [rawName, ...rawValueParts] = part.split("=");
    const name = asTrimmedString(rawName);

    if (!name) {
      continue;
    }

    const rawValue = rawValueParts.join("=");
    let value = rawValue;

    try {
      value = decodeURIComponent(rawValue);
    } catch {
      // Keep the raw cookie value if it is not URI encoded.
    }

    cookies.set(name, value);
  }

  return cookies;
}

export function getSessionIdFromRequest(request) {
  if (currentPrincipal()) return currentPrincipal().storageScope;
  return legacySessionId(
    parseCookieHeader(request?.headers?.get?.("cookie")).get(
      SESSION_COOKIE_NAME,
    ),
  );
}

export function buildSessionOwnerScope(sessionId) {
  const ownerSessionId = asTrimmedString(sessionId);

  return ownerSessionId ? { sessionId: ownerSessionId, type: "session" } : null;
}

export function isPublicGeneration(generation) {
  return isPublishedLesson(generation);
}

export function isGenerationOwnedBySession(generation, sessionId) {
  return ownsResource(generation, requestViewer(sessionId));
}

export function buildGenerationVisibilityFilter(sessionId) {
  return lessonVisibilityFilter(requestViewer(sessionId));
}

export function canReadGeneration(generation, sessionId) {
  return canReadLesson(generation, requestViewer(sessionId));
}
