import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { API_BASE_URL } from "../utils/api";

/*
|--------------------------------------------------------------------------
| REQUIRE AUTH
|--------------------------------------------------------------------------
| Route guard for protected panels. The token is checked against the
| backend (/auth/me) so expired, inactive or password-changed sessions
| are sent back to the login page. The backend still enforces every
| permission; this guard only controls what the browser shows.
|--------------------------------------------------------------------------
*/

const roleHomePaths = {
  ADMIN: "/admin",
  COMPANY: "/company",
  STUDENT: "/student",
};

const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
};

function RequireAuth({ roles, children }) {
  const location = useLocation();
  const [status, setStatus] = useState("checking");
  const [userRole, setUserRole] = useState("");

  useEffect(() => {
    let cancelled = false;

    const verifySession = async () => {
      const token = localStorage.getItem("token");

      if (!token) {
        if (!cancelled) setStatus("unauthenticated");
        return;
      }

      try {
        const response = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401 || response.status === 403) {
          clearSession();
          if (!cancelled) setStatus("unauthenticated");
          return;
        }

        const data = await response.json();

        if (!response.ok || !data.success || !data.user) {
          throw new Error("Unable to verify session.");
        }

        if (!cancelled) {
          setUserRole(data.user.role);
          setStatus("authenticated");
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    };

    verifySession();

    return () => {
      cancelled = true;
    };
    // Verified once when the protected panel mounts; the backend still
    // rejects every request made with an invalid token afterwards.
  }, []);

  if (status === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#2563EB]" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-5">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <p className="font-bold text-[#0F172A]">
            Unable to reach the server.
          </p>
          <p className="mt-2 text-sm text-slate-500">
            Please check your connection and refresh the page.
          </p>
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (roles && !roles.includes(userRole)) {
    return <Navigate to={roleHomePaths[userRole] || "/login"} replace />;
  }

  return children || <Outlet />;
}

export default RequireAuth;
