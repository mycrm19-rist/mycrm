"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import {
  listPendingCrmAssetCleanupJobs,
  retryCrmAssetCleanupJob,
  type CrmAssetCleanupJob,
} from "@/lib/supabase/crm-repository";
import "./asset-cleanup-retry.css";

export default function AssetCleanupRetry({ workspaceId }: { workspaceId?: string | null }) {
  const [jobs, setJobs] = useState<CrmAssetCleanupJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    if (!workspaceId) {
      setJobs([]);
      return;
    }
    setLoading(true);
    try {
      setJobs(await listPendingCrmAssetCleanupJobs(workspaceId));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load pending file cleanup.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    void refresh();
    window.addEventListener("mycrm-asset-cleanup-updated", refresh);
    return () => window.removeEventListener("mycrm-asset-cleanup-updated", refresh);
  }, [refresh]);

  async function retry(job: CrmAssetCleanupJob) {
    if (!workspaceId) return;
    setWorkingId(job.job_id);
    setError("");
    setNotice("");
    try {
      await retryCrmAssetCleanupJob(workspaceId, job.job_id);
      setNotice("File cleanup retry completed.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not retry file cleanup.");
      await refresh();
    } finally {
      setWorkingId("");
    }
  }

  if (!workspaceId || (!jobs.length && !loading && !error)) return null;

  return <section className="asset-cleanup-panel records-card" aria-labelledby="asset-cleanup-title">
    <div className="records-card-header">
      <div><h2 id="asset-cleanup-title">Pending private-file cleanup</h2><p>{loading ? "Checking cleanup jobs…" : `${jobs.length} file${jobs.length === 1 ? "" : "s"} need${jobs.length === 1 ? "s" : ""} retry`}</p></div>
    </div>
    {error && <p className="module-alert error-alert" role="alert"><CircleAlert size={15} />{error}</p>}
    {notice && <p className="module-alert success-alert" role="status">{notice}</p>}
    {jobs.map(job => <div className="asset-cleanup-row" key={job.job_id}>
      <span><strong>{job.file_path.split("/").pop()}</strong><small>Record {job.record_id} · Attempts {job.attempt_count}{job.last_error ? ` · ${job.last_error}` : ""}</small></span>
      <button type="button" className="secondary-action" onClick={() => void retry(job)} disabled={workingId === job.job_id}>
        {workingId === job.job_id ? <LoaderCircle size={14} className="lead-search-spinner" /> : <RefreshCw size={14} />}
        {workingId === job.job_id ? "Retrying…" : "Retry"}
      </button>
    </div>)}
  </section>;
}
