import { describe, expect, it } from "vitest";
import { Generation } from "../models/Generation";
import { canReadLesson } from "../accounts/permissions";
import { getLessonVisibility } from "./lesson-visibility";

describe("lesson visibility compatibility", () => {
  it("defaults a newly named lesson to private, independently of legacy title/public flags", async () => {
    const lesson = new Generation({ title: "A named lesson", pipelineRunId: "run", finalJobId: "job", snapshot: {}, public: true, userTitled: true });
    await lesson.validate();
    expect(lesson.schemaVersion).toBe(1);
    expect(lesson.visibility).toBe("private");
    expect(canReadLesson(lesson.toObject(), null)).toBe(false);
    expect(canReadLesson(lesson, null)).toBe(false);
  });
  it("respects explicit publication without requiring a user-supplied title", () => {
    expect(canReadLesson({ visibility: "public", public: false, userTitled: false, saved: true }, null)).toBe(true);
  });
  it.each(["private", "invalid", null, undefined])("fails closed for a present visibility value %s", (visibility) => {
    expect(getLessonVisibility({ visibility, public: true, userTitled: true })).toBe("private");
  });
  it("preserves legacy public reads only when the new field is absent", () => {
    expect(getLessonVisibility({ public: true, userTitled: true })).toBe("public");
    expect(getLessonVisibility({ public: true, userTitled: false })).toBe("private");
    expect(canReadLesson({ public: true, userTitled: true, saved: false }, null)).toBe(false);
    expect(canReadLesson({ visibility: "public", saved: true, deletedAt: new Date() }, null)).toBe(false);
  });
});
