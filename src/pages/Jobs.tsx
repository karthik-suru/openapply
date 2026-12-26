import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Briefcase, RefreshCw, Search, Wifi, X } from "lucide-react";
import { JobCard } from "../components/JobCard";
import { EmptyState, Spinner } from "../components/Bits";
import { useToast } from "../context/ToastContext";
import { apiGet, apiPost, errorMessage } from "../lib/api";
import { cx, timeAgo } from "../lib/format";
import type { Job, JobsResponse } from "../lib/types";

const PAGE_SIZE = 12;

export function Jobs() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [remote, setRemote] = useState("");
  const [sort, setSort] = useState("match");
  const [source, setSource] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<JobsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(q.trim());
      setOffset(0);
    }, 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (debouncedQ) params.set("q", debouncedQ);
    if (remote) params.set("remote", remote);
    if (sort) params.set("sort", sort);
    if (source) params.set("source", source);
    if (savedOnly) params.set("saved", "1");
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));
    try {
      const res = await apiGet<JobsResponse>(`/api/jobs?${params.toString()}`);
      if (id === reqId.current) setData(res);
    } catch (e) {
      if (id === reqId.current) setError(errorMessage(e));
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [debouncedQ, remote, sort, source, savedOnly, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    try {
      const res = await apiPost<{ status: JobsResponse["status"] }>("/api/jobs/refresh", {});
      const ok = res.status.providers.filter((p) => p.ok && p.id !== "sample").length;
      toast.success(res.status.hasLive ? `Feed refreshed — ${ok} live source${ok === 1 ? "" : "s"} responded.` : "Live feeds were unreachable, so sample listings are shown.");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }

  async function toggleSave(job: Job) {
    setSavingId(job.id);
    try {
      const res = await apiPost<{ saved: boolean }>(`/api/jobs/${job.id}/save`, {});
      setData((prev) =>
        prev
          ? {
              ...prev,
              jobs: savedOnly && !res.saved ? prev.jobs.filter((j) => j.id !== job.id) : prev.jobs.map((j) => (j.id === job.id ? { ...j, saved: res.saved } : j)),
              total: savedOnly && !res.saved ? Math.max(0, prev.total - 1) : prev.total,
            }
          : prev
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingId(null);
    }
  }

  const status = data?.status;
  const providers = useMemo(() => (status?.providers || []).filter((p) => p.id !== "sample"), [status]);
  const sourceOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { id: string; label: string }[] = [];
    for (const p of status?.providers || []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      opts.push({ id: p.id, label: p.label || p.id });
    }
    return opts;
  }, [status]);

  const total = data?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);
  const filtersActive = Boolean(debouncedQ || remote || source || savedOnly || sort !== "match");

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Job feed</p>
          <h1 className="page-title">Find your next role</h1>
          <p className="page-sub">Public listings from six free job sources, scored against your profile. Click any role to see the match breakdown and prepare a kit.</p>
        </div>
        <div className="page-head__actions">
          <span className={cx("feed-status", status?.hasLive ? "feed-status--live" : "feed-status--sample")}>
            <i /> {status?.hasLive ? "Live feeds" : "Sample listings"}
            {status?.lastRefresh ? ` · updated ${timeAgo(status.lastRefresh)}` : ""}
          </span>
          <button type="button" className="btn btn--outline" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? <Spinner size={16} /> : <RefreshCw size={16} />}
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {providers.length > 0 && (
        <div className="feed-strip" aria-label="Job source status">
          {providers.map((p) => (
            <span key={p.id} className={cx("feed-chip", p.ok ? "is-ok" : "is-fail")} title={p.error || (p.ok ? "Feed responded" : "Feed unavailable")}>
              <i /> {p.label || p.id}
              {p.ok ? <em>{p.count ?? 0}</em> : <em>unavailable</em>}
            </span>
          ))}
        </div>
      )}

      <div className="filter-bar">
        <div className="search-box">
          <Search size={18} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, company, skill or keyword…"
            aria-label="Search jobs"
          />
          {q && (
            <button type="button" className="search-box__clear" onClick={() => setQ("")} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
        </div>
        <div className="segmented" role="group" aria-label="Workplace type">
          {[
            { v: "", label: "Any" },
            { v: "remote", label: "Remote" },
            { v: "onsite", label: "On-site" },
          ].map((o) => (
            <button
              key={o.v}
              type="button"
              className={cx(remote === o.v && "is-active")}
              onClick={() => {
                setRemote(o.v);
                setOffset(0);
              }}
            >
              {o.v === "remote" && <Wifi size={14} />}
              {o.label}
            </button>
          ))}
        </div>
        <select
          className="select select--inline"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setOffset(0);
          }}
          aria-label="Sort jobs"
        >
          <option value="match">Best match</option>
          <option value="newest">Newest first</option>
          <option value="salary">Highest salary</option>
        </select>
        <select
          className="select select--inline"
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setOffset(0);
          }}
          aria-label="Filter by source"
        >
          <option value="">All sources</option>
          {sourceOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.id === "sample" ? "Sample listings" : o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={cx("toggle-chip", savedOnly && "is-active")}
          onClick={() => {
            setSavedOnly((s) => !s);
            setOffset(0);
          }}
          aria-pressed={savedOnly}
        >
          <Bookmark size={15} /> Saved only
        </button>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      {status && !status.hasLive && !loading && (
        <div className="alert alert--info">
          <Briefcase size={16} /> Live job feeds couldn’t be reached, so these are clearly-labelled sample listings so you can explore every
          feature. Try “Refresh” when you’re online.
        </div>
      )}

      {loading && !data ? (
        <div className="job-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div className="job-card job-card--skeleton" key={i}>
              <div className="sk sk--avatar" />
              <div className="sk sk--line" style={{ width: "65%" }} />
              <div className="sk sk--line" style={{ width: "40%" }} />
              <div className="sk sk--line" style={{ width: "90%" }} />
              <div className="sk sk--line" style={{ width: "50%" }} />
            </div>
          ))}
        </div>
      ) : data && data.jobs.length === 0 ? (
        <EmptyState
          icon={<Search size={24} />}
          title={savedOnly ? "No saved roles match these filters" : "No roles match these filters"}
          action={
            filtersActive ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  setQ("");
                  setRemote("");
                  setSource("");
                  setSavedOnly(false);
                  setSort("match");
                  setOffset(0);
                }}
              >
                Clear all filters
              </button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={() => void refresh()} disabled={refreshing}>
                <RefreshCw size={15} /> Refresh the feed
              </button>
            )
          }
        >
          {savedOnly
            ? "Save roles with the bookmark button and they’ll collect here."
            : "Try a broader keyword, a different source, or clear the filters. New roles arrive every time the feed refreshes."}
        </EmptyState>
      ) : (
        <>
          <div className="results-bar">
            <span>
              {loading ? "Updating results…" : `${total.toLocaleString()} role${total === 1 ? "" : "s"} found`}
              {total > 0 && ` · showing ${from}–${to}`}
            </span>
            {filtersActive && (
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setQ("");
                  setRemote("");
                  setSource("");
                  setSavedOnly(false);
                  setSort("match");
                  setOffset(0);
                }}
              >
                Reset filters
              </button>
            )}
          </div>
          <div className={cx("job-grid", loading && "is-loading")}>
            {data!.jobs.map((job) => (
              <JobCard key={job.id} job={job} onToggleSave={toggleSave} saving={savingId === job.id} />
            ))}
          </div>
          {total > PAGE_SIZE && (
            <div className="pager">
              <button type="button" className="btn btn--outline btn--sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                ← Previous
              </button>
              <span>
                Page {Math.floor(offset / PAGE_SIZE) + 1} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
              </span>
              <button type="button" className="btn btn--outline btn--sm" disabled={to >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>
                Next →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
