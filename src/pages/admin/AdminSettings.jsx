import { useState } from "react";
import { Link } from "react-router-dom";
import {
  FaArrowLeft,
  FaCheckCircle,
  FaCog,
  FaEye,
  FaEyeSlash,
  FaLock,
} from "react-icons/fa";

import { apiPut } from "../../utils/api";

const passwordRules = [
  {
    label: "At least 8 characters",
    test: (value) => value.length >= 8,
  },
  {
    label: "An uppercase letter",
    test: (value) => /[A-Z]/.test(value),
  },
  {
    label: "A lowercase letter",
    test: (value) => /[a-z]/.test(value),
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
    label: "No spaces",
    test: (value) => value.length > 0 && !/\s/.test(value),
  },
];

const emptyForm = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-bold text-[#0F172A]"
      >
        {label}
      </label>

      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 pr-12 text-sm text-[#0F172A] outline-none transition focus:border-[#2563EB] focus:ring-4 focus:ring-blue-100"
        />

        <button
          type="button"
          onClick={onToggle}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-[#2563EB]"
        >
          {visible ? <FaEyeSlash /> : <FaEye />}
        </button>
      </div>
    </div>
  );
}

function AdminSettings() {
  const [formData, setFormData] = useState(emptyForm);
  const [visibleFields, setVisibleFields] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError("");
    setSuccess("");
  };

  const toggleVisibility = (field) => {
    setVisibleFields((previous) => ({
      ...previous,
      [field]: !previous[field],
    }));
  };

  const validateForm = () => {
    if (!formData.currentPassword) {
      return "Please enter your current password.";
    }

    const failedRule = passwordRules.find(
      (rule) => !rule.test(formData.newPassword)
    );

    if (failedRule) {
      return `New password requirement not met: ${failedRule.label.toLowerCase()}.`;
    }

    if (formData.newPassword !== formData.confirmPassword) {
      return "New password and confirm password do not match.";
    }

    if (formData.newPassword === formData.currentPassword) {
      return "New password must be different from the current password.";
    }

    return "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      setSuccess("");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const data = await apiPut("/auth/change-password", formData);

      if (!data.success || !data.token) {
        throw new Error(data.message || "Unable to change password.");
      }

      // Old tokens are now invalid; keep this session with the new one.
      localStorage.setItem("token", data.token);

      setFormData(emptyForm);
      setVisibleFields({
        currentPassword: false,
        newPassword: false,
        confirmPassword: false,
      });
      setSuccess(data.message || "Password changed successfully.");
    } catch (err) {
      setError(err.message || "Unable to change password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-5 sm:p-8">
      <div className="mx-auto max-w-3xl">

        {/* Header */}
        <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">

          <div>
            <Link
              to="/admin"
              className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#2563EB] transition hover:text-blue-700"
            >
              <FaArrowLeft />
              Back to Dashboard
            </Link>

            <p className="text-sm font-bold uppercase tracking-wider text-[#2563EB]">
              ADMIN ACCOUNT
            </p>

            <h1 className="mt-2 text-3xl font-extrabold text-[#0F172A] sm:text-4xl">
              Settings
            </h1>

            <p className="mt-2 text-slate-500">
              Manage the security of your administrator account.
            </p>
          </div>

          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-[#2563EB]">
            <FaCog />
          </div>

        </div>

        {/* Change Password */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >

          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-[#2563EB]">
              <FaLock />
            </div>

            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A]">
                Change Password
              </h2>

              <p className="text-sm text-slate-500">
                Other devices will be signed out after the change.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mb-6 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-semibold text-green-700"
            >
              <FaCheckCircle />
              {success}
            </div>
          )}

          <div className="space-y-5">
            <PasswordField
              id="currentPassword"
              label="Current password"
              value={formData.currentPassword}
              onChange={handleChange}
              visible={visibleFields.currentPassword}
              onToggle={() => toggleVisibility("currentPassword")}
              autoComplete="current-password"
            />

            <PasswordField
              id="newPassword"
              label="New password"
              value={formData.newPassword}
              onChange={handleChange}
              visible={visibleFields.newPassword}
              onToggle={() => toggleVisibility("newPassword")}
              autoComplete="new-password"
            />

            <ul className="grid gap-2 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
              {passwordRules.map((rule) => {
                const met = rule.test(formData.newPassword);

                return (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-2 font-semibold ${
                      met ? "text-green-600" : "text-slate-500"
                    }`}
                  >
                    <FaCheckCircle className={met ? "" : "opacity-30"} />
                    {rule.label}
                  </li>
                );
              })}
            </ul>

            <PasswordField
              id="confirmPassword"
              label="Confirm new password"
              value={formData.confirmPassword}
              onChange={handleChange}
              visible={visibleFields.confirmPassword}
              onToggle={() => toggleVisibility("confirmPassword")}
              autoComplete="new-password"
            />

            {formData.confirmPassword &&
              formData.newPassword !== formData.confirmPassword && (
                <p className="text-xs font-semibold text-red-600">
                  Passwords do not match.
                </p>
              )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <FaLock />
            {saving ? "Updating password..." : "Update Password"}
          </button>

        </form>

      </div>
    </div>
  );
}

export default AdminSettings;
