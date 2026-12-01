export function isAccountsEnabled() {
  return accountsEnabledFromEnvironment(process.env);
}

function isEnabled(value) {
  return ["1", "true", "yes", "on"].includes(String(value ?? "").toLowerCase());
}

function accountsEnabledFromEnvironment(environment) {
  if (environment.VERCEL_ENV === "preview" && !isEnabled(environment.PREVIEW_AUTH_ENABLED)) {
    return false;
  }
  if (environment.VERCEL_ENV === "production" && !isEnabled(environment.PRODUCTION_AUTH_ENABLED)) {
    return false;
  }
  return isEnabled(environment.AUTH_ENABLED);
}

export function getAccountConfigurationStatus(environment = process.env) {
  const issues = [];

  if (typeof environment.AUTH_SECRET !== "string" || environment.AUTH_SECRET.length < 32) {
    issues.push("AUTH_SECRET must contain at least 32 characters");
  }
  if (!environment.AUTH_GOOGLE_ID) issues.push("AUTH_GOOGLE_ID is missing");
  if (!environment.AUTH_GOOGLE_SECRET) issues.push("AUTH_GOOGLE_SECRET is missing");
  if (!environment.AUTH_URL) issues.push("AUTH_URL is missing");
  if (!environment.MONGODB_URI) issues.push("MONGODB_URI is missing");

  let url;
  if (environment.AUTH_URL) {
    try {
      url = new URL(environment.AUTH_URL);
    } catch {
      issues.push("AUTH_URL is invalid");
    }
  }
  if (url && (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (environment.NODE_ENV === "production" &&
      url.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(url.hostname))
  )) {
    issues.push("AUTH_URL must be the canonical application origin");
  }

  return {
    callbackUrl: url && !issues.some((issue) => issue.startsWith("AUTH_URL"))
      ? new URL("/api/auth/callback/google", url).toString()
      : null,
    enabled: accountsEnabledFromEnvironment(environment),
    issues,
    ready: accountsEnabledFromEnvironment(environment) && issues.length === 0,
  };
}

export function assertAccountConfiguration(environment = process.env) {
  const status = getAccountConfigurationStatus(environment);
  if (status.issues.length > 0) {
    throw new Error(`Account sign-in is not configured: ${status.issues.join("; ")}.`);
  }
}
