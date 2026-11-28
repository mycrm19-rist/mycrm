import assert from "node:assert/strict";
import test from "node:test";
import { formatAppDate } from "./date-format.ts";

test("formats dates using the saved user format and timezone", () => {
  const previousDocument = globalThis.document;
  globalThis.document = {
    documentElement: { dataset: { dateFormat: "DD/MM/YYYY", timezone: "Asia/Jakarta" } },
  };

  try {
    assert.equal(formatAppDate("2026-12-01"), "01/12/2026");
    assert.equal(formatAppDate("2026-11-30T18:30:00.000Z"), "01/12/2026");
    globalThis.document.documentElement.dataset.dateFormat = "MM/DD/YYYY";
    assert.equal(formatAppDate("2026-12-01"), "12/01/2026");
  } finally {
    if (previousDocument) globalThis.document = previousDocument;
    else delete globalThis.document;
  }
});
