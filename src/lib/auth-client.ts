"use client";

import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient } from "better-auth/client/plugins";
export { heAuthError } from "@/lib/auth-errors";
import { ac, platformRoles } from "@/lib/auth-access";

export const authClient = createAuthClient({
  plugins: [emailOTPClient(), adminClient({ ac, roles: platformRoles })],
});
