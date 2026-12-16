import * as Sentry from "@sentry/react";

const dsn = import.meta.env.VITE_SENTRY_DSN;
const environment = import.meta.env.VITE_SENTRY_ENVIRONMENT ||
  (import.meta.env.PROD ? "production" : "development");

function minimize(event) {
  const trace = event.contexts?.trace;
  event.contexts = trace ? { trace: {
    trace_id: trace.trace_id, span_id: trace.span_id, op: trace.op,
    parent_span_id: trace.parent_span_id, status: trace.status,
  } } : {};
  for (const key of ["request", "user", "extra", "breadcrumbs", "tags", "message",
    "logentry", "transaction", "fingerprint", "threads"]) delete event[key];
  return event;
}

export function monitoringOptions() {
  return {
    dsn,
    environment,
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    enableLogs: false,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: environment === "development" ? 0.05 : 0.01,
    tracePropagationTargets: [],
    // SDK 11 streams spans by default. Filter entire transactions before export.
    traceLifecycle: "static",
    beforeSend(event) {
      if (!event.exception?.values?.length) return null;
      for (const error of event.exception.values) {
        if (error.mechanism) delete error.mechanism.data;
        error.value = "[redacted]";
        if (!/^[A-Za-z]+Error$|^Error$/.test(error.type)) error.type = "Error";
        for (const frame of error.stacktrace?.frames || []) {
          frame.filename = frame.filename?.split(/[?#]/)[0];
          delete frame.context_line;
          delete frame.pre_context;
          delete frame.post_context;
          delete frame.vars;
          delete frame.abs_path;
        }
      }
      return minimize(event);
    },
    beforeSendTransaction(event) {
      minimize(event);
      event.transaction = "CartMint storefront";
      event.spans = [];
      return event;
    },
  };
}

if (dsn && !import.meta.env.TEST) {
  Sentry.init(monitoringOptions());
}

// Do not forward Axios errors: they may contain form data, URLs and headers.
export function reportUnexpected(error) {
  const status = error?.response?.status;
  if (!Sentry.isInitialized() || error?.code === "ERR_CANCELED" ||
      (status >= 400 && status < 500)) return;
  Sentry.captureException(new Error("Unexpected storefront failure"));
}
