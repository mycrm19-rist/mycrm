import type { LocalRecord } from "@/lib/crm/types";

export type PeopleSortOption =
  | "name-asc"
  | "name-desc"
  | "phone-asc"
  | "created-desc"
  | "created-asc";

const collator = new Intl.Collator("id-ID", { numeric: true, sensitivity: "base" });

function comparePeople(a: LocalRecord, b: LocalRecord, sortBy: PeopleSortOption) {
  let comparison = 0;
  if (sortBy === "name-asc" || sortBy === "name-desc") {
    comparison = collator.compare(a.name, b.name) * (sortBy === "name-asc" ? 1 : -1);
  } else if (sortBy === "phone-asc") {
    const phoneA = a.fields.phone || a.fields.whatsapp || "";
    const phoneB = b.fields.phone || b.fields.whatsapp || "";
    comparison = collator.compare(phoneA, phoneB);
  } else {
    comparison = a.createdAt.localeCompare(b.createdAt) * (sortBy === "created-desc" ? -1 : 1);
  }

  return comparison || a.id.localeCompare(b.id);
}

export function sortPeopleRecords(records: LocalRecord[], sortBy: PeopleSortOption) {
  return [...records].sort((a, b) => comparePeople(a, b, sortBy));
}

export function sortAndPaginatePeople(
  records: LocalRecord[],
  sortBy: PeopleSortOption,
  page: number,
  pageSize: number,
) {
  const sorted = sortPeopleRecords(records, sortBy);
  const start = (page - 1) * pageSize;
  return sorted.slice(start, start + pageSize);
}
