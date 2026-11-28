"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowDownToLine, CircleAlert, LoaderCircle, Plus, Search, UsersRound } from "lucide-react";
import Image from "next/image";
import type { LocalRecord } from "@/lib/crm/types";
import { leadStatuses } from "@/lib/crm/contact-links";
import { listCrmRecordPage, createCrmRecord, findExistingPersonByIdentity } from "@/lib/supabase/crm-repository";
import { getCustomerAvatarUrls } from "@/lib/supabase/customer-assets";
import type { PeopleSortOption } from "@/lib/crm/people-sorting";
import "./customer-360.css";

const pageSize = 25;

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("");
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function downloadCsv(records: LocalRecord[]) {
  const headers = ["name", "phone", "whatsapp", "email", "company", "classification", "status", "customerStatus"];
  const csv = [
    headers.join(","),
    ...records.map(record => headers.map(key => csvCell(key === "name" ? record.name : record.fields[key] ?? "")).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "customer-360.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function Customer360({ workspaceId, onOpenCustomer }: {
  workspaceId?: string;
  onOpenCustomer: (record: LocalRecord) => void;
}) {
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [sortBy, setSortBy] = useState<PeopleSortOption>("name-asc");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [existingPerson, setExistingPerson] = useState<LocalRecord | null>(null);

  const refresh = useCallback(async () => {
    if (!workspaceId) {
      setCustomers([]);
      setPhotoUrls(new Map());
      setTotal(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await listCrmRecordPage("customers", workspaceId, {
        page,
        pageSize,
        search,
        category,
        status,
        sortBy,
      });
      if (page > Math.max(1, Math.ceil(result.total / pageSize))) {
        setPage(Math.max(1, Math.ceil(result.total / pageSize)));
        return;
      }
      setCustomers(result.records);
      setTotal(result.total);
      try {
        setPhotoUrls(await getCustomerAvatarUrls(workspaceId, result.records));
      } catch (reason) {
        setPhotoUrls(new Map());
        setError(reason instanceof Error ? reason.message : "Could not load customer photos.");
      }
    } catch (reason) {
      setCustomers([]);
      setPhotoUrls(new Map());
      setTotal(0);
      setError(reason instanceof Error ? reason.message : "Could not load Customer 360.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, page, search, category, status, sortBy]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function addCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId) {
      setError("Choose an active workspace before adding a Customer.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    if (!name) {
      setError("Full name is required.");
      return;
    }
    const fields = {
      phone: String(formData.get("phone") ?? "").trim(),
      email: String(formData.get("email") ?? "").trim(),
      company: String(formData.get("company") ?? "").trim(),
      classification: String(formData.get("classification") ?? "").trim(),
      status: "Won / Customer",
      customerStatus: "Customer",
    };
    setSaving(true);
    setError("");
    setNotice("");
    setExistingPerson(null);
    try {
      const existing = await findExistingPersonByIdentity(workspaceId, {
        email: fields.email,
        phone: fields.phone,
      });
      if (existing) {
        setExistingPerson(existing);
        setError("A person with this email or phone already exists in the master people database.");
        return;
      }
      await createCrmRecord("leads", { name, workspaceId, fields }, workspaceId);
      setAddOpen(false);
      setPage(1);
      setNotice(`${name} was added to the master people database as a Customer.`);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add this Customer.");
    } finally {
      setSaving(false);
    }
  }

  async function exportCustomers() {
    if (!workspaceId) {
      setError("Choose an active workspace before exporting.");
      return;
    }
    setError("");
    try {
      const records: LocalRecord[] = [];
      const totalPages = Math.ceil(total / 200);
      for (let currentPage = 1; currentPage <= totalPages; currentPage += 1) {
        const result = await listCrmRecordPage("customers", workspaceId, {
          page: currentPage,
          pageSize: 200,
          search,
          category,
          status,
          sortBy,
        });
        records.push(...result.records);
      }
      downloadCsv(records);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not export Customer 360 records.");
    }
  }

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return <section className="customer-360" aria-labelledby="customer-360-title">
    <header className="customer-360-heading">
      <div><p className="customer-360-eyebrow">CUSTOMER RELATIONSHIPS</p><h2 id="customer-360-title">Customer 360</h2><p>One complete view of every customer in this workspace.</p></div>
      <div className="customer-360-heading-actions">
        <button type="button" className="secondary-action" onClick={() => void exportCustomers()} disabled={loading || total === 0}><ArrowDownToLine size={15} />Export</button>
        <button type="button" className="primary-action" onClick={() => { setError(""); setExistingPerson(null); setAddOpen(true); }} disabled={!workspaceId}><Plus size={16} />Add Customer</button>
      </div>
    </header>
    {error && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{error}{existingPerson && <button type="button" className="secondary-action" onClick={() => onOpenCustomer(existingPerson)}>Open existing person</button>}</div>}
    {notice && <div className="module-alert success-alert" role="status">{notice}</div>}
    {!workspaceId ? <div className="customer-360-empty"><div className="empty-icon"><UsersRound size={21} /></div><strong>Choose a workspace</strong><span>Customer records are isolated by workspace.</span></div> : <>
      <div className="customer-360-toolbar">
        <label className="record-search"><Search size={16} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, phone, email, or company…" aria-label="Search customers" /></label>
        <label className="form-field"><span className="sr-only">Category</span><select value={category} onChange={event => { setCategory(event.target.value); setPage(1); }} aria-label="Filter customers by category"><option value="">All categories</option>{["Individual", "Business", "VIP", "Other"].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="form-field"><span className="sr-only">Status</span><select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} aria-label="Filter customers by status"><option value="">All statuses</option>{leadStatuses.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="form-field"><span className="sr-only">Sort customers</span><select value={sortBy} onChange={event => { setSortBy(event.target.value as PeopleSortOption); setPage(1); }} aria-label="Sort customers by name"><option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option></select></label>
      </div>
      <div className="customer-360-list-card">
        <div className="customer-360-list-heading"><div><h3>Customers</h3><p>{loading ? "Loading…" : `${total} ${total === 1 ? "customer" : "customers"}`}</p></div></div>
        {loading ? <div className="customer-360-empty" role="status"><LoaderCircle size={20} className="lead-search-spinner" />Loading customers…</div>
          : customers.length === 0 ? <div className="customer-360-empty"><div className="empty-icon"><UsersRound size={21} /></div><strong>{search || category || status ? "No matching customers" : "No customers yet"}</strong><span>{search || category || status ? "Try changing the search or filters." : "Customers will appear here when an existing person reaches Won / Customer or Customer status."}</span></div>
            : <div className="customer-360-table-wrap"><table className="customer-360-table">
              <thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th>Company</th><th>Category</th><th>Status</th></tr></thead>
              <tbody>{customers.map(customer => {
                const avatarPath = customer.fields.avatarPath;
                const photoUrl = avatarPath ? photoUrls.get(avatarPath) : undefined;
                return <tr key={customer.id}>
                  <td><button type="button" className="customer-360-name" onClick={() => onOpenCustomer(customer)}>
                    <span className="customer-360-avatar">{photoUrl ? <Image src={photoUrl} alt="" width={35} height={35} unoptimized /> : initials(customer.name) || <UsersRound size={17} />}</span>
                    <span><strong>{customer.name}</strong><small>View profile</small></span>
                  </button></td>
                  <td>{customer.fields.phone || customer.fields.whatsapp || "—"}</td>
                  <td>{customer.fields.email || "—"}</td>
                  <td>{customer.fields.company || customer.fields.companyName || customer.fields.business || customer.fields.businessName || "—"}</td>
                  <td>{customer.fields.classification || "—"}</td>
                  <td><span className="customer-360-status">{customer.fields.customerStatus || customer.fields.status || "Customer"}</span></td>
                </tr>;
              })}</tbody>
            </table></div>}
        {!loading && total > pageSize && <nav className="customer-360-pagination" aria-label="Customer pages">
          <button type="button" className="secondary-action" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={page <= 1}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button type="button" className="secondary-action" onClick={() => setPage(current => Math.min(pages, current + 1))} disabled={page >= pages}>Next</button>
        </nav>}
      </div>
    </>}
    {addOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setAddOpen(false); }}>
      <section className="record-modal customer-360-add-modal" role="dialog" aria-modal="true" aria-labelledby="add-customer-title">
        <header><div><h2 id="add-customer-title">Add Customer</h2><p>Creates one canonical person record in Leads, marked as a Customer.</p></div><button type="button" className="close-modal" onClick={() => setAddOpen(false)} aria-label="Close dialog">×</button></header>
        <form onSubmit={event => void addCustomer(event)}>
          <div className="form-grid">
            <label className="form-field full-field">Full name <input name="name" required maxLength={120} autoFocus /></label>
            <label className="form-field">Phone <input name="phone" type="tel" maxLength={40} /></label>
            <label className="form-field">Email <input name="email" type="email" maxLength={254} /></label>
            <label className="form-field">Company / business <input name="company" maxLength={160} /></label>
            <label className="form-field">Category <select name="classification" defaultValue=""><option value="">Select category</option>{["Individual", "Business", "VIP", "Other"].map(value => <option key={value}>{value}</option>)}</select></label>
          </div>
          <p className="form-hint">Customer details remain on the existing master people record; no contact or transaction is duplicated.</p>
          <footer><button type="button" className="secondary-action" onClick={() => setAddOpen(false)} disabled={saving}>Cancel</button><button type="submit" className="primary-action" disabled={saving}>{saving ? "Saving…" : "Save Customer"}</button></footer>
        </form>
      </section>
    </div>}
  </section>;
}
