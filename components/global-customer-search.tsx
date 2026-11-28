"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { LocalRecord } from "@/lib/crm/types";
import { searchCustomerRecords } from "@/lib/supabase/crm-repository";
import ContactActions from "@/components/contact-actions";
import "./global-customer-search.css";

export default function GlobalCustomerSearch({ workspaceId, collapsed, onSelect }: {
  workspaceId?: string;
  collapsed: boolean;
  onSelect: (record: LocalRecord) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [compactOpen, setCompactOpen] = useState(false);
  const sequence = useRef(0);

  useEffect(() => {
    const request = ++sequence.current;
    const value = query.trim();
    setResults([]);
    setError("");
    setLoading(false);
    if (!workspaceId || value.length < 2) {
      return;
    }

    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void searchCustomerRecords(value, workspaceId).then(records => {
        if (sequence.current === request) setResults(records);
      }).catch(reason => {
        if (sequence.current !== request) return;
        setResults([]);
        setError(reason instanceof Error ? reason.message : "Could not search this workspace.");
      }).finally(() => {
        if (sequence.current === request) setLoading(false);
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, workspaceId]);

  const expanded = !collapsed || compactOpen;
  return <div className={`customer-search${collapsed ? " customer-search-compact" : ""}${compactOpen ? " compact-open" : ""}`}>
    {expanded ? <>
      <label className="customer-search-input">
        <Search size={16} aria-hidden="true" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a customer…" aria-label="Search customers across this workspace" />
        {collapsed && <button type="button" onClick={() => { setCompactOpen(false); setQuery(""); }} aria-label="Close customer search">×</button>}
      </label>
      {query.trim().length >= 2 && <div className="customer-search-results" role="group" aria-label="Customer search results" data-lenis-prevent>
        {loading ? <p role="status">Searching…</p> : error ? <p role="alert">{error}</p> : results.length ? results.map(record => (
          <div className="customer-search-result" key={record.id}>
            <button type="button" className="customer-search-open" onClick={() => { onSelect(record); setQuery(""); setResults([]); setCompactOpen(false); }}>
              <strong>{record.name}</strong>
            </button>
            <ContactActions phone={record.fields.phone} whatsapp={record.fields.whatsapp} email={record.fields.email} />
            {(record.fields.company || record.fields.companyName || record.fields.business) && <small>{record.fields.company || record.fields.companyName || record.fields.business}</small>}
          </div>
        )) : <p>No matching customers.</p>}
      </div>}
    </> : <button type="button" className="customer-search-trigger" onClick={() => setCompactOpen(true)} aria-label="Search customers"><Search size={17} /></button>}
  </div>;
}
