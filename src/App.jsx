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

import StudentLayout from "./layouts/StudentLayout";
import AdminLayout from "./layouts/AdminLayout";

// Student
import StudentHome from "./pages/student/StudentHome";
import Internships from "./pages/student/Internships";
import InternshipDetails from "./pages/student/InternshipDetails";
import MyApplications from "./pages/student/MyApplications";
import SavedInternships from "./pages/student/SavedInternships";
import StudentProfile from "./pages/student/StudentProfile";
import Certificates from "./pages/student/Certificates";
import Notifications from "./pages/student/Notifications";

// Company
import CompanyHome from "./pages/company/CompanyHome";
import PostInternship from "./pages/company/PostInternship";
import ManageInternships from "./pages/company/ManageInternships";
import CompanyInternshipDetails from "./pages/company/CompanyInternshipDetails";
import EditInternship from "./pages/company/EditInternship";
import Applications from "./pages/company/Applications";
import CompanyProfile from "./pages/company/CompanyProfile";
import CompanyCertificates from "./pages/company/CompanyCertificates";
import ApplicationDetails from "./pages/company/ApplicationDetails";

// Admin
import AdminHome from "./pages/admin/AdminHome";
import ManageStudents from "./pages/admin/ManageStudents";
import ManageCompanies from "./pages/admin/ManageCompanies";
import ManageAdminInternships from "./pages/admin/ManageInternships";
import ManageCertificates from "./pages/admin/ManageCertificates";
import Reports from "./pages/admin/Reports";
import AdminSettings from "./pages/admin/AdminSettings";

function App() {
  return (
    <BrowserRouter>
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
    </BrowserRouter>
  );
}

export default App;