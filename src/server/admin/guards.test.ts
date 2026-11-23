import { describe, expect, it } from "vitest";
import { DomainError } from "@/server/dal/errors";
import { DEMO_ADMIN_READ_ONLY, DEMO_USER_ID } from "@/server/demo";
import { assertAdminOnlyWrite, assertAdminWritable, assertEditor, assertEditorWrite, isReadOnlyActor } from "./guards";

const admin = { userId: "admin-1", platformRole: "admin" };
const demoByFlag = { userId: "x", platformRole: "admin", readOnly: true };
const demoById = { userId: DEMO_USER_ID, platformRole: "admin" };

function message(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof DomainError ? e.messageHe : String(e);
  }
}

describe("admin read-only guard (demo account)", () => {
  it("rejects every admin mutation for the demo user, by flag or by its fixed id", () => {
    for (const a of [demoByFlag, demoById]) {
      expect(isReadOnlyActor(a)).toBe(true);
      expect(message(() => assertAdminWritable(a))).toBe(DEMO_ADMIN_READ_ONLY);
      expect(message(() => assertEditorWrite(a))).toBe(DEMO_ADMIN_READ_ONLY);
      expect(message(() => assertAdminOnlyWrite(a))).toBe(DEMO_ADMIN_READ_ONLY);
    }
  });
  it("still lets the demo user read admin screens", () => {
    expect(message(() => assertEditor(demoById))).toBeNull();
  });
  it("does not affect real admins", () => {
    expect(isReadOnlyActor(admin)).toBe(false);
    expect(message(() => assertEditorWrite(admin))).toBeNull();
    expect(message(() => assertAdminOnlyWrite(admin))).toBeNull();
  });
  it("keeps the role checks", () => {
    expect(message(() => assertEditorWrite({ userId: "u", platformRole: "user" }))).toBe("הפעולה זמינה למנהלי תוכן בלבד.");
    expect(message(() => assertAdminOnlyWrite({ userId: "u", platformRole: "content_editor" }))).toBe("הפעולה זמינה למנהלי מערכת בלבד.");
  });
});
