import { useState } from "react";
import { Link } from "react-router-dom";

import AuthPageShell from "../components/AuthPageShell";
import { apiPost } from "../utils/api";
import { usePageMeta } from "../utils/usePageMeta";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  usePageMeta({
    title: "Forgot Password | InternShipHub",
    noIndex: true,
  });

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");
    setMessage("");

    const trimmedEmail = email.trim();

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);

      const data = await apiPost(
        "/auth/forgot-password",
        { email: trimmedEmail }
      );

      setMessage(data.message);
    } catch (requestError) {
      setError(
        requestError.message ||
          "Unable to send the reset link. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell
      title="Forgot Password"
      subtitle="Enter your registered email and we will send you a reset link"
    >

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
        >
          {error}
        </div>
      )}

      {message ? (
        <div>

          <div
            role="status"
            className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm leading-5 text-green-700"
          >
            {message}
          </div>

          <p className="mt-4 text-sm text-slate-500">
            The link expires in 15 minutes and can be used only once.
          </p>

          <button
            type="button"
            onClick={() => setMessage("")}
            className="mt-5 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Send another link
          </button>

        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="space-y-5"
        >

          <div>

            <label
              htmlFor="forgot-email"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Email Address
            </label>

            <input
              id="forgot-email"
              type="email"
              name="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              maxLength={254}
              disabled={loading}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-50 disabled:cursor-not-allowed disabled:bg-slate-100"
            />

          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-3.5 font-bold text-white shadow-md transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? "Sending..."
              : "Send Reset Link"}
          </button>

        </form>
      )}

      <div className="mt-7 text-center text-sm text-slate-600">

        Remember your password?{" "}

        <Link
          to="/login"
          className="font-bold text-blue-600 transition hover:text-purple-600"
        >
          Login
        </Link>

      </div>

    </AuthPageShell>
  );
}

export default ForgotPassword;
