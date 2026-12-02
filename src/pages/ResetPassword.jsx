import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import AuthPageShell from "../components/AuthPageShell";
import { apiPost } from "../utils/api";
import { usePageMeta } from "../utils/usePageMeta";

/*
|--------------------------------------------------------------------------
| RESET PASSWORD
|--------------------------------------------------------------------------
| The emailed link looks like /reset-password#token=...
| The token is read once and removed from the address bar so it does not
| stay in browser history. Rules mirror backend/src/utils/passwordPolicy.js.
|--------------------------------------------------------------------------
*/

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const readTokenFromUrl = () => {
  const params = new URLSearchParams(
    window.location.hash.replace(/^#/, "")
  );

  return params.get("token") || "";
};

const PASSWORD_RULES = [
  {
    label: "At least 8 characters",
    test: (value) => value.length >= 8,
  },
  {
    label: "An uppercase and a lowercase letter",
    test: (value) => /[A-Z]/.test(value) && /[a-z]/.test(value),
  },
  {
    label: "A number",
    test: (value) => /[0-9]/.test(value),
  },
  {
    label: "A special character",
    test: (value) => /[^A-Za-z0-9\s]/.test(value),
  },
  {
    label: "No spaces, at most 72 bytes",
    test: (value) =>
      value.length > 0 &&
      !/\s/.test(value) &&
      new TextEncoder().encode(value).length <= 72,
  },
];

function ResetPassword() {
  const [token] = useState(readTokenFromUrl);

  const [formData, setFormData] = useState({
    newPassword: "",
    confirmPassword: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  usePageMeta({
    title: "Reset Password | InternShipHub",
    noIndex: true,
  });

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname
      );
    }
  }, []);

  const tokenLooksValid = TOKEN_PATTERN.test(token);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");

    const failedRule = PASSWORD_RULES.find(
      (rule) => !rule.test(formData.newPassword)
    );

    if (failedRule) {
      setError(`Password requirement not met: ${failedRule.label}.`);
      return;
    }

    if (formData.newPassword !== formData.confirmPassword) {
      setError("New password and confirm password do not match.");
      return;
    }

    try {
      setLoading(true);

      const data = await apiPost(
        "/auth/reset-password",
        {
          token,
          newPassword: formData.newPassword,
          confirmPassword: formData.confirmPassword,
        }
      );

      // Any saved session on this device is no longer valid.
      localStorage.removeItem("token");
      localStorage.removeItem("user");

      setFormData({
        newPassword: "",
        confirmPassword: "",
      });

      setSuccess(data.message);
    } catch (requestError) {
      setError(
        requestError.message ||
          "Unable to reset password. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <AuthPageShell
        title="Password Updated"
        subtitle="Your account is secured with the new password"
      >

        <div
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm leading-5 text-green-700"
        >
          {success}
        </div>

        <Link
          to="/login"
          className="mt-6 block w-full rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-3.5 text-center font-bold text-white shadow-md transition hover:opacity-95"
        >
          Go to Login
        </Link>

      </AuthPageShell>
    );
  }

  if (!tokenLooksValid) {
    return (
      <AuthPageShell
        title="Reset Password"
        subtitle="This reset link cannot be used"
      >

        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
        >
          This password reset link is invalid or incomplete. Please request a new one.
        </div>

        <Link
          to="/forgot-password"
          className="mt-6 block w-full rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-3.5 text-center font-bold text-white shadow-md transition hover:opacity-95"
        >
          Request a New Link
        </Link>

      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title="Reset Password"
      subtitle="Choose a new password for your InternShipHub account"
    >

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
        >
          {error}
          {error.includes("expired") && (
            <>
              {" "}
              <Link
                to="/forgot-password"
                className="font-bold underline"
              >
                Request a new link
              </Link>
            </>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-5"
      >

        <div>

          <label
            htmlFor="reset-new-password"
            className="mb-2 block text-sm font-semibold text-slate-700"
          >
            New Password
          </label>

          <input
            id="reset-new-password"
            type="password"
            name="newPassword"
            value={formData.newPassword}
            onChange={handleChange}
            placeholder="Enter a new password"
            autoComplete="new-password"
            disabled={loading}
            className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-50 disabled:cursor-not-allowed disabled:bg-slate-100"
          />

          <ul className="mt-3 space-y-1 text-xs">
            {PASSWORD_RULES.map((rule) => {
              const passed = rule.test(formData.newPassword);

              return (
                <li
                  key={rule.label}
                  className={passed ? "text-green-600" : "text-slate-500"}
                >
                  {passed ? "✓" : "•"} {rule.label}
                </li>
              );
            })}
          </ul>

        </div>

        <div>

          <label
            htmlFor="reset-confirm-password"
            className="mb-2 block text-sm font-semibold text-slate-700"
          >
            Confirm Password
          </label>

          <input
            id="reset-confirm-password"
            type="password"
            name="confirmPassword"
            value={formData.confirmPassword}
            onChange={handleChange}
            placeholder="Re-enter the new password"
            autoComplete="new-password"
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
            ? "Resetting..."
            : "Reset Password"}
        </button>

      </form>

    </AuthPageShell>
  );
}

export default ResetPassword;
