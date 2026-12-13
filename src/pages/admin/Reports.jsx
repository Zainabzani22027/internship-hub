import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  FaArrowLeft,
  FaArrowUp,
  FaBriefcase,
  FaBuilding,
  FaChartBar,
  FaCheckCircle,
  FaClock,
  FaFileAlt,
  FaUserGraduate,
} from "react-icons/fa";

import { apiGet } from "../../utils/api";

const reasonLabels = {
  FAKE_LISTING: "Fake listing",
  SCAM_OR_PAYMENT_REQUEST: "Scam or payment request",
  INAPPROPRIATE_CONTENT: "Inappropriate content",
  MISLEADING_INFORMATION: "Misleading information",
  OTHER: "Other report",
};

function Reports() {
  const [reportData, setReportData] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reportsError, setReportsError] = useState("");
  const [statsError, setStatsError] = useState("");

  useEffect(() => {
    loadReports();
  }, []);

  /*
  | Statistics come from GET /api/admin/dashboard (the same source as the
  | Admin Dashboard), reports from GET /api/admin/reports. Both load
  | independently so one failing does not hide the other.
  */
  const loadReports = async () => {
    setLoading(true);
    setReportsError("");
    setStatsError("");

    const [reportsResult, statsResult] =
      await Promise.allSettled([
        apiGet("/admin/reports"),
        apiGet("/admin/dashboard"),
      ]);

    if (reportsResult.status === "fulfilled") {
      setReportData(reportsResult.value);
    } else {
      console.error(
        "Reports loading error:",
        reportsResult.reason
      );
      setReportData(null);
      setReportsError(
        reportsResult.reason?.message ||
          "Unable to load reports."
      );
    }

    if (
      statsResult.status === "fulfilled" &&
      statsResult.value?.stats &&
      typeof statsResult.value.stats === "object"
    ) {
      setStats(statsResult.value.stats);
    } else {
      if (statsResult.status === "rejected") {
        console.error(
          "Statistics loading error:",
          statsResult.reason
        );
      }
      setStats(null);
      setStatsError(
        (statsResult.status === "rejected" &&
          statsResult.reason?.message) ||
          "Unable to load platform statistics."
      );
    }

    setLoading(false);
  };

  /*
  |--------------------------------------------------------------------------
  | SAFE DATA HELPERS
  |--------------------------------------------------------------------------
  | A statistic is a number only when the API actually returned it;
  | otherwise it is null and rendered as "—", never as a misleading 0.
  */

  const toStat = (value) => {
    if (
      value === undefined ||
      value === null ||
      value === ""
    ) {
      return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
  };

  const displayStat = (value) =>
    value === null ? "—" : value;

  const reports = Array.isArray(reportData?.reports)
    ? reportData.reports
    : [];

  const totalReports = reportData
    ? toStat(reportData.count ?? reports.length)
    : null;

  const totalStudents = toStat(stats?.totalStudents);
  const totalCompanies = toStat(stats?.totalCompanies);
  const totalInternships = toStat(stats?.totalInternships);
  const totalApplications = toStat(stats?.totalApplications);
  const liveInternships = toStat(stats?.liveInternships);
  const certificates = toStat(stats?.totalCertificates);

  // Not provided by GET /api/admin/dashboard, so shown as unavailable.
  const verifiedCompanies = toStat(stats?.verifiedCompanies);
  const pendingReviews = toStat(stats?.pendingReviews);

  /*
  |--------------------------------------------------------------------------
  | APPLICATION STATISTICS
  |--------------------------------------------------------------------------
  | The dashboard API does not return a per-status breakdown yet. Values
  | stay null ("—") until it does; bar widths are real shares of the
  | total applications instead of fixed placeholder percentages.
  */

  const applicationStats = [
    { label: "Applied", key: "applied", style: "bg-blue-500" },
    { label: "Under Review", key: "underReview", style: "bg-amber-500" },
    { label: "Shortlisted", key: "shortlisted", style: "bg-purple-500" },
    { label: "Selected", key: "selected", style: "bg-green-500" },
    { label: "Rejected", key: "rejected", style: "bg-red-500" },
  ].map((item) => {
    const value = toStat(stats?.[item.key]);

    return {
      ...item,
      value,
      percentage:
        value !== null && totalApplications > 0
          ? Math.min(
              Math.round((value / totalApplications) * 100),
              100
            )
          : 0,
    };
  });

  const hasApplicationBreakdown = applicationStats.some(
    (item) => item.value !== null
  );

  /*
  |--------------------------------------------------------------------------
  | CATEGORY STATISTICS
  |--------------------------------------------------------------------------
  */

  const categoryStats = Array.isArray(
    stats?.categoryStats
  )
    ? stats.categoryStats
    : [];

  /*
  |--------------------------------------------------------------------------
  | RECENT ACTIVITY
  |--------------------------------------------------------------------------
  */

  const recentActivity = reports
    .slice(0, 4)
    .map((item, index) => {
      const title =
        item.title ||
        reasonLabels[item.reason] ||
        item.report_type ||
        item.type ||
        "Platform Report";

      const description =
        item.description ||
        item.message ||
        "A platform report was created.";

      const time =
        item.created_at ||
        item.createdAt ||
        "Recently";

      const icons = [
        <FaBuilding key="building" />,
        <FaBriefcase key="briefcase" />,
        <FaUserGraduate key="student" />,
        <FaCheckCircle key="check" />,
      ];

      const styles = [
        "bg-purple-50 text-[#6D5DFB]",
        "bg-blue-50 text-[#2563EB]",
        "bg-green-50 text-green-600",
        "bg-amber-50 text-amber-600",
      ];

      return {
        title,
        description,
        time,
        icon: icons[index],
        style: styles[index],
      };
    });

  /*
  |--------------------------------------------------------------------------
  | LOADING STATE
  |--------------------------------------------------------------------------
  */

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-5 sm:p-8">
        <div className="mx-auto max-w-7xl">

          <div className="mb-8">
            <Link
              to="/admin"
              className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#2563EB]"
            >
              <FaArrowLeft />
              Back to Dashboard
            </Link>

            <p className="text-sm font-bold uppercase tracking-wider text-[#2563EB]">
              ADMIN ANALYTICS
            </p>

            <h1 className="mt-2 text-3xl font-extrabold text-[#0F172A] sm:text-4xl">
              Reports & Analytics
            </h1>

            <p className="mt-2 text-slate-500">
              Loading platform reports...
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#2563EB]" />

            <p className="mt-4 font-semibold text-slate-500">
              Loading reports...
            </p>
          </div>

        </div>
      </div>
    );
  }

  /*
  |--------------------------------------------------------------------------
  | MAIN UI
  |--------------------------------------------------------------------------
  */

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
              ADMIN ANALYTICS
            </p>

            <h1 className="mt-2 text-3xl font-extrabold text-[#0F172A] sm:text-4xl">
              Reports & Analytics
            </h1>

            <p className="mt-2 text-slate-500">
              Monitor platform activity and understand InternShip Hub
              performance.
            </p>
          </div>

          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-[#2563EB]">
            <FaChartBar />
          </div>

        </div>

        {/* Errors */}
        {statsError && (
          <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Platform statistics could not be loaded: {statsError}
            </span>
            <button
              type="button"
              onClick={loadReports}
              className="shrink-0 rounded-lg bg-white px-4 py-2 text-xs font-bold text-red-600 shadow-sm transition hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        {reportsError && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
            Platform reports could not be loaded: {reportsError}
          </div>
        )}

        {/* Overview Statistics */}
        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

          {/* Students */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
            <div className="flex items-center justify-between">

              <div>
                <p className="text-sm font-medium text-slate-500">
                  Total Students
                </p>

                <p className="mt-2 text-3xl font-extrabold text-[#0F172A]">
                  {displayStat(totalStudents)}
                </p>

                <div className="mt-2 flex items-center gap-1 text-xs font-bold text-green-600">
                  <FaArrowUp />
                  Platform Users
                </div>
              </div>

              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-xl text-[#2563EB]">
                <FaUserGraduate />
              </div>

            </div>
          </div>

          {/* Companies */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
            <div className="flex items-center justify-between">

              <div>
                <p className="text-sm font-medium text-slate-500">
                  Total Companies
                </p>

                <p className="mt-2 text-3xl font-extrabold text-[#0F172A]">
                  {displayStat(totalCompanies)}
                </p>

                <div className="mt-2 flex items-center gap-1 text-xs font-bold text-green-600">
                  <FaArrowUp />
                  Platform Companies
                </div>
              </div>

              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-50 text-xl text-[#6D5DFB]">
                <FaBuilding />
              </div>

            </div>
          </div>

          {/* Internships */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
            <div className="flex items-center justify-between">

              <div>
                <p className="text-sm font-medium text-slate-500">
                  Total Internships
                </p>

                <p className="mt-2 text-3xl font-extrabold text-[#0F172A]">
                  {displayStat(totalInternships)}
                </p>

                <div className="mt-2 flex items-center gap-1 text-xs font-bold text-green-600">
                  <FaArrowUp />
                  Platform Internships
                </div>
              </div>

              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-50 text-xl text-green-600">
                <FaBriefcase />
              </div>

            </div>
          </div>

          {/* Applications */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
            <div className="flex items-center justify-between">

              <div>
                <p className="text-sm font-medium text-slate-500">
                  Total Applications
                </p>

                <p className="mt-2 text-3xl font-extrabold text-[#0F172A]">
                  {displayStat(totalApplications)}
                </p>

                <div className="mt-2 flex items-center gap-1 text-xs font-bold text-green-600">
                  <FaArrowUp />
                  Platform Applications
                </div>
              </div>

              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-xl text-amber-600">
                <FaFileAlt />
              </div>

            </div>
          </div>

        </div>

        {/* Application & Category Reports */}
        <div className="grid gap-6 lg:grid-cols-2">

          {/* Application Status */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

            <div className="mb-6">
              <h2 className="text-xl font-extrabold text-[#0F172A]">
                Application Status
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Current application distribution.
              </p>

              {!hasApplicationBreakdown && (
                <p className="mt-2 text-xs font-semibold text-slate-400">
                  Status breakdown is not available from the statistics API yet.
                </p>
              )}
            </div>

            <div className="space-y-5">

              {applicationStats.map((item) => (
                <div key={item.label}>

                  <div className="mb-2 flex items-center justify-between">

                    <span className="text-sm font-semibold text-slate-600">
                      {item.label}
                    </span>

                    <span className="text-sm font-bold text-[#0F172A]">
                      {displayStat(item.value)}
                    </span>

                  </div>

                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">

                    <div
                      className={`h-full rounded-full ${item.style}`}
                      style={{
                        width: `${item.percentage}%`,
                      }}
                    />

                  </div>

                </div>
              ))}

            </div>

          </section>

          {/* Internship Categories */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

            <div className="mb-6">

              <h2 className="text-xl font-extrabold text-[#0F172A]">
                Internship Categories
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Popular internship fields on the platform.
              </p>

            </div>

            {categoryStats.length > 0 ? (
              <div className="space-y-5">

                {categoryStats.map((item, index) => {

                  const value = Number(
                    item.value ??
                      item.count ??
                      0
                  );

                  const percentage =
                    Number(
                      item.percentage ??
                        Math.min(
                          value * 5,
                          100
                        )
                    ) || 0;

                  return (
                    <div
                      key={
                        item.name ||
                        item.category ||
                        index
                      }
                    >

                      <div className="mb-2 flex items-center justify-between">

                        <span className="text-sm font-semibold text-slate-600">
                          {item.name ||
                            item.category ||
                            "Category"}
                        </span>

                        <span className="text-sm font-bold text-[#0F172A]">
                          {value}
                        </span>

                      </div>

                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">

                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#6D5DFB]"
                          style={{
                            width: `${Math.min(
                              percentage,
                              100
                            )}%`,
                          }}
                        />

                      </div>

                    </div>
                  );
                })}

              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 p-6 text-center">
                <FaChartBar className="mx-auto text-2xl text-slate-300" />

                <p className="mt-3 text-sm font-semibold text-slate-500">
                  Category analytics are not available yet.
                </p>

              </div>
            )}

          </section>

        </div>

        {/* Platform Health */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

          <div className="mb-6">

            <h2 className="text-xl font-extrabold text-[#0F172A]">
              Platform Overview
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Important platform performance indicators.
            </p>

          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

            {/* Verified Companies */}
            <div className="rounded-xl bg-green-50 p-5">

              <div className="flex items-center gap-3">

                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-green-600 shadow-sm">
                  <FaCheckCircle />
                </div>

                <div>
                  <p className="text-xs font-semibold text-green-700">
                    Verified Companies
                  </p>

                  <p className="mt-1 text-2xl font-extrabold text-green-700">
                    {displayStat(verifiedCompanies)}
                  </p>

                  {verifiedCompanies === null && (
                    <p className="mt-1 text-xs text-green-700/70">
                      Not available
                    </p>
                  )}
                </div>

              </div>

            </div>

            {/* Pending Reviews */}
            <div className="rounded-xl bg-amber-50 p-5">

              <div className="flex items-center gap-3">

                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-amber-600 shadow-sm">
                  <FaClock />
                </div>

                <div>
                  <p className="text-xs font-semibold text-amber-700">
                    Pending Reviews
                  </p>

                  <p className="mt-1 text-2xl font-extrabold text-amber-700">
                    {displayStat(pendingReviews)}
                  </p>

                  {pendingReviews === null && (
                    <p className="mt-1 text-xs text-amber-700/70">
                      Not available
                    </p>
                  )}
                </div>

              </div>

            </div>

            {/* Live Internships */}
            <div className="rounded-xl bg-blue-50 p-5">

              <div className="flex items-center gap-3">

                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-[#2563EB] shadow-sm">
                  <FaBriefcase />
                </div>

                <div>
                  <p className="text-xs font-semibold text-blue-700">
                    Live Internships
                  </p>

                  <p className="mt-1 text-2xl font-extrabold text-blue-700">
                    {displayStat(liveInternships)}
                  </p>
                </div>

              </div>

            </div>

            {/* Certificates */}
            <div className="rounded-xl bg-purple-50 p-5">

              <div className="flex items-center gap-3">

                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-[#6D5DFB] shadow-sm">
                  <FaCheckCircle />
                </div>

                <div>
                  <p className="text-xs font-semibold text-purple-700">
                    Certificates
                  </p>

                  <p className="mt-1 text-2xl font-extrabold text-purple-700">
                    {displayStat(certificates)}
                  </p>
                </div>

              </div>

            </div>

          </div>

        </section>

        {/* Recent Activity */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

          <div className="mb-6">

            <h2 className="text-xl font-extrabold text-[#0F172A]">
              Recent Platform Activity
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Latest activities across InternShip Hub.
            </p>

          </div>

          {recentActivity.length > 0 ? (
            <div className="divide-y divide-slate-100">

              {recentActivity.map((activity, index) => (
                <div
                  key={`${activity.title}-${index}`}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >

                  <div className="flex items-center gap-4">

                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${activity.style}`}
                    >
                      {activity.icon}
                    </div>

                    <div>

                      <p className="font-bold text-[#0F172A]">
                        {activity.title}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        {activity.description}
                      </p>

                    </div>

                  </div>

                  <p className="text-xs font-semibold text-slate-400">
                    {activity.time}
                  </p>

                </div>
              ))}

            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 p-8 text-center">

              <FaFileAlt className="mx-auto text-3xl text-slate-300" />

              <p className="mt-3 font-semibold text-slate-500">
                No platform reports available yet.
              </p>

              <p className="mt-1 text-sm text-slate-400">
                Reports will appear here when platform activity is recorded.
              </p>

            </div>
          )}

        </section>

        {/* Report Count */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

            <div>

              <p className="text-sm font-semibold text-slate-500">
                Total Platform Reports
              </p>

              <p className="mt-1 text-3xl font-extrabold text-[#0F172A]">
                {displayStat(totalReports)}
              </p>

            </div>

            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-xl text-[#2563EB]">
              <FaFileAlt />
            </div>

          </div>

        </section>

        {/* Final Information */}
        <section className="mt-8 rounded-[2rem] bg-gradient-to-r from-[#2563EB] to-[#6D5DFB] p-6 text-white sm:p-8">

          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">

            <div>

              <p className="text-sm font-bold uppercase tracking-widest text-blue-100">
                PLATFORM INSIGHTS
              </p>

              <h2 className="mt-3 text-2xl font-extrabold sm:text-3xl">
                Monitor growth and maintain platform quality.
              </h2>

              <p className="mt-3 max-w-2xl leading-7 text-blue-100">
                Use reports to monitor students, companies, internships,
                applications and certificates across InternShip Hub.
              </p>

            </div>

            <Link
              to="/admin"
              className="inline-flex shrink-0 items-center justify-center rounded-xl bg-white px-6 py-3 text-sm font-bold text-[#2563EB] transition hover:bg-blue-50"
            >
              Back to Dashboard
            </Link>

          </div>

        </section>

      </div>
    </div>
  );
}

export default Reports;