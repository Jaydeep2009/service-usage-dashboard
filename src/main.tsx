import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { UsageReport } from "../shared/usage.ts";
import { Header, Dashboard } from "./Dashboard.tsx";
import { isUsageReport } from "./lib/validateReport.ts";
import "./index.css";

function App() {
  const [report, setReport] = useState<UsageReport>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/usage", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(response.statusText);
        return response.json();
      })
      .then((result: unknown) => {
        if (!isUsageReport(result)) throw new Error("Invalid usage report");
        setReport(result);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  const range = report?.meta.dateRange ?? null;
  return <>
    <Header range={range} />
    {report && range ? <Dashboard report={report} range={range} /> :
      <main className="wrap">
        <section className="card empty" role="status">
          <h1>{failed ? "Unable to load service usage" : report ? "No usage data available" : "Loading service usage…"}</h1>
          {failed && <button className="text-button" onClick={() => { setFailed(false); retry(attempt + 1); }}>Retry</button>}
        </section>
      </main>}
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
