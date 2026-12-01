import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;

loadEnvConfig(process.cwd());

const { getAccountConfigurationStatus } = await import("../lib/accounts/config.js");
const status = getAccountConfigurationStatus();

console.log(`Account mode: ${status.enabled ? "enabled" : "disabled"}`);
console.log(`Configuration: ${status.ready ? "ready" : "not ready"}`);
if (status.callbackUrl) console.log(`Google callback URL: ${status.callbackUrl}`);
for (const issue of status.issues) console.error(`- ${issue}`);
if (!status.enabled) console.error("- AUTH_ENABLED must be true before account launch verification");

process.exitCode = status.ready ? 0 : 1;
