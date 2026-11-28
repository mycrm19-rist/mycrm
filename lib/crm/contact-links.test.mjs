import assert from "node:assert/strict";
import test from "node:test";
import { describePersonStatus, isCustomerStatus, summarizePeopleRecords } from "./contact-links.ts";

test("summarizes people by normalized status and matches the total", () => {
  const summary = summarizePeopleRecords([
    { fields: { status: "new" } },
    { fields: { status: "follow-up", customerStatus: "Customer" } },
    { fields: { status: "Unrecognized status" } },
    { fields: {} },
  ]);

  assert.equal(summary.people, 4);
  assert.equal(summary.statuses.New, 3);
  assert.equal(summary.statuses["Follow Up"], 1);
  assert.equal(Object.values(summary.statuses).reduce((total, count) => total + count, 0), summary.people);
  assert.equal(summary.customers, 1);
});

test("recognizes Customer records using either canonical status field", () => {
  assert.equal(isCustomerStatus("Won / Customer"), true);
  assert.equal(isCustomerStatus("Won"), true);
  assert.equal(isCustomerStatus(undefined, " customer "), true);
  assert.equal(isCustomerStatus("Negotiation", ""), false);
});

test("describes Lead and Customer stages without changing their status", () => {
  for (const stage of ["New", "First Contact", "Follow Up", "Interested", "Negotiation", "Lost / No Deal"]) {
    assert.equal(describePersonStatus(stage), `Lead · ${stage}`);
  }
  assert.equal(describePersonStatus("Won / Customer"), "Customer · Won / Customer");
  assert.equal(describePersonStatus(undefined, "Customer"), "Customer");
});
