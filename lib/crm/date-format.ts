export type AppDateFormat = "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";

export function formatAppDate(value: string | Date, includeTime = false): string {
  const raw = value instanceof Date ? "" : value;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : "";

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const timezone = typeof document === "undefined" ? undefined : document.documentElement.dataset.timezone;
  const format = typeof document === "undefined" ? undefined : document.documentElement.dataset.dateFormat as AppDateFormat | undefined;
  let year: string;
  let month: string;
  let day: string;

  if (dateOnly) {
    [, year, month, day] = dateOnly;
  } else {
    try {
      const parts = new Intl.DateTimeFormat("en", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(date);
      year = parts.find(part => part.type === "year")?.value ?? "";
      month = parts.find(part => part.type === "month")?.value ?? "";
      day = parts.find(part => part.type === "day")?.value ?? "";
    } catch {
      year = String(date.getFullYear());
      month = String(date.getMonth() + 1).padStart(2, "0");
      day = String(date.getDate()).padStart(2, "0");
    }
  }

  const selectedFormat = format === "DD/MM/YYYY" || format === "MM/DD/YYYY" ? format : "YYYY-MM-DD";
  const formattedDate = selectedFormat === "DD/MM/YYYY"
    ? `${day}/${month}/${year}`
    : selectedFormat === "MM/DD/YYYY"
      ? `${month}/${day}/${year}`
      : `${year}-${month}-${day}`;
  if (!includeTime) return formattedDate;

  try {
    const time = new Intl.DateTimeFormat(undefined, {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
    return `${formattedDate} ${time}`;
  } catch {
    return `${formattedDate} ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
}
