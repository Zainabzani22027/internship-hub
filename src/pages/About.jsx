import { usePageMeta } from "../utils/usePageMeta";

function About() {
  usePageMeta({
    title: "About | InternShipHub",
    description:
      "Learn about InternShipHub, the platform connecting students with verified companies offering internships worldwide.",
    path: "/about",
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
      <div className="rounded-2xl bg-white p-10 text-center shadow-lg">
        <h1 className="text-3xl font-bold text-[#0F172A]">
          About InternShip Hub
        </h1>

        <p className="mt-3 text-slate-500">
          Connecting students and companies worldwide.
        </p>
      </div>
    </div>
  );
}

export default About;