// New records have explicit visibility. Old publication choices are preserved
// only when that field is absent; invalid/new private values never fall back.
export function getLessonVisibility(lesson) {
  if (!lesson) return "private";
  const record = typeof lesson.toObject === "function" ? lesson.toObject() : lesson;
  if (Object.hasOwn(record, "visibility")) return record.visibility === "public" ? "public" : "private";
  return record.public === true && record.userTitled === true ? "public" : "private";
}

export function isPublishedLesson(lesson) {
  return Boolean(lesson && !lesson.deletedAt && lesson.saved === true && getLessonVisibility(lesson) === "public");
}

export function publishedLessonFilter() {
  return { $or: [
    { visibility: "public" },
    { visibility: { $exists: false }, public: true, userTitled: true },
  ] };
}
