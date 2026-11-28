"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { LocalRecord } from "@/lib/crm/types";
import { formatAppDate } from "@/lib/crm/date-format";

const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function CalendarMonthView({
  events,
  onSelect,
}: {
  events: LocalRecord[];
  onSelect: (event: LocalRecord) => void;
}) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const mondayOffset = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(first.getDate() - mondayOffset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [month]);
  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, LocalRecord[]>();
    events.forEach(event => {
      const key = event.fields.date;
      if (!key) return;
      grouped.set(key, [...(grouped.get(key) ?? []), event]);
    });
    grouped.forEach(items => items.sort((a, b) => (a.fields.startTime ?? "").localeCompare(b.fields.startTime ?? "")));
    return grouped;
  }, [events]);
  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const monthLabel = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  function moveMonth(amount: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + amount, 1);
    setMonth(next);
    setSelectedDate(dateKey(next));
  }

  return <section className="calendar-month-view" aria-label="Calendar events by month">
    <header className="calendar-month-heading">
      <div><h2>{monthLabel}</h2><p>{events.length} event{events.length === 1 ? "" : "s"} in the current filtered list</p></div>
      <div className="calendar-month-controls">
        <button type="button" className="secondary-action" onClick={() => { const today = new Date(); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDate(dateKey(today)); }}>Today</button>
        <button type="button" className="secondary-action" onClick={() => moveMonth(-1)} aria-label="Previous month"><ChevronLeft size={16} /></button>
        <button type="button" className="secondary-action" onClick={() => moveMonth(1)} aria-label="Next month"><ChevronRight size={16} /></button>
      </div>
    </header>
    <div className="calendar-grid" role="grid" aria-label={monthLabel}>
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>)}
      {days.map(date => {
        const key = dateKey(date);
        const dayEvents = eventsByDate.get(key) ?? [];
        return <button type="button" role="gridcell" key={key}
          className={`calendar-day${date.getMonth() !== month.getMonth() ? " outside-month" : ""}${key === selectedDate ? " selected" : ""}${key === dateKey(new Date()) ? " today" : ""}`}
          aria-label={`${formatAppDate(key)}, ${dayEvents.length} event${dayEvents.length === 1 ? "" : "s"}`}
          aria-selected={key === selectedDate}
          onClick={() => setSelectedDate(key)}>
          <span className="calendar-day-number">{date.getDate()}</span>
          <span className="calendar-day-events">{dayEvents.slice(0, 2).map(event => <small key={event.id}>{event.fields.startTime ? `${event.fields.startTime} ` : ""}{event.name}</small>)}
            {dayEvents.length > 2 && <small className="calendar-more-events">+{dayEvents.length - 2} more</small>}</span>
        </button>;
      })}
    </div>
    <div className="calendar-selected-events">
      <h3>{formatAppDate(selectedDate)}</h3>
      {selectedEvents.length === 0 ? <p>No events scheduled for this date.</p> : selectedEvents.map(event => <button type="button" className="calendar-event-card" key={event.id} onClick={() => onSelect(event)}>
        <span className="calendar-event-time">{event.fields.startTime || "All day"}{event.fields.endTime ? ` – ${event.fields.endTime}` : ""}</span>
        <strong>{event.name}</strong><small>{event.fields.kind || "Other"}{event.fields.contactName ? ` · ${event.fields.contactName}` : ""}</small>
      </button>)}
    </div>
  </section>;
}
