export interface ServiceDay {
  service: string;
  date: string;
}

export interface Observation extends ServiceDay {
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number | null;
}

export interface DateRange {
  from: string;
  to: string;
}

export interface QualityIssue {
  kind:
    | "exact-duplicate"
    | "equivalent-duplicate"
    | "normalized-service"
    | "missing-latency"
    | "invalid-latency"
    | "ambiguous-cost"
    | "invalid-cost";
  original: unknown;
}

export interface QuarantinedRow {
  reason: "invalid-identity" | "invalid-requests" | "invalid-errors" | "conflicting-identity";
  original: unknown;
}

export interface UsageReport {
  data: Observation[];
  meta: {
    services: string[];
    regions: string[];
    dateRange: DateRange | null;
    quality: {
      rawRecords: number;
      usableRecords: number;
      issues: QualityIssue[];
      quarantined: QuarantinedRow[];
      coverage: {
        expectedServiceDays: number;
        observedServiceDays: number;
        missingServiceDays: ServiceDay[];
      };
    };
  };
}
