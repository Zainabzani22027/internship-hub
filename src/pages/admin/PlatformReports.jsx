import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowLeft, FaFlag, FaSearch } from "react-icons/fa";

import { apiGet, apiPut } from "../../utils/api";

const STATUS_FILTERS = ["PENDING", "REVIEWED", "RESOLVED", "DISMISSED"];

const statusStyles = {
  PENDING: "bg-amber-50 text-amber-700",
  REVIEWED: "bg-blue-50 text-blue-700",
  RESOLVED: "bg-green-50 text-green-700",
  DISMISSED: "bg-slate-100 text-slate-600",
};

const reasonLabels = {
  FAKE_LISTING: "Fake listing",
  SCAM_OR_PAYMENT_REQUEST: "Scam or payment request",
  INAPPROPRIATE_CONTENT: "Inappropriate content",
  MISLEADING_INFORMATION: "Misleading information",
  OTHER: "Other",
};

const label = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/^\w/, (character) => character.toUpperCase());

const formatDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

const isClosed = (report) =>
  report.status === "RESOLVED" || report.status === "DISMISSED";

/*
| Admin moderation page for reports submitted by students.
*/
function PlatformReports() {
  const [reports, setReports] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const [selectedId, setSelectedId] = useState(null);
  const [adminNote, setAdminNote] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (search) params.set("search", search);
      if (status) params.set("status", status);

      const query = params.toString();
      const data = await apiGet(
        `/admin/reports${query ? `?${query}` : ""}`
      );

      setReports(Array.isArray(data.reports) ? data.reports : []);
    } catch (err) {
      setReports([]);
      setError(err.message || "Unable to load reports.");
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    load();
  }, [load]);

  const selected = reports.find((report) => report.id === selectedId) || null;

  const handleSearch = (event) => {
    event.preventDefault();
    setSearch(searchInput.trim());
  };

  const selectReport = (report) => {
    setSelectedId(report.id);
    setAdminNote(report.admin_note || "");
    setMessage("");
    setError("");
  };

  const review = async (newStatus) => {
    if (!selected) return;

    try {
      setSaving(true);
      setError("");
      setMessage("");

      await apiPut(`/admin/reports/${selected.id}`, {
        status: newStatus,
        adminNote,
      });

      setMessage(`Report marked as ${newStatus.toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err.message || "Unable to update the report.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-5 sm:p-8">
      <div className="mx-auto max-w-7xl">

        {/* Header */}
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Link
              to="/admin"
              className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#2563EB] transition hover:text-blue-700"
            >
              <FaArrowLeft />
              Back to Dashboard
            </Link>

            <p className="text-sm font-bold uppercase tracking-wider text-[#2563EB]">
              ADMIN MODERATION
            </p>

            <h1 className="mt-2 text-3xl font-extrabold text-[#0F172A] sm:text-4xl">
              Platform Reports
            </h1>

            <p className="mt-2 text-slate-500">
              Review problems reported by students about internships and
              companies.
            </p>
          </div>

          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-2xl text-red-500">
            <FaFlag />
          </div>
        </div>

        {/* Filters */}
        <form
          onSubmit={handleSearch}
          className="mb-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_200px_auto]"
        >
          <div className="relative">
            <FaSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              maxLength={100}
              placeholder="Search reporter, internship, company or text"
              aria-label="Search reports"
              className="w-full rounded-xl border border-slate-200 py-3 pl-11 pr-4 text-sm outline-none focus:border-[#2563EB] focus:ring-4 focus:ring-blue-50"
            />
          </div>

          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-[#2563EB] focus:ring-4 focus:ring-blue-50"
          >
            <option value="">All statuses</option>
            {STATUS_FILTERS.map((item) => (
              <option key={item} value={item}>
                {label(item)}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="rounded-xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white transition hover:bg-blue-700"
          >
            Search
          </button>
        </form>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-6 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-semibold text-green-700">
            {message}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_420px]">

          {/* List */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4 text-sm font-semibold text-slate-500">
              {loading
                ? "Loading reports..."
                : `${reports.length} report${reports.length === 1 ? "" : "s"}`}
            </div>

            {!loading && reports.length === 0 ? (
              <p className="px-5 py-12 text-center text-slate-500">
                {error
                  ? "Reports could not be loaded."
                  : "No reports match your filters."}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {reports.map((report) => (
                  <li key={report.id}>
                    <button
                      type="button"
                      onClick={() => selectReport(report)}
                      className={`block w-full px-5 py-4 text-left transition hover:bg-slate-50 ${
                        report.id === selectedId ? "bg-blue-50/60" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-[#0F172A]">
                          {reasonLabels[report.reason] || report.reason}
                          <span className="ml-2 text-xs font-semibold text-slate-400">
                            {report.target_type === "COMPANY"
                              ? "Company"
                              : "Internship"}
                          </span>
                        </p>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            statusStyles[report.status] ||
                            "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {label(report.status)}
                        </span>
                      </div>

                      <p className="mt-1 truncate text-sm text-slate-600">
                        {report.target_type === "COMPANY"
                          ? report.company_name
                          : report.internship_title}
                      </p>

                      <p className="mt-1 text-xs text-slate-400">
                        By {report.reporter_name || "a removed account"} ·{" "}
                        {formatDate(report.created_at)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Details */}
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:sticky lg:top-28">
            {!selected ? (
              <p className="text-sm text-slate-500">
                Select a report to see its details and review it.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Reason
                  </p>
                  <p className="font-bold text-[#0F172A]">
                    {reasonLabels[selected.reason] || selected.reason}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Reported
                  </p>
                  <p className="text-sm text-slate-700">
                    {selected.target_type === "COMPANY"
                      ? `Company: ${selected.company_name || "—"}`
                      : `Internship: ${selected.internship_title || "—"}`}
                  </p>
                  {selected.target_type === "COMPANY" &&
                    selected.internship_title && (
                      <p className="text-xs text-slate-400">
                        Seen on: {selected.internship_title}
                      </p>
                    )}
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Reporter
                  </p>
                  <p className="text-sm text-slate-700">
                    {selected.reporter_name || "Removed account"}
                  </p>
                  <p className="text-xs text-slate-400">
                    {selected.reporter_email || ""}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Description
                  </p>
                  <p className="whitespace-pre-line text-sm leading-6 text-slate-700">
                    {selected.description}
                  </p>
                </div>

                {isClosed(selected) && (
                  <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                    Closed {formatDate(selected.resolved_at)}
                    {selected.reviewed_by_name
                      ? ` by ${selected.reviewed_by_name}`
                      : ""}
                    .
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-note"
                    className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-400"
                  >
                    Admin note
                  </label>

                  <textarea
                    id="admin-note"
                    rows={4}
                    maxLength={1000}
                    value={adminNote}
                    onChange={(event) => setAdminNote(event.target.value)}
                    disabled={isClosed(selected) || saving}
                    placeholder="Optional note. The reporter will see it."
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-[#2563EB] focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50"
                  />
                </div>

                {!isClosed(selected) && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => review("REVIEWED")}
                      disabled={saving || selected.status === "REVIEWED"}
                      className="rounded-xl border border-blue-200 px-3 py-2.5 text-sm font-bold text-blue-700 transition hover:bg-blue-50 disabled:opacity-50"
                    >
                      Mark reviewed
                    </button>

                    <button
                      type="button"
                      onClick={() => review("RESOLVED")}
                      disabled={saving}
                      className="rounded-xl bg-green-600 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-green-700 disabled:opacity-50"
                    >
                      Resolve
                    </button>

                    <button
                      type="button"
                      onClick={() => review("DISMISSED")}
                      disabled={saving}
                      className="rounded-xl bg-slate-700 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

export default PlatformReports;
