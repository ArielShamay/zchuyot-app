import { eq } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db, schema } from "@/db";
import { DEV_ADMIN_EMAIL, DEV_ADMIN_NAME, devAdminPassword } from "@/server/dev-admin";

/** Creates the seeded admin (own household via the sign-up hook) if missing, and enforces role=admin. */
export async function ensureDevAdmin() {
  const existing = await db.select().from(schema.user).where(eq(schema.user.email, DEV_ADMIN_EMAIL)).limit(1);
  if (existing.length === 0) {
    await auth.api.signUpEmail({
      body: { email: DEV_ADMIN_EMAIL, password: devAdminPassword(), name: DEV_ADMIN_NAME },
    });
  }
  await db
    .update(schema.user)
    .set({ role: "admin", emailVerified: true })
    .where(eq(schema.user.email, DEV_ADMIN_EMAIL));
}
