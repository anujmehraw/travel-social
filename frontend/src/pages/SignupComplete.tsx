import { Link } from "react-router-dom";
import { CheckCircle2, Compass, UserRound } from "lucide-react";
import { useAuth } from "../auth";

export default function SignupComplete() {
  const { user } = useAuth();
  const name = typeof user?.user_metadata?.full_name === "string"
    ? user.user_metadata.full_name
    : user?.email?.split("@")[0] ?? "traveler";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf9f6] px-4 py-12">
      <section className="w-full max-w-xl rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-sm sm:p-10">
        <CheckCircle2 className="mx-auto text-emerald-700" size={48} strokeWidth={1.6} />
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-[#75477d]">Welcome to Hermes</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900">You’re all set, {name}.</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-stone-600">
          Your email is verified and your account is ready. Add a few more details to your traveler profile or start exploring.
        </p>
        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          <Link to="/profile" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-700 hover:bg-stone-50">
            <UserRound size={18} /> Customize profile
          </Link>
          <Link to="/" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#512c58] px-4 text-sm font-semibold text-white hover:bg-[#351039]">
            <Compass size={18} /> Explore Hermes
          </Link>
        </div>
      </section>
    </main>
  );
}
