import { describe, expect, it } from "vitest";
import { checkBanChange, checkRoleChange } from "./users-logic";

const base = { actorId: "a", targetId: "b", targetRole: "user", targetBanned: false, activeAdmins: 2 };

describe("checkRoleChange", () => {
  it("allows promoting a user", () => expect(checkRoleChange({ ...base, newRole: "admin" }).ok).toBe(true));
  it("rejects a no-op", () => expect(checkRoleChange({ ...base, newRole: "user" }).ok).toBe(false));
  it("allows demoting an admin when another active admin remains", () => {
    expect(checkRoleChange({ ...base, targetRole: "admin", newRole: "content_editor" }).ok).toBe(true);
  });
  it("blocks demoting the last active admin, including yourself", () => {
    expect(checkRoleChange({ ...base, targetId: "a", targetRole: "admin", activeAdmins: 1, newRole: "user" }).ok).toBe(false);
    expect(checkRoleChange({ ...base, targetRole: "admin", activeAdmins: 1, newRole: "user" }).ok).toBe(false);
  });
  it("lets an admin demote themselves when others remain", () => {
    expect(checkRoleChange({ ...base, targetId: "a", targetRole: "admin", activeAdmins: 2, newRole: "user" }).ok).toBe(true);
  });
  it("counts a banned admin as not active", () => {
    // 1 active admin (someone else) + banned target admin being demoted: still fine
    expect(checkRoleChange({ ...base, targetRole: "admin", targetBanned: true, activeAdmins: 1, newRole: "user" }).ok).toBe(true);
  });
});

describe("checkBanChange", () => {
  it("blocks banning yourself", () => expect(checkBanChange({ ...base, targetId: "a", ban: true }).ok).toBe(false));
  it("blocks banning the last admin", () => {
    expect(checkBanChange({ ...base, targetRole: "admin", activeAdmins: 1, ban: true }).ok).toBe(false);
  });
  it("allows banning a user and unbanning", () => {
    expect(checkBanChange({ ...base, ban: true }).ok).toBe(true);
    expect(checkBanChange({ ...base, targetBanned: true, ban: false }).ok).toBe(true);
  });
  it("rejects no-ops", () => {
    expect(checkBanChange({ ...base, ban: false }).ok).toBe(false);
    expect(checkBanChange({ ...base, targetBanned: true, ban: true }).ok).toBe(false);
  });
});
