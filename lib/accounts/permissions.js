import { isPublishedLesson, publishedLessonFilter } from "../generations/lesson-visibility";
// Only the server identity adapter creates principals. Never pass a request
// payload, request header, or query parameter as the principal.
export function isSignedIn(principal) {
  return principal?.kind === "user" &&
    typeof principal.userId === "string" && principal.userId.length > 0;
}

export function isOperator(principal) {
  return isSignedIn(principal) && principal.role === "operator";
}

export function ownsResource(resource, principal) {
  if (!resource) return false;
  if (resource.ownerUserId) {
    return isSignedIn(principal) && resource.ownerUserId === principal.userId;
  }
  // Account identities never silently claim session-owned legacy records.
  return principal?.kind === "legacy-session" && Boolean(principal.sessionId) &&
    resource.ownerScope?.type === "session" &&
    resource.ownerScope.sessionId === principal.sessionId;
}

export function ownershipFilter(principal) {
  if (isSignedIn(principal)) return { ownerUserId: principal.userId };
  if (principal?.kind === "legacy-session" && principal.sessionId) {
    return {
      ownerUserId: null,
      "ownerScope.type": "session",
      "ownerScope.sessionId": principal.sessionId,
    };
  }
  // An impossible predicate avoids accidentally turning "no owner" into {}.
  return { _id: { $exists: false } };
}

export function canReadLesson(lesson, principal) {
  if (!lesson || lesson.deletedAt || lesson.saved !== true) return false;
  return isPublishedLesson(lesson) || ownsResource(lesson, principal);
}

export function lessonVisibilityFilter(principal) {
  return { $or: [publishedLessonFilter(), ownershipFilter(principal)] };
}
