import { Link } from "react-router-dom";

/*
|--------------------------------------------------------------------------
| AUTH PAGE SHELL
|--------------------------------------------------------------------------
| Header, centered card and footer matching the Login page design.
| Used by the Forgot Password and Reset Password pages.
|--------------------------------------------------------------------------
*/

function AuthPageShell({ title, subtitle, children }) {
  return (
    <div className="min-h-screen bg-slate-50">

      <header className="border-b border-slate-200 bg-white">

        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">

          <Link
            to="/"
            className="flex items-center gap-3"
          >

            <img
              src="/internshiphub-logo.svg"
              alt="InternShipHub"
              className="h-11 w-11 rounded-xl object-contain"
            />

            <div>

              <div className="text-xl font-extrabold tracking-tight text-slate-900">
                InternShip
                <span className="text-blue-600">
                  Hub
                </span>
              </div>

              <p className="hidden text-[10px] uppercase tracking-[0.18em] text-slate-400 sm:block">
                Opportunities Without Borders
              </p>

            </div>

          </Link>

          <Link
            to="/login"
            className="text-sm font-semibold text-slate-600 transition hover:text-blue-600"
          >
            ← Back to Login
          </Link>

        </div>

      </header>

      <main className="flex min-h-[calc(100vh-80px)] items-center justify-center px-5 py-10">

        <div className="w-full max-w-md">

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">

            <div className="p-7 sm:p-9">

              <div className="mb-7 text-center">

                <img
                  src="/internshiphub-logo.svg"
                  alt="InternShipHub logo"
                  className="mx-auto mb-4 h-16 w-16 object-contain"
                />

                <h1 className="text-3xl font-extrabold text-slate-900">
                  {title}
                </h1>

                <p className="mt-2 text-sm text-slate-500">
                  {subtitle}
                </p>

              </div>

              {children}

            </div>

          </div>

          <p className="mt-5 text-center text-xs text-slate-400">
            © {new Date().getFullYear()} InternShipHub.
            Opportunities Without Borders.
          </p>

        </div>

      </main>

    </div>
  );
}

export default AuthPageShell;
