import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import express from "express";
import type { UsageReport } from "../shared/usage.ts";
import { cleanData } from "./cleanData.ts";

const dataset = new URL("../data/service-usage.json", import.meta.url);
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

export async function loadUsage(source = dataset): Promise<UsageReport> {
  const raw: unknown = JSON.parse(await readFile(source, "utf8"));
  if (!Array.isArray(raw)) throw new Error("Expected an array of usage observations");
  return cleanData(raw);
}

export function createApp(report: UsageReport | null, frontend = express.static(dist)) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/usage", (_req, res) => {
    if (!report) {
      res.status(503).json({ error: "Usage data unavailable. Check the dataset and restart the server." });
      return;
    }
    res.json(report);
  });

  app.all("/api/usage", (_req, res) => {
    res.set("Allow", "GET, HEAD").status(405).json({ error: "Use GET for /api/usage." });
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Unknown API route." });
  });
  app.use(frontend);
  return app;
}
