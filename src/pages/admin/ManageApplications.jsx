import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaArrowLeft, FaFileAlt, FaSearch } from "react-icons/fa";

import { apiGet } from "../../utils/api";

const STATUS_OPTIONS = [
  "APPLIED",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "SELECTED",
  "REJECTED",
  "WITHDRAWN",
];

const PAGE_SIZE = 20;

const statusStyles = {
  APPLIED: "bg-blue-50 text-blue-700",
  UNDER_REVIEW: "bg-amber-50 text-amber-700",
  SHORTLISTED: "bg-purple-50 text-purple-700",
  INTERVIEW: "bg-indigo-50 text-indigo-700",
  SELECTED: "bg-green-50 text-green-700",
  REJECTED: "bg-red-50 text-red-700",
  WITHDRAWN: "bg-slate-100 text-slate-600",
};

const certificateStyles = {
  ISSUED: "bg-green-50 text-green-700",
  REVOKED: "bg-red-50 text-red-700",
  NOT_ISSUED: "bg-slate-100 text-slate-500",
};

const certificateLabels = {
  ISSUED: "Issued",
  REVOKED: "Revoked",
  NOT_ISSUED: "Not issued",
};

const label = (value) =>
  String(value || "")
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const formatDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
};

/*
| View-only list of every application. Status changes stay with the
| company, and CV files are intentionally not available here.
*/
function ManageApplications() {
  const [applications, setApplications] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });

      if (search) params.set("search", search);
      if (status) params.set("status", status);

      const data = await apiGet(`/admin/applications?${params.toString()}`);

      setApplications(
        Array.isArray(data.applications) ? data.applications : []
      );
      setTotal(Number(data.count || 0));
      setTotalPages(Number(data.totalPages || 1));
    } catch (err) {
      setApplications([]);
      setError(err.message || "Unable to load applications.");
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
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
              ADMIN MANAGEMENT
            </p>

            <h1 className="mt-2 text-3xl font-extrabold text-[#0F172A] sm:text-4xl">
              Applications
            </h1>

            <p className="mt-2 text-slate-500">
              View-only overview of every student application on the platform.
            </p>
          </div>

          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-[#2563EB]">
            <FaFileAlt />
          </div>
        </div>

        {/* Filters */}
        <form
          onSubmit={handleSearch}
          className="mb-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-[1fr_220px_auto]"
        >
          <div className="relative">
            <FaSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              maxLength={100}
              placeholder="Search student, email, university, internship or company"
              aria-label="Search applications"
              className="w-full rounded-xl border border-slate-200 py-3 pl-11 pr-4 text-sm outline-none focus:border-[#2563EB] focus:ring-4 focus:ring-blue-50"
            />
          </div>

          <select
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value);
            }}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-[#2563EB] focus:ring-4 focus:ring-blue-50"
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((item) => (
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

        {/* Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4 text-sm font-semibold text-slate-500">
            {loading ? "Loading applications..." : `${total} application${total === 1 ? "" : "s"}`}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Internship</th>
                  <th className="px-5 py-3">Company</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Applied</th>
                  <th className="px-5 py-3">Completed</th>
                  <th className="px-5 py-3">Certificate</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {!loading && applications.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-12 text-center text-slate-500"
                    >
                      {error
                        ? "Applications could not be loaded."
                        : "No applications match your filters."}
                    </td>
                  </tr>
                )}

                {applications.map((application) => (
                  <tr key={application.id} className="align-top">
                    <td className="px-5 py-4">
                      <p className="font-bold text-[#0F172A]">
                        {application.student_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {application.student_email}
                      </p>
                      <p className="text-xs text-slate-400">
                        {application.university || "University not set"}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-800">
                        {application.internship_title}
                      </p>
                      <p className="text-xs text-slate-400">
                        {label(application.internship_status)}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-800">
                        {application.company_name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {label(application.company_verification_status)}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          statusStyles[application.status] ||
                          "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {label(application.status)}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {formatDate(application.applied_at)}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {formatDate(application.internship_completed_at)}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          certificateStyles[application.certificate_status] ||
                          certificateStyles.NOT_ISSUED
                        }`}
                      >
                        {certificateLabels[application.certificate_status] ||
                          "Not issued"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>

            <span className="text-sm font-semibold text-slate-500">
              Page {page} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={page >= totalPages || loading}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ManageApplications;
