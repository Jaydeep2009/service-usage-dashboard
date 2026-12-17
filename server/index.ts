import { startServer } from "./start.ts";

const server = await startServer({
  port: Number(process.env.PORT ?? 3000),
  dev: process.argv.includes("--dev"),
});

const address = server.address();
if (address && typeof address !== "string") {
  console.log(`ServicePulse running at http://${address.address}:${address.port}`);
}
