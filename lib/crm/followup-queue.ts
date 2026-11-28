import type { LocalRecord } from "./types";

export type FollowupQueueEntry = {
  person: LocalRecord;
  schedules: LocalRecord[];
  statusBased: boolean;
};

export function buildFollowupView(
  people: LocalRecord[],
  followups: LocalRecord[],
  search: string,
) {
  const peopleById = new Map(people.map(person => [person.id, person]));
  const pending = followups.filter(record => {
    const status = record.fields.status?.trim().toLowerCase() ?? "";
    return Boolean(record.fields.date) && ["", "pending", "upcoming", "overdue"].includes(status);
  }).sort((left, right) => left.fields.date.localeCompare(right.fields.date));
  const pendingByPerson = new Map<string, LocalRecord[]>();
  for (const record of pending) {
    const personId = record.fields.customerId;
    if (!personId || !peopleById.has(personId)) continue;
    pendingByPerson.set(personId, [...(pendingByPerson.get(personId) ?? []), record]);
  }
  const normalizedSearch = search.toLowerCase();
  const matchesSearch = (record: LocalRecord) => `${record.name} ${Object.values(record.fields).join(" ")}`.toLowerCase().includes(normalizedSearch);
  const isFollowUpStatus = (status?: string) => ["follow up", "follow-up", "followup"].includes(status?.trim().toLowerCase() ?? "");
  const queue = people
    .filter(person => isFollowUpStatus(person.fields.status) || pendingByPerson.has(person.id))
    .filter(person => matchesSearch(person) || (pendingByPerson.get(person.id) ?? []).some(matchesSearch))
    .map(person => ({
      person,
      schedules: pendingByPerson.get(person.id) ?? [],
      statusBased: isFollowUpStatus(person.fields.status),
    }))
    .sort((left, right) => {
      const leftDate = left.schedules[0]?.fields.date ?? "9999-12-31";
      const rightDate = right.schedules[0]?.fields.date ?? "9999-12-31";
      return leftDate.localeCompare(rightDate) || left.person.name.localeCompare(right.person.name);
    });
  const completed = followups
    .filter(record => record.fields.status?.trim().toLowerCase() === "completed")
    .filter(record => {
      const person = peopleById.get(record.fields.customerId);
      return person ? matchesSearch(person) || matchesSearch(record) : false;
    })
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

  return { queue, completed, peopleById };
}

export function isDateOverdue(value: string | undefined, now = new Date()) {
  if (!value) return false;
  const todayValue = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return value < todayValue;
}
