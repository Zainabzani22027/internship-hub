import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaCertificate, FaCheckCircle, FaTimesCircle } from "react-icons/fa";

import { apiGet } from "../utils/api";
import { usePageMeta } from "../utils/usePageMeta";

/*
|--------------------------------------------------------------------------
| PUBLIC CERTIFICATE VERIFICATION
|--------------------------------------------------------------------------
| Anyone (for example an employer) can confirm a certificate ID using
| the existing public endpoint GET /api/certificates/verify/:id.
|--------------------------------------------------------------------------
*/

const formatDate = (value) => {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not available"
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
};

function VerifyCertificate() {
  const { certificateId = "" } = useParams();
  const navigate = useNavigate();

  const [inputId, setInputId] = useState(certificateId);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!certificateId) return;

    let cancelled = false;

    const verify = async () => {
      setLoading(true);
      setError("");
      setResult(null);

      try {
        const data = await apiGet(
          `/certificates/verify/${encodeURIComponent(certificateId)}`
        );
        if (!cancelled) setResult(data);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to verify certificate.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    verify();

    return () => {
      cancelled = true;
    };
  }, [certificateId]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = inputId.trim().toUpperCase();
    if (!trimmed) {
      setError("Please enter a certificate ID.");
      return;
    }
    navigate(`/verify/${encodeURIComponent(trimmed)}`);
  };

  usePageMeta({
    title: "Verify Certificate | InternShipHub",
    description:
      "Verify an InternShipHub internship completion certificate using its unique certificate ID.",
    path: "/verify",
  });

  const certificate = result?.certificate;

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-5 py-12">
      <div className="mx-auto max-w-2xl">
        <Link to="/" className="text-2xl font-extrabold text-[#0F172A]">
          InternShip<span className="text-[#2563EB]">Hub</span>
        </Link>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-xl text-[#2563EB]">
              <FaCertificate />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-[#0F172A]">
                Verify a Certificate
              </h1>
              <p className="text-sm text-slate-500">
                Enter the certificate ID printed on the certificate.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <label htmlFor="certificateId" className="sr-only">
              Certificate ID
            </label>
            <input
              id="certificateId"
              type="text"
              value={inputId}
              onChange={(event) => setInputId(event.target.value)}
              placeholder="ISH-2026-XXXXXXXXXX"
              className="flex-1 rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-[#2563EB] px-5 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? "Verifying..." : "Verify"}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600"
            >
              <FaTimesCircle />
              {error}
            </div>
          )}

          {certificate && (
            <div
              className={`mt-6 rounded-xl border p-5 ${
                result.verified
                  ? "border-green-200 bg-green-50"
                  : "border-amber-200 bg-amber-50"
              }`}
            >
              <p
                className={`flex items-center gap-2 font-bold ${
                  result.verified ? "text-green-700" : "text-amber-700"
                }`}
              >
                {result.verified ? <FaCheckCircle /> : <FaTimesCircle />}
                {result.message}
              </p>

              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-semibold text-slate-500">Certificate ID</dt>
                  <dd className="font-bold text-[#0F172A]">{certificate.certificate_id}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Student</dt>
                  <dd className="font-bold text-[#0F172A]">{certificate.student_name || "Not available"}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Internship</dt>
                  <dd className="font-bold text-[#0F172A]">{certificate.internship_title}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Company</dt>
                  <dd className="font-bold text-[#0F172A]">{certificate.company_name}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Duration</dt>
                  <dd className="font-bold text-[#0F172A]">{certificate.duration || "Not specified"}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Issue date</dt>
                  <dd className="font-bold text-[#0F172A]">{formatDate(certificate.issue_date)}</dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default VerifyCertificate;
