import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import About from "./pages/About";
import NotFound from "./pages/NotFound";
import OAuthCallback from "./pages/OAuthCallback.jsx";
import RequireAuth from "./components/RequireAuth";
import VerifyCertificate from "./pages/VerifyCertificate";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";

/*
| Dashboard areas are loaded on demand so public pages (home, login,
| signup) download much less JavaScript.
*/

const StudentLayout = lazy(() => import("./layouts/StudentLayout"));
const AdminLayout = lazy(() => import("./layouts/AdminLayout"));

// Student
const StudentHome = lazy(() => import("./pages/student/StudentHome"));
const Internships = lazy(() => import("./pages/student/Internships"));
const InternshipDetails = lazy(() => import("./pages/student/InternshipDetails"));
const MyApplications = lazy(() => import("./pages/student/MyApplications"));
const SavedInternships = lazy(() => import("./pages/student/SavedInternships"));
const StudentProfile = lazy(() => import("./pages/student/StudentProfile"));
const Certificates = lazy(() => import("./pages/student/Certificates"));
const Notifications = lazy(() => import("./pages/student/Notifications"));

// Company
const CompanyHome = lazy(() => import("./pages/company/CompanyHome"));
const PostInternship = lazy(() => import("./pages/company/PostInternship"));
const ManageInternships = lazy(() => import("./pages/company/ManageInternships"));
const CompanyInternshipDetails = lazy(() => import("./pages/company/CompanyInternshipDetails"));
const EditInternship = lazy(() => import("./pages/company/EditInternship"));
const Applications = lazy(() => import("./pages/company/Applications"));
const CompanyProfile = lazy(() => import("./pages/company/CompanyProfile"));
const CompanyCertificates = lazy(() => import("./pages/company/CompanyCertificates"));
const ApplicationDetails = lazy(() => import("./pages/company/ApplicationDetails"));

// Admin
const AdminHome = lazy(() => import("./pages/admin/AdminHome"));
const ManageStudents = lazy(() => import("./pages/admin/ManageStudents"));
const ManageCompanies = lazy(() => import("./pages/admin/ManageCompanies"));
const ManageAdminInternships = lazy(() => import("./pages/admin/ManageInternships"));
const ManageCertificates = lazy(() => import("./pages/admin/ManageCertificates"));
const Reports = lazy(() => import("./pages/admin/Reports"));
const PlatformReports = lazy(() => import("./pages/admin/PlatformReports"));
const ManageApplications = lazy(() => import("./pages/admin/ManageApplications"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));

function PageLoader() {
  return (
    <div
      role="status"
      className="flex min-h-screen items-center justify-center bg-[#F8FAFC]"
    >
      <span className="h-10 w-10 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
      <span className="sr-only">Loading...</span>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
      <Routes>

        {/* =========================
            PUBLIC PAGES
        ========================== */}

        <Route
          path="/"
          element={<Home />}
        />

        <Route
          path="/login"
          element={<Login />}
        />

        <Route
          path="/signup"
          element={<Signup />}
        />

        <Route
          path="/forgot-password"
          element={<ForgotPassword />}
        />

        <Route
          path="/reset-password"
          element={<ResetPassword />}
        />

        <Route
          path="/about"
          element={<About />}
        />

        <Route
          path="/verify"
          element={<VerifyCertificate />}
        />

        <Route
          path="/verify/:certificateId"
          element={<VerifyCertificate />}
        />

        {/* =========================
            GOOGLE / APPLE OAUTH
        ========================== */}

        <Route
          path="/auth/callback"
          element={<OAuthCallback />}
        />

        {/* =========================
            STUDENT PANEL
        ========================== */}

        <Route
          path="/student"
          element={
            <RequireAuth roles={["STUDENT"]}>
              <StudentLayout />
            </RequireAuth>
          }
        >

          <Route
            index
            element={<StudentHome />}
          />

          <Route
            path="internships"
            element={<Internships />}
          />

          <Route
            path="internships/:id"
            element={<InternshipDetails />}
          />

          <Route
            path="applications"
            element={<MyApplications />}
          />

          <Route
            path="saved"
            element={<SavedInternships />}
          />

          <Route
            path="profile"
            element={<StudentProfile />}
          />

          <Route
            path="certificates"
            element={<Certificates />}
          />

          <Route
            path="notifications"
            element={<Notifications />}
          />

        </Route>

        {/* =========================
            COMPANY PANEL
        ========================== */}

        {/* Pathless guard route: all company pages require a COMPANY session. */}
        <Route element={<RequireAuth roles={["COMPANY"]} />}>

        <Route
          path="/company"
          element={<CompanyHome />}
        />

        <Route
          path="/company/post-internship"
          element={<PostInternship />}
        />

        <Route
          path="/company/internships"
          element={<ManageInternships />}
        />

        <Route
          path="/company/internships/:id"
          element={<CompanyInternshipDetails />}
        />

        <Route
          path="/company/internships/:id/edit"
          element={<EditInternship />}
        />

        <Route
          path="/company/applications"
          element={<Applications />}
        />

        <Route
          path="/company/applications/:id"
          element={<ApplicationDetails />}
        />

        <Route
          path="/company/profile"
          element={<CompanyProfile />}
        />

        <Route
          path="/company/certificates"
          element={<CompanyCertificates />}
        />

        </Route>

        {/* =========================
            ADMIN PANEL
        ========================== */}

        <Route
          path="/admin"
          element={
            <RequireAuth roles={["ADMIN"]}>
              <AdminLayout />
            </RequireAuth>
          }
        >

          <Route
            index
            element={<AdminHome />}
          />

          <Route
            path="students"
            element={<ManageStudents />}
          />

          <Route
            path="companies"
            element={<ManageCompanies />}
          />

          <Route
            path="internships"
            element={<ManageAdminInternships />}
          />

          <Route
            path="certificates"
            element={<ManageCertificates />}
          />

          <Route
            path="reports"
            element={<Reports />}
          />

          <Route
            path="platform-reports"
            element={<PlatformReports />}
          />

          <Route
            path="applications"
            element={<ManageApplications />}
          />

          <Route
            path="settings"
            element={<AdminSettings />}
          />

        </Route>

        {/* =========================
            404 PAGE
        ========================== */}

        <Route
          path="*"
          element={<NotFound />}
        />

      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;