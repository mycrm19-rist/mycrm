import assert from "node:assert/strict";
import test from "node:test";
import { sortAndPaginatePeople, sortPeopleRecords } from "./people-sorting.ts";

const person = (id, name, phone, createdAt) => ({
  id,
  module: "leads",
  name,
  workspaceId: "workspace",
  fields: { phone },
  createdAt,
  updatedAt: createdAt,
});

const records = [
  person("3", "Budi", "0812", "2024-01-03T00:00:00.000Z"),
  person("1", "Ayu", "0813", "2024-01-01T00:00:00.000Z"),
  person("2", "Ayu 2", "0811", "2024-01-02T00:00:00.000Z"),
];

test("sorts names with the Indonesian collator and paginates only after sorting", () => {
  assert.deepEqual(
    sortAndPaginatePeople(records, "name-asc", 1, 2).map(record => record.id),
    ["1", "2"],
  );
  assert.deepEqual(
    sortAndPaginatePeople(records, "name-asc", 2, 2).map(record => record.id),
    ["3"],
  );
});

test("supports descending names, phone numbers, and created dates", () => {
  assert.deepEqual(sortPeopleRecords(records, "name-desc").map(record => record.id), ["3", "2", "1"]);
  assert.deepEqual(sortPeopleRecords(records, "phone-asc").map(record => record.id), ["2", "3", "1"]);
  assert.deepEqual(sortPeopleRecords(records, "created-asc").map(record => record.id), ["1", "2", "3"]);
  assert.deepEqual(sortPeopleRecords(records, "created-desc").map(record => record.id), ["3", "2", "1"]);
});
