import { createServer } from "node:http";
import { once } from "node:events";
import { createApp, loadUsage } from "./app.ts";

export async function startServer({ port = 3000, dev = false } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT must be an integer between 0 and 65535.");
  }

  const report = await loadUsage().catch((error: unknown) => {
    console.error("Failed to load service usage:", error);
    return null;
  });

  const server = createServer();
  const vite = dev
    ? await (await import("vite")).createServer({
        server: { middlewareMode: true, hmr: { server } },
      })
    : undefined;
  if (vite) server.once("close", () => void vite.close());

  server.on("request", createApp(report, vite?.middlewares));
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server;
}
