import { useEffect, useState } from "react";

import { apiPost } from "../utils/api";

const REASONS = [
  { value: "FAKE_LISTING", label: "Fake listing" },
  { value: "SCAM_OR_PAYMENT_REQUEST", label: "Scam or payment request" },
  { value: "INAPPROPRIATE_CONTENT", label: "Inappropriate content" },
  { value: "MISLEADING_INFORMATION", label: "Misleading information" },
  { value: "OTHER", label: "Other" },
];

const DESCRIPTION_MIN = 10;
const DESCRIPTION_MAX = 1000;

function ReportModal({ internshipId, internshipTitle, companyName, onClose }) {
  const [targetType, setTargetType] = useState("INTERNSHIP");
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) onClose();
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!reason) {
      setError("Please choose a reason.");
      return;
    }

    const text = description.trim();

    if (text.length < DESCRIPTION_MIN || text.length > DESCRIPTION_MAX) {
      setError(
        `Please describe the problem in ${DESCRIPTION_MIN}-${DESCRIPTION_MAX} characters.`
      );
      return;
    }

    try {
      setSubmitting(true);

      const data = await apiPost("/reports", {
        targetType,
        internshipId: Number(internshipId),
        reason,
        description: text,
      });

      setSuccess(data.message || "Your report has been sent.");
    } catch (err) {
      setError(err.message || "Unable to submit the report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <h2 id="report-title" className="text-xl font-bold text-slate-900">
          Report a problem
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Tell the InternShip Hub team what is wrong. Reports are reviewed by
          an administrator.
        </p>

        {success ? (
          <div className="mt-5">
            <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">
              {success}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white transition hover:bg-blue-700"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-slate-700">
                What do you want to report?
              </legend>

              <div className="grid gap-2 sm:grid-cols-2">
                <label
                  className={`cursor-pointer rounded-xl border p-3 text-sm ${
                    targetType === "INTERNSHIP"
                      ? "border-blue-500 bg-blue-50"
                      : "border-slate-200"
                  }`}
                >
                  <input
                    type="radio"
                    name="targetType"
                    value="INTERNSHIP"
                    checked={targetType === "INTERNSHIP"}
                    onChange={() => setTargetType("INTERNSHIP")}
                    className="mr-2"
                  />
                  This internship
                  <span className="mt-1 block truncate text-xs text-slate-500">
                    {internshipTitle}
                  </span>
                </label>

                <label
                  className={`cursor-pointer rounded-xl border p-3 text-sm ${
                    targetType === "COMPANY"
                      ? "border-blue-500 bg-blue-50"
                      : "border-slate-200"
                  }`}
                >
                  <input
                    type="radio"
                    name="targetType"
                    value="COMPANY"
                    checked={targetType === "COMPANY"}
                    onChange={() => setTargetType("COMPANY")}
                    className="mr-2"
                  />
                  The company
                  <span className="mt-1 block truncate text-xs text-slate-500">
                    {companyName}
                  </span>
                </label>
              </div>
            </fieldset>

            <div>
              <label
                htmlFor="report-reason"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Reason
              </label>

              <select
                id="report-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-50"
              >
                <option value="">Select a reason</option>
                {REASONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="report-description"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Description
              </label>

              <textarea
                id="report-description"
                rows={5}
                maxLength={DESCRIPTION_MAX}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What happened? Include as many details as you can."
                className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-50"
              />

              <p className="mt-1 text-right text-xs text-slate-400">
                {description.trim().length}/{DESCRIPTION_MAX}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-red-600 px-5 py-3 font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "Sending..." : "Submit report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default ReportModal;
