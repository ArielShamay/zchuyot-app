import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

/** Platform roles: user | content_editor | admin. Household roles live in `memberships`. */
export const ac = createAccessControl(defaultStatements);

export const platformRoles = {
  user: ac.newRole({ user: [], session: [] }),
  content_editor: ac.newRole({ user: [], session: [] }),
  admin: ac.newRole({ ...adminAc.statements }),
};
