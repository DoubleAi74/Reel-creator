function isEnabled(value) {
  return ["1", "true", "yes", "on"].includes(
    String(value ?? "").trim().toLowerCase(),
  );
}

export const DUMMY_TOP_UP_MINOR = 500;

export function isDummyPaymentsEnabled(environment = process.env) {
  if (!isEnabled(environment.DUMMY_PAYMENTS_ENABLED)) return false;
  if (
    environment.VERCEL_ENV === "preview" &&
    !isEnabled(environment.PREVIEW_DUMMY_PAYMENTS_ENABLED)
  ) return false;
  if (
    environment.VERCEL_ENV === "production" &&
    !isEnabled(environment.PRODUCTION_DUMMY_PAYMENTS_ENABLED)
  ) return false;
  return true;
}
