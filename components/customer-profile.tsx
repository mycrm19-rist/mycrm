"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, BriefcaseBusiness, CalendarDays, Clock3, Download, Eye, FileText, MapPin, Pencil, Plus, Trash2, UserRound, X } from "lucide-react";
import Image from "next/image";
import type { LocalRecord } from "@/lib/crm/types";
import { createCrmRecord, getCustomerProfileData, listCrmBusinessChoices, updateCrmRecord } from "@/lib/supabase/crm-repository";
import { describePersonStatus, isCustomerStatus, leadStageFromStatus } from "@/lib/crm/contact-links";
import { formatAppDate } from "@/lib/crm/date-format";
import AvatarPhotoEditor from "@/components/avatar-photo-editor";
import {
  customerDocumentCategories,
  deleteCustomerDocument,
  getCustomerAvatarUrl,
  getCustomerDocumentUrl,
  listCustomerDocuments,
  removeCustomerAsset,
  updateCustomerDocument,
  uploadCustomerAvatar,
  uploadCustomerDocument,
  type CustomerDocument,
  type CustomerDocumentCategory,
} from "@/lib/supabase/customer-assets";
import ContactActions from "@/components/contact-actions";
import "./customer-profile.css";

const personFormFields = [
  { key: "name", label: "Full name", type: "text", required: true, section: "Personal information" },
  { key: "phone", label: "Phone number", type: "tel", section: "Personal information" },
  { key: "whatsapp", label: "WhatsApp number", type: "tel", section: "Personal information" },
  { key: "email", label: "Email address", type: "email", section: "Personal information" },
  { key: "dateOfBirth", label: "Date of birth", type: "date", section: "Personal information" },
  { key: "address", label: "Address", type: "textarea", section: "Personal information" },
  { key: "company", label: "Company / business", type: "text", section: "Professional and business" },
  { key: "position", label: "Position / occupation", type: "text", section: "Professional and business" },
  { key: "source", label: "Database source", type: "text", section: "Professional and business" },
  { key: "relatedBusinessId", label: "Related business", type: "business", section: "Professional and business" },
  { key: "businessRelationship", label: "Relationship to business", type: "text", section: "Professional and business" },
  { key: "classification", label: "Customer classification", type: "select", options: ["Individual", "Business", "VIP", "Other"], section: "Customer information" },
  { key: "status", label: "Lead status", type: "select", options: ["New", "First Contact", "Follow Up", "Interested", "Negotiation", "Won / Customer", "Lost / No Deal"], section: "Customer information" },
  { key: "temperature", label: "Temperature", type: "select", options: ["HOT", "WARM", "COLD"], section: "Additional information" },
  { key: "priority", label: "Priority", type: "select", options: ["High", "Medium", "Low"], section: "Additional information" },
  { key: "notes", label: "Internal notes", type: "textarea", section: "Additional information" },
];

function firstValue(record: LocalRecord, ...keys: string[]): string {
  for (const key of keys) {
    const value = record.fields[key]?.trim();
    if (value) return value;
  }
  return "";
}

function firstValueFrom(records: LocalRecord[], ...keys: string[]): string {
  for (const record of records) {
    const value = firstValue(record, ...keys);
    if (value) return value;
  }
  return "";
}

function displayDate(value?: string): string {
  if (!value) return "Not available";
  return formatAppDate(value, true);
}

