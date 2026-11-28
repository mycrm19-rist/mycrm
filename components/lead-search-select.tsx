"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, LoaderCircle, Search, X } from "lucide-react";
import type { LocalRecord } from "@/lib/crm/types";
import { getCrmLeadById, searchCrmLeads } from "@/lib/supabase/crm-repository";

export default function LeadSearchSelect({
  workspaceId,
  defaultLeadId,
  onSelect,
}: {
  workspaceId: string;
  defaultLeadId?: string;
  onSelect: (lead: LocalRecord | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalRecord[]>([]);
  const [selected, setSelected] = useState<LocalRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    let active = true;
    if (!defaultLeadId) {
      setSelected(null);
      return () => { active = false; };
    }

    void getCrmLeadById(defaultLeadId, workspaceId).then(lead => {
      if (!active) return;
      if (!lead) {
        setError("The linked Lead is no longer available in this workspace.");
        return;
      }
      setSelected(lead);
      onSelectRef.current(lead);
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load the linked Lead.");
    });

    return () => { active = false; };
  }, [defaultLeadId, workspaceId]);

  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) {
      setResults([]);
      setLoading(false);
      setError("");
      return;
    }

    let active = true;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void searchCrmLeads(value, workspaceId).then(items => {
        if (active) {
          setResults(items);
          setActiveIndex(-1);
        }
      }).catch(reason => {
        if (active) {
          setResults([]);
          setError(reason instanceof Error ? reason.message : "Could not search Leads.");
        }
      }).finally(() => {
        if (active) setLoading(false);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [query, workspaceId]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  function choose(lead: LocalRecord) {
    setSelected(lead);
    setQuery("");
    setOpen(false);
    setResults([]);
    setError("");
    onSelectRef.current(lead);
  }

  function clear() {
    setSelected(null);
    setQuery("");
    setResults([]);
    setOpen(false);
    setError("");
    onSelectRef.current(null);
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && results.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index => (index + 1) % results.length);
    } else if (event.key === "ArrowUp" && results.length) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(index => index <= 0 ? results.length - 1 : index - 1);
    } else if (event.key === "Enter" && open && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  return <div className="lead-search-select" ref={containerRef}>
    <div className="lead-search-input-wrap">
      <Search size={15} aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        value={query}
        placeholder={selected ? `Selected: ${selected.name} — search to change` : "Search Leads by name, business, phone, or email"}
        aria-label="Search Leads by contact name, business, phone, or email"
        aria-controls="lead-search-results"
        aria-expanded={open}
        role="combobox"
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onChange={event => { setQuery(event.target.value); setOpen(true); setError(""); }}
        onKeyDown={handleKeyDown}
      />
      {loading ? <LoaderCircle className="lead-search-spinner" size={15} aria-label="Searching Leads" /> : <ChevronDown size={15} aria-hidden="true" />}
      {selected && <button type="button" className="lead-search-clear" onClick={clear} aria-label="Clear selected Lead"><X size={15} /></button>}
    </div>
    {selected && <div className="lead-selected-indicator"><Check size={13} /> Linked to Lead: <strong>{selected.name}</strong></div>}
    {open && <div className="lead-search-dropdown" id="lead-search-results" role="listbox" aria-label="Lead search results" data-lenis-prevent>
      {query.trim().length < 2 ? <p>Enter at least 2 characters to search the active workspace.</p>
        : loading ? <p role="status">Searching Leads…</p>
          : error ? <p className="lead-search-error" role="alert">{error}</p>
            : results.length === 0 ? <p>{query.trim().length >= 2 ? "No matching Leads. You can continue with manual contact details." : "No Leads found."}</p>
              : results.map((lead, index) => <button
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={index === activeIndex ? "active" : ""}
                key={lead.id}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(lead)}
              >
                <strong>{lead.name}</strong>
                <span>{lead.fields.company || lead.fields.businessName || lead.fields.business || "No business listed"}</span>
                <small>{[lead.fields.phone || lead.fields.whatsapp, lead.fields.email].filter(Boolean).join(" · ")}</small>
              </button>)}
    </div>}
  </div>;
}
