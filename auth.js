import NextAuth from "next-auth";
import { createAuthConfig } from "./lib/accounts/auth-config";
import { assertAccountConfiguration } from "./lib/accounts/config";

export const { handlers, auth } = NextAuth(() => {
  assertAccountConfiguration();
  return createAuthConfig();
});