function isCustomer(record: LocalRecord) {
  return isCustomerStatus(record.fields.status, record.fields.customerStatus);
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CustomerProfile({ record, workspaceId, onBack }: {
  record: LocalRecord;
  workspaceId?: string;
  onBack: () => void;
}) {
  const [person, setPerson] = useState(record);
  const [relatedRecords, setRelatedRecords] = useState<LocalRecord[]>([]);
  const [history, setHistory] = useState<LocalRecord[]>([]);
  const [businesses, setBusinesses] = useState<LocalRecord[]>([]);
  const [documents, setDocuments] = useState<CustomerDocument[]>([]);
  const [photoUrl, setPhotoUrl] = useState("");
  const [documentFilter, setDocumentFilter] = useState("");
  const [selectedDocument, setSelectedDocument] = useState<CustomerDocument | null>(null);
  const [documentPreview, setDocumentPreview] = useState<{ document: CustomerDocument; url: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [action, setAction] = useState<"edit" | "editDocument" | "document" | "activity" | "followup" | "task" | "business" | "transaction" | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function refreshProfile(currentPerson: LocalRecord, currentWorkspace: string) {
    const [data, businessChoices] = await Promise.all([
      getCustomerProfileData(currentPerson, currentWorkspace),
      listCrmBusinessChoices(currentWorkspace),
    ]);
    setRelatedRecords(data.relatedRecords);
    setHistory(data.history);
    setBusinesses(businessChoices);
    if (isCustomer(currentPerson)) {
      try {
        setDocuments(await listCustomerDocuments(currentWorkspace, currentPerson.id));
      } catch (reason) {
        setDocuments([]);
        setError(reason instanceof Error ? reason.message : "Could not load customer documents.");
      }
      if (currentPerson.fields.avatarPath) {
        try {
          setPhotoUrl(await getCustomerAvatarUrl(currentWorkspace, currentPerson.id, currentPerson.fields.avatarPath));
        } catch (reason) {
          setPhotoUrl("");
          setError(reason instanceof Error ? reason.message : "Could not load the customer photo.");
        }
      } else {
        setPhotoUrl("");
      }
    } else {
      setDocuments([]);
      setPhotoUrl("");
    }
  }

  useEffect(() => {
    let active = true;
    setPerson(record);
    setRelatedRecords([]);
    setHistory([]);
    setDocuments([]);
    setPhotoUrl("");
    if (!workspaceId) {
      setLoading(false);
      setError("Choose an active workspace to view this profile.");
      return () => { active = false; };
    }

    setLoading(true);
    setError("");
    void refreshProfile(record, workspaceId).then(() => {
      if (!active) return;
    }).catch(reason => {
      if (!active) return;
      setError(reason instanceof Error ? reason.message : "Could not load this customer profile.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [record, workspaceId]);

  async function saveCustomerAvatar(file: File) {
    if (!workspaceId) throw new Error("Choose an active workspace.");
    const uploadedPath = await uploadCustomerAvatar(person, workspaceId, file);
    const previousPath = person.fields.avatarPath;
    let updated: LocalRecord;
    try {
      updated = await updateCrmRecord(person.id, {
        name: person.name,
        fields: { ...person.fields, avatarPath: uploadedPath },
        workspaceId,
      }, workspaceId);
    } catch (reason) {
      try {
        await removeCustomerAsset(workspaceId, person.id, uploadedPath);
      } catch (cleanupError) {
        throw new Error(`Could not connect the photo to this customer (${reason instanceof Error ? reason.message : "unknown error"}), and the uploaded file could not be cleaned up (${cleanupError instanceof Error ? cleanupError.message : "unknown error"}).`);
      }
      throw reason;
    }
    setPerson(updated);
    await refreshProfile(updated, workspaceId);
    if (previousPath) await removeCustomerAsset(workspaceId, person.id, previousPath);
    setNotice("Customer photo saved to private Supabase Storage.");
  }

  async function removeCustomerAvatar() {
    if (!workspaceId || !person.fields.avatarPath) return;
    const previousPath = person.fields.avatarPath;
    const remainingFields = { ...person.fields };
    delete remainingFields.avatarPath;
    const updated = await updateCrmRecord(person.id, {
      name: person.name,
      fields: remainingFields,
      workspaceId,
    }, workspaceId);
    setPerson(updated);
    await refreshProfile(updated, workspaceId);
    await removeCustomerAsset(workspaceId, person.id, previousPath);
    setNotice("Customer photo removed.");
  }

  async function openDocument(document: CustomerDocument, download = false) {
    if (!workspaceId) {
      setError("Choose an active workspace.");
      return;
    }
    setError("");
    try {
      const url = await getCustomerDocumentUrl(workspaceId, person.id, document.filePath, download ? document.fileName : false);
      if (download) {
        const anchor = window.document.createElement("a");
        anchor.href = url;
        anchor.rel = "noopener noreferrer";
        anchor.download = document.fileName;
        anchor.click();
      } else {
        setDocumentPreview({ document, url });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open this document.");
    }
  }

  async function deleteDocument(document: CustomerDocument) {
    if (!workspaceId) {
      setError("Choose an active workspace.");
      return;
    }
    setError("");
    try {
      await deleteCustomerDocument(workspaceId, person.id, document.documentId);
      setDocuments(current => current.filter(item => item.documentId !== document.documentId));
      await refreshProfile(person, workspaceId);
      setNotice("Document deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this document.");
    }
  }

  async function deleteNotes() {
    if (!workspaceId || !person.fields.notes?.trim()) return;
    if (!window.confirm("Delete the customer notes?")) return;
    setError("");
    setNotice("");
    try {
      const updated = await updateCrmRecord(person.id, {
        name: person.name,
        fields: { ...person.fields, notes: "" },
        workspaceId,
      }, workspaceId);
      setPerson(updated);
      setNotice("Customer notes deleted. The change is recorded in CRM activity history.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete the customer notes.");
    }
  }

  async function saveAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId) {
      setError("Choose an active workspace.");
      return;
    }

    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(Array.from(data.entries()).map(([key, value]) => [key, String(value).trim()]));
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (action === "document") {
        const file = data.get("file");
        if (!(file instanceof File) || !file.name) throw new Error("Choose a document to upload.");
        await uploadCustomerDocument(
          workspaceId,
          person.id,
          file,
          values.category as CustomerDocumentCategory,
        );
        await refreshProfile(person, workspaceId);
        setNotice("Document uploaded to private Supabase Storage.");
      } else if (action === "editDocument") {
        if (!selectedDocument) throw new Error("Choose a document to edit.");
        const updated = await updateCustomerDocument(
          workspaceId,
          person.id,
          selectedDocument.documentId,
          values.fileName,
          values.category as CustomerDocumentCategory,
        );
        setDocuments(current => current.map(document => document.documentId === updated.documentId ? updated : document));
        await refreshProfile(person, workspaceId);
        setNotice("Document details updated.");
      } else if (action === "edit") {
        const name = values.name?.trim();
        if (!name) throw new Error("Full name is required.");
        const updated = await updateCrmRecord(person.id, {
          name,
          fields: {
            ...person.fields,
            ...Object.fromEntries(personFormFields.filter(field => field.key !== "name").map(field => [field.key, values[field.key] ?? ""])),
            status: leadStageFromStatus(values.status || person.fields.status),
          },
          workspaceId,
        }, workspaceId);
        setPerson(updated);
        await refreshProfile(updated, workspaceId);
        setNotice("Person information updated.");
      } else if (action === "business") {
        const businessId = values.relatedBusinessId;
        if (!businessId || !businesses.some(business => business.id === businessId)) {
          throw new Error("Select an existing business in this workspace.");
        }
        const business = businesses.find(item => item.id === businessId)!;
        const updated = await updateCrmRecord(person.id, {
          name: person.name,
          fields: { ...person.fields, relatedBusinessId: business.id, company: business.name },
          workspaceId,
        }, workspaceId);
        setPerson(updated);
        await refreshProfile(updated, workspaceId);
        setNotice(`Linked ${business.name} to ${person.name}.`);
      } else {
        const recordModule = action === "activity" || action === "transaction" ? "activities" : action === "followup" ? "followups" : "tasks";
        const isTransaction = action === "transaction";
        const name = isTransaction ? `${values.product} transaction` : values.name;
        if (!name) throw new Error(isTransaction ? "Products / services are required." : "A title is required.");
        const previousFields = person.fields;
        if (isTransaction) {
          const updated = await updateCrmRecord(person.id, {
            name: person.name,
            fields: { ...person.fields, status: "Won / Customer", customerStatus: "Customer" },
            workspaceId,
          }, workspaceId);
          setPerson(updated);
        }
        try {
          await createCrmRecord(recordModule, {
            name,
            workspaceId,
            fields: {
              ...values,
              kind: isTransaction ? "Transaction" : values.kind ?? "",
              status: isTransaction ? "Successful" : values.status ?? "Upcoming",
              customerId: person.id,
              sourceCompany: businesses.find(business => business.id === values.sourceCompanyId)?.name ?? "",
            },
          }, workspaceId);
        } catch (recordError) {
          if (isTransaction) {
            try {
              const restored = await updateCrmRecord(person.id, { name: person.name, fields: previousFields, workspaceId }, workspaceId);
              setPerson(restored);
            } catch (rollbackError) {
              throw new Error(`Transaction was not saved (${recordError instanceof Error ? recordError.message : "unknown error"}), and customer status could not be restored (${rollbackError instanceof Error ? rollbackError.message : "unknown error"}).`);
            }
          }
          throw recordError;
        }
        await refreshProfile(person, workspaceId);
        setNotice(isTransaction ? "Transaction saved. This person is now a Customer." : "Related record saved.");
      }
      setAction(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this information.");
    } finally {
      setSaving(false);
    }
  }

  const contactRecords = relatedRecords.filter(item => ["leads", "contacts", "customers"].includes(item.module));
  const identityRecords = [person, ...contactRecords.filter(item => item.id !== person.id)];
  const leadRecord = identityRecords.find(item => item.module === "leads");
  const schedules = relatedRecords.filter(item => ["tasks", "calendar", "followups"].includes(item.module));
  const communications = relatedRecords.filter(item => item.module === "activities");
  const latestCommunication = communications
    .filter(item => ["phone call", "whatsapp", "email", "meeting", "follow-up", "follow up"].includes((item.fields.kind ?? "").toLowerCase()))
    .sort((left, right) => new Date(right.fields.date || right.updatedAt).getTime() - new Date(left.fields.date || left.updatedAt).getTime())[0];
  const phone = firstValueFrom(identityRecords, "phone");
  const whatsapp = firstValueFrom(identityRecords, "whatsapp");
  const email = firstValueFrom(identityRecords, "email");
  const lastContacted = firstValueFrom(identityRecords, "lastContacted", "lastContactedAt") || latestCommunication?.fields.date || "";
  const company = firstValueFrom(identityRecords, "company", "companyName", "business")
    || businesses.find(item => item.id === person.fields.relatedBusinessId)?.name
    || relatedRecords.find(item => item.module === "companies")?.name
    || "";
  const relatedBusiness = businesses.find(item => item.id === person.fields.relatedBusinessId);
  const position = firstValueFrom(identityRecords, "position", "jobTitle", "occupation", "role");
  const address = firstValueFrom(identityRecords, "address");
  const notes = firstValueFrom(identityRecords, "notes");
  const source = firstValueFrom(identityRecords, "source");
  const owner = firstValueFrom(identityRecords, "owner", "assignedTo", "salesRep", "pic");

  return <section className="customer-profile" aria-labelledby="customer-profile-title">
    <div className="customer-profile-toolbar">
      <button className="secondary-action" onClick={onBack}><ArrowLeft size={15} /> Back</button>
      <span>Person ID: {person.id}</span>
    </div>
    {error && <div className="module-alert error-alert" role="alert">{error}</div>}
    {notice && <div className="module-alert success-alert" role="status">{notice}</div>}
    <div className="customer-profile-card">
      <header className="customer-profile-header">
        {isCustomer(person) ? <AvatarPhotoEditor photoUrl={photoUrl} initials={person.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("")} label="customer" onSave={saveCustomerAvatar} onRemove={removeCustomerAvatar} /> : <div className="customer-profile-avatar">{photoUrl ? <Image src={photoUrl} alt="" width={64} height={64} unoptimized /> : <UserRound size={22} />}</div>}
        <div className="customer-profile-title">
          <span className="profile-eyebrow">CUSTOMER 360</span>
          <h2 id="customer-profile-title">{person.name}</h2>
          <p>{company || record.module.replaceAll("_", " ")} · {describePersonStatus(person.fields.status, person.fields.customerStatus)}</p>
        </div>
        <ContactActions phone={phone} whatsapp={whatsapp} email={email} />
      </header>
      <div className="profile-actions">
        <button type="button" className="secondary-action" onClick={() => setAction("edit")}><Pencil size={14} /> Edit Profile</button>
        {isCustomer(person) && <button type="button" className="primary-action" onClick={() => setAction("document")}><Plus size={14} /> Add Document</button>}
        <button type="button" className="secondary-action" onClick={() => setAction("activity")}><Plus size={14} /> Add Activity</button>
        <button type="button" className="secondary-action" onClick={() => setAction("followup")}><CalendarDays size={14} /> Schedule Follow-up</button>
        <button type="button" className="secondary-action" onClick={() => setAction("task")}><Plus size={14} /> Add Task</button>
        <button type="button" className="secondary-action" onClick={() => setAction("business")}><BriefcaseBusiness size={14} /> Link Business</button>
        <button type="button" className="primary-action" onClick={() => setAction("transaction")}><Plus size={14} /> Add Transaction</button>
      </div>
      <div className="customer-profile-grid">
        <section className="profile-panel">
          <h3>Basic information</h3>
          <dl className="profile-details">
            <div><dt>Phone / WhatsApp</dt><dd><ContactActions phone={phone} whatsapp={whatsapp} /></dd></div>
            <div><dt>Email</dt><dd><ContactActions email={email} /></dd></div>
            <div><dt>Company / business</dt><dd>{company || "Not available"}</dd></div>
            <div><dt>Related business</dt><dd>{relatedBusiness?.name || "Not linked"}</dd></div>
            <div><dt>Relationship to business</dt><dd>{firstValueFrom(identityRecords, "businessRelationship") || "Not available"}</dd></div>
            <div><dt>Position</dt><dd>{position || "Not available"}</dd></div>
            <div><dt>Address</dt><dd>{address ? <><MapPin size={14} />{address}</> : "Not available"}</dd></div>
          </dl>
        </section>
        <section className="profile-panel">
          <h3>CRM information</h3>
          <dl className="profile-details">
            <div><dt>Lead status</dt><dd>{leadRecord ? leadStageFromStatus(leadRecord.fields.status) : "Not available"}</dd></div>
            <div><dt>Pipeline stage</dt><dd>{leadRecord ? leadStageFromStatus(leadRecord.fields.status) : "Not available"}</dd></div>
            <div><dt>Lead source</dt><dd>{source || "Not available"}</dd></div>
            <div><dt>Customer classification</dt><dd>{firstValueFrom(identityRecords, "classification") || "Not available"}</dd></div>
            <div><dt>Lead / Customer status</dt><dd>{describePersonStatus(person.fields.status, person.fields.customerStatus)}</dd></div>
            <div><dt>Temperature / priority</dt><dd>{[firstValueFrom(identityRecords, "temperature"), firstValueFrom(identityRecords, "priority")].filter(Boolean).join(" / ") || "Not available"}</dd></div>
            <div><dt>Sales owner / PIC</dt><dd>{owner || "Not available"}</dd></div>
            <div><dt>First entered</dt><dd><CalendarDays size={14} />{displayDate(person.createdAt)}</dd></div>
            <div><dt>Last contacted</dt><dd><Clock3 size={14} />{displayDate(lastContacted)}</dd></div>
          </dl>
        </section>
      </div>
      <section className="profile-panel related-records-panel customer-notes-panel">
        <div className="customer-panel-heading"><h3>Notes</h3><div>
          <button type="button" className="secondary-action" onClick={() => setAction("edit")}><Pencil size={13} />Edit Notes</button>
          {notes && <button type="button" className="avatar-remove-action" onClick={() => void deleteNotes()}><Trash2 size={13} />Delete</button>}
        </div></div>
        {notes ? <p className="customer-notes-content">{notes}</p> : <p className="profile-loading">No notes have been added.</p>}
      </section>
      {isCustomer(person) && <section className="profile-panel related-records-panel customer-documents-panel">
        <div className="customer-panel-heading"><div><h3>Documents &amp; Files</h3><p>Private customer documents in this workspace.</p></div>
          <label className="form-field customer-document-filter"><span className="sr-only">Filter documents by category</span><select value={documentFilter} onChange={event => setDocumentFilter(event.target.value)} aria-label="Filter documents by category"><option value="">All categories</option>{customerDocumentCategories.map(category => <option key={category}>{category}</option>)}</select></label>
        </div>
        {loading ? <p className="profile-loading">Loading documents…</p> : documents.filter(document => !documentFilter || document.category === documentFilter).length === 0
          ? <p className="profile-loading">{documentFilter ? "No documents in this category." : "No customer documents have been uploaded."}</p>
          : <div className="customer-document-list">{documents.filter(document => !documentFilter || document.category === documentFilter).map(document => (
            <article className="customer-document-row" key={document.documentId}>
              <span className="customer-document-icon"><FileText size={17} /></span>
              <div className="customer-document-info"><strong>{document.fileName}</strong><small title={document.uploadedBy ?? undefined}>{document.category} · {formatFileSize(document.fileSize)} · {displayDate(document.createdAt)} · {document.uploadedBy ? `Uploaded by user ${document.uploadedBy.slice(0, 8)}` : "Uploader unavailable"}</small></div>
              <div className="customer-document-actions">
                <button type="button" className="secondary-action" onClick={() => void openDocument(document)} title="Preview document"><Eye size={14} /><span>Preview</span></button>
                <button type="button" className="secondary-action" onClick={() => void openDocument(document, true)} title="Download document"><Download size={14} /><span>Download</span></button>
                <button type="button" className="secondary-action" onClick={() => { setSelectedDocument(document); setAction("editDocument"); }} title="Edit document name and category"><Pencil size={14} /><span>Edit</span></button>
                <button type="button" className="avatar-remove-action" onClick={() => {
                  if (window.confirm(`Delete “${document.fileName}”?`)) void deleteDocument(document);
                }} title="Delete document"><Trash2 size={14} /><span>Delete</span></button>
              </div>
            </article>
          ))}</div>}
      </section>}
    </div>
    <div className="customer-profile-grid profile-lower-grid">
      <section className="profile-panel">
        <h3>Activity and change history</h3>
        {loading ? <p className="profile-loading" role="status">Loading profile history…</p> : communications.length === 0 && history.length === 0 ? <p className="profile-loading">No communication or change history yet.</p> : <ol className="profile-timeline">
          {[...communications, ...history].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()).map(item => (
            <li key={`${item.module}-${item.id}`}>
              <span className="timeline-dot" />
              <div><strong>{item.name}</strong><small title={item.fields.actorId}>{item.fields.kind || item.fields.module} · {displayDate(item.fields.date || item.createdAt)}{item.fields.actorId ? ` · User ${item.fields.actorId.slice(0, 8)}` : ""}</small>
                {item.fields.notes && <p>{item.fields.notes}</p>}
              </div>
            </li>
          ))}
        </ol>}
      </section>
      <section className="profile-panel">
        <h3>Tasks and follow-up schedule</h3>
        {loading ? <p className="profile-loading" role="status">Loading schedules…</p> : schedules.length === 0 ? <p className="profile-loading">No linked tasks or follow-ups.</p> : <ul className="profile-schedules">
          {schedules.map(item => <li key={item.id}>
            <CalendarDays size={15} />
            <span><strong>{item.name}</strong><small>{item.module} · {displayDate(item.fields.dueDate || item.fields.date)}{item.fields.status ? ` · ${item.fields.status}` : ""}</small></span>
          </li>)}
        </ul>}
      </section>
    </div>
    <section className="profile-panel related-records-panel">
      <h3>Transaction history</h3>
      {loading ? <p className="profile-loading" role="status">Loading transactions…</p> : communications.filter(item => item.fields.kind === "Transaction").length === 0 ? <p className="profile-loading">No transactions recorded for this person.</p> : <ul className="profile-schedules">
        {communications.filter(item => item.fields.kind === "Transaction").map(item => (
          <li key={item.id}><BriefcaseBusiness size={15} /><span><strong>{item.fields.product || item.name}</strong><small>{displayDate(item.fields.transactionDate || item.fields.date)}{item.fields.value ? ` · ${item.fields.value}` : ""}{item.fields.sourceCompany ? ` · ${item.fields.sourceCompany}` : ""}</small>{item.fields.notes && <small>{item.fields.notes}</small>}</span></li>
        ))}
      </ul>}
    </section>
    <section className="profile-panel related-records-panel">
      <h3>Connected customer records</h3>
      {loading ? <p className="profile-loading" role="status">Loading connected records…</p> : contactRecords.length <= 1 ? <p className="profile-loading">No other records share this customer’s phone number or email.</p> : <ul className="profile-schedules">
        {contactRecords.filter(item => item.id !== record.id).map(item => <li key={item.id}>
          <BriefcaseBusiness size={15} /><span><strong>{item.name}</strong><small>{item.module} · {item.fields.status || item.fields.company || item.fields.email || item.fields.phone || "Customer record"}</small></span>
        </li>)}
      </ul>}
    </section>
    {action && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setAction(null); }}>
      <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="person-action-title">
        <header><div><h2 id="person-action-title">{action === "edit" ? "Edit Profile" : action === "editDocument" ? "Edit Document" : action === "document" ? "Add Document" : action === "activity" ? "Log Activity" : action === "followup" ? "Schedule Follow-up" : action === "task" ? "Add Task" : action === "business" ? "Link Business" : "Add Transaction"}</h2><p>{person.name} · changes apply to this person record.</p></div><button type="button" className="close-modal" onClick={() => { setAction(null); setSelectedDocument(null); }} aria-label="Close dialog"><X size={18} /></button></header>
        <form onSubmit={event => void saveAction(event)}>
          {action === "document" ? <div className="form-grid">
            <label className="form-field full-field">File <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx" required /></label>
            <label className="form-field full-field">Category <select name="category" defaultValue="Other" required>{customerDocumentCategories.map(category => <option key={category}>{category}</option>)}</select></label>
            <p className="form-hint full-field">PDF, JPG, PNG, WEBP, DOC/DOCX, XLS/XLSX, and PPT/PPTX up to 25 MB. Uploads stay private to this workspace.</p>
          </div> : action === "editDocument" && selectedDocument ? <div className="form-grid">
            <label className="form-field full-field">File name <input name="fileName" defaultValue={selectedDocument.fileName} required maxLength={255} /></label>
            <label className="form-field full-field">Category <select name="category" defaultValue={selectedDocument.category} required>{customerDocumentCategories.map(category => <option key={category}>{category}</option>)}</select></label>
          </div> : action === "edit" ? ["Personal information", "Professional and business", "Customer information", "Additional information"].map(section => (
            <section className="form-section" key={section}><h3>{section}</h3><div className="form-grid">
              {personFormFields.filter(field => field.section === section).map(field => <label key={field.key} className={`form-field${field.type === "textarea" ? " full-field" : ""}`}>
                {field.label}{field.required && <span className="required-marker"> *</span>}
                {field.type === "select" ? <select name={field.key} defaultValue={field.key === "status" ? leadStageFromStatus(person.fields.status) : person.fields[field.key] ?? ""} required={field.required}><option value="">Select…</option>{field.options?.map(option => <option key={option} value={option}>{option}</option>)}</select>
                  : field.type === "business" ? <select name={field.key} defaultValue={person.fields.relatedBusinessId ?? ""}><option value="">Not linked</option>{businesses.map(business => <option key={business.id} value={business.id}>{business.name}</option>)}</select>
                    : field.type === "textarea" ? <textarea name={field.key} defaultValue={person.fields[field.key] ?? ""} rows={3} placeholder={`${field.label} (optional)`} />
                      : <input name={field.key} type={field.type} defaultValue={field.key === "name" ? person.name : person.fields[field.key] ?? ""} required={field.required} placeholder={`${field.label} (optional)`} />}
              </label>)}
            </div></section>
          )) : action === "business" ? <label className="form-field">Business <select name="relatedBusinessId" defaultValue={person.fields.relatedBusinessId ?? ""} required><option value="">Choose an existing business</option>{businesses.map(business => <option key={business.id} value={business.id}>{business.name}</option>)}</select></label>
            : action === "transaction" ? <div className="form-grid">
              <label className="form-field">Products / services <input name="product" required placeholder="What was purchased?" /></label>
              <label className="form-field">Transaction date <input name="transactionDate" type="date" required /></label>
              <label className="form-field">Transaction value <input name="value" type="number" min="0" step="0.01" placeholder="Optional" /></label>
              <label className="form-field">Currency <select name="currency" defaultValue="IDR">{["IDR", "USD", "SGD", "EUR"].map(currency => <option key={currency}>{currency}</option>)}</select></label>
              <label className="form-field">Transaction source / business <select name="sourceCompanyId"><option value="">Select a business (optional)</option>{businesses.map(business => <option key={business.id} value={business.id}>{business.name}</option>)}</select></label>
              <label className="form-field full-field">Notes <textarea name="notes" rows={3} placeholder="Optional transaction details" /></label>
            </div> : <div className="form-grid">
              <label className="form-field full-field">Title <input name="name" required placeholder={action === "activity" ? "What happened?" : action === "followup" ? "What needs follow-up?" : "What needs to be done?"} /></label>
              {action === "activity" && <label className="form-field">Activity type <select name="kind" defaultValue="Note">{["Phone Call", "WhatsApp", "Email", "Meeting", "Follow-up", "Note", "Other"].map(kind => <option key={kind}>{kind}</option>)}</select></label>}
              <label className="form-field">{action === "followup" ? "Follow-up date" : action === "task" ? "Due date" : "Date and time"}<input name={action === "task" ? "dueDate" : action === "followup" ? "date" : "date"} type={action === "activity" ? "datetime-local" : "date"} required={action === "followup"} /></label>
              {action === "task" && <label className="form-field">Priority <select name="priority"><option value="">Select (optional)</option>{["Low", "Medium", "High", "Urgent"].map(priority => <option key={priority}>{priority}</option>)}</select></label>}
              <label className="form-field full-field">Notes <textarea name="notes" rows={3} placeholder="Optional details" /></label>
            </div>}
          <footer><button type="button" className="secondary-action" onClick={() => { setAction(null); setSelectedDocument(null); }} disabled={saving}>Cancel</button><button type="submit" className="primary-action" disabled={saving}>{saving ? action === "document" ? "Uploading…" : "Saving…" : action === "document" ? "Upload Document" : "Save"}</button></footer>
        </form>
      </section>
    </div>}
    {documentPreview && <div className="modal-backdrop document-preview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDocumentPreview(null); }}>
      <section className="document-preview-modal" role="dialog" aria-modal="true" aria-labelledby="document-preview-title">
        <header><div><h2 id="document-preview-title">{documentPreview.document.fileName}</h2><p>{documentPreview.document.category} · {formatFileSize(documentPreview.document.fileSize)}</p></div><button type="button" className="close-modal" onClick={() => setDocumentPreview(null)} aria-label="Close preview"><X size={18} /></button></header>
        <div className="document-preview-content">
          {documentPreview.document.mimeType.startsWith("image/") ? <Image src={documentPreview.url} alt={documentPreview.document.fileName} width={1200} height={900} unoptimized />
            : documentPreview.document.mimeType === "application/pdf" ? <iframe src={documentPreview.url} title={`Preview of ${documentPreview.document.fileName}`} />
              : <p>Inline preview is not available for this file type. <a href={documentPreview.url} target="_blank" rel="noreferrer">Open the private file</a> or use Download.</p>}
        </div>
      </section>
    </div>}
  </section>;
}
