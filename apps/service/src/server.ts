import { buildApp } from "./app.js";
import { ConfigError, loadConfig } from "./config.js";

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`stunt-double: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }

  const app = buildApp(config);
  console.log(`stunt-double: usage API base URL ${config.usageApiBaseUrl}`);
  console.log(`stunt-double: operation ${config.operation}`);
  console.log(`stunt-double: offer page URL ${config.offerPageUrl}`);

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`stunt-double: failed to start: ${message}`);
    process.exit(1);
  }
  const address = app.server.address();
  const port = typeof address === "object" && address !== null ? address.port : config.port;
  console.log(`stunt-double: listening on http://${config.host}:${port}`);
}

if (import.meta.main) {
  await main();
}
