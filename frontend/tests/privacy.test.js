import { beforeEach, expect, it, vi } from "vitest";
import * as sdk from "@sentry/react";
import { monitoringOptions, reportUnexpected } from "../src/monitoring";
import { message } from "../src/store";

vi.mock("@sentry/react", () => ({
  init: vi.fn(), captureException: vi.fn(), isInitialized: vi.fn(() => true),
  browserTracingIntegration: () => ({}),
}));
beforeEach(() => vi.clearAllMocks());

it("does not start a transport during tests", () => {
  expect(sdk.init).not.toHaveBeenCalled();
  expect(monitoringOptions()).toMatchObject({
    sendDefaultPii: false, enableLogs: false, maxBreadcrumbs: 0, tracePropagationTargets: [],
  });
});

it("removes request, user, context, stack and exception details", () => {
  const event = monitoringOptions().beforeSend({
    request: { cookies: "private" }, user: { email: "private" }, extra: { body: "private" },
    message: "private", breadcrumbs: ["private"], tags: { id: "private" },
    contexts: { trace: { trace_id: "safe", data: "private" }, profile: "private" },
    exception: { values: [{ value: "private", type: "TypeError",
      mechanism: { data: { detail: "private" } },
      stacktrace: { frames: [{ filename: "app.js?private", vars: "private",
        abs_path: "private", context_line: "private" }] } }] },
  });
  expect(JSON.stringify(event)).not.toContain("private");
  expect(event.exception.values[0].stacktrace.frames[0].filename).toBe("app.js");
  expect(event.contexts.trace.trace_id).toBe("safe");
  expect(monitoringOptions().beforeSend({ message: "private" })).toBeNull();
});

it("exports only the aggregate storefront trace", () => {
  const tx = monitoringOptions().beforeSendTransaction({
    transaction: "private", spans: [{ description: "private" }], request: "private",
  });
  expect(tx.transaction).toBe("CartMint storefront");
  expect(JSON.stringify(tx)).not.toContain("private");
});

it.each([400, 401, 403, 409, 422])("ignores expected HTTP %i errors", status => {
  message({ response: { status } });
  expect(sdk.captureException).not.toHaveBeenCalled();
});

it("does not report cancellations or disabled monitoring", () => {
  reportUnexpected({ code: "ERR_CANCELED" });
  sdk.isInitialized.mockReturnValueOnce(false);
  reportUnexpected(new Error("private"));
  expect(sdk.captureException).not.toHaveBeenCalled();
});

it("reports network and server errors without passing Axios payloads", () => {
  message({ response: { status: 503, data: { detail: "private" } } });
  message(new Error("private"));
  expect(sdk.captureException).toHaveBeenCalledTimes(2);
  for (const [error] of sdk.captureException.mock.calls) {
    expect(error.stack).not.toContain("private");
    expect(error.response).toBeUndefined();
  }
});
