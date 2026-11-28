"use client";

import { useId, useMemo, useState } from "react";
import type { LocalRecord } from "@/lib/crm/types";

export default function PersonSelector({ people, name, defaultValue = "", required = false }: {
  people: LocalRecord[];
  name: string;
  defaultValue?: string;
  required?: boolean;
}) {
  const listId = useId();
  const initialPerson = useMemo(() => people.find(person => person.id === defaultValue), [people, defaultValue]);
  const [value, setValue] = useState(initialPerson ? personLabel(initialPerson) : "");
  const selectedPerson = people.find(person => personLabel(person) === value);

  return <>
    <input
      type="text"
      list={listId}
      value={value}
      onChange={event => setValue(event.target.value)}
      placeholder="Search existing people by name, phone, or email"
      aria-label="Search existing people"
      required={required}
      autoComplete="off"
    />
    <datalist id={listId}>
      {people.map(person => <option key={person.id} value={personLabel(person)} />)}
    </datalist>
    <input type="hidden" name={name} value={selectedPerson?.id ?? ""} />
  </>;
}

function personLabel(person: LocalRecord) {
  const details = [person.fields.phone, person.fields.email, person.module].filter(Boolean).join(" · ");
  return `${person.name} — ${details} (${person.id.slice(0, 8)})`;
}
