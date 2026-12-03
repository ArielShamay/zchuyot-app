import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

/** Platform roles: user | content_editor | admin. Household roles live in `memberships`. */
export const ac = createAccessControl(defaultStatements);

export const platformRoles = {
  user: ac.newRole({ user: [], session: [] }),
  content_editor: ac.newRole({ user: [], session: [] }),
  // Only what the admin screens use (list users, set role, ban / unban). No impersonation, password or e-mail changes
  // and no deletion through /api/auth/admin/*: those would bypass the app's own guards and audit log.
  admin: ac.newRole({ user: ["list", "get", "set-role", "ban"], session: ["list", "revoke", "delete"] }),
};
