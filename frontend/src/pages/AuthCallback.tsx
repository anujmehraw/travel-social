import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, LoaderCircle, Mail } from "lucide-react";
import { useAuth } from "../auth";
import ThemeToggle from "../components/ThemeToggle";
import { supabase } from "../lib/supabase";

function getAuthError() {
  const params = new URLSearchParams(`${window.location.search}&${window.location.hash.slice(1)}`);
  const code = params.get("error_code");
  const description = params.get("error_description");
  if (!code && !description) return "";
  if (code === "otp_expired" || code === "token_expired") {
    return "This confirmation link has expired. Request a new email to continue.";
  }
  if (code === "token_already_used") {
    return "This confirmation link has already been used. Sign in to continue.";
  }
  if (/already (been )?(confirmed|verified)/i.test(description ?? "")) {
    return "This email address is already confirmed. Sign in to continue.";
  }
  return description?.replace(/\+/g, " ") || "This confirmation link is invalid. Request a new one to continue.";
}

export default function AuthCallback() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [resendError, setResendError] = useState("");
  const authError = getAuthError();
  const emailVerified = Boolean(user?.email_confirmed_at);

  useEffect(() => {
    if (!loading && emailVerified && !authError) {
      navigate("/signup/complete", { replace: true });
    }
  }, [authError, emailVerified, loading, navigate]);

  const message = authError || (!loading && user && !emailVerified
    ? "Your email has not been confirmed yet. Check the confirmation link and try again."
    : !loading && !user
      ? "We couldn't verify this link. It may have expired or already been used."
      : "");

  async function resendConfirmation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResending(true);
    setResendError("");
    setResendMessage("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
      setResendMessage("If this address has an unverified account, a new confirmation link is on its way.");
    } catch (failure) {
      setResendError(failure instanceof Error ? failure.message : "Could not resend the confirmation email.");
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[#faf9f6] px-4 py-12">
      <div className="fixed right-4 top-4"><ThemeToggle compact /></div>
      <section className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-7 text-center shadow-sm sm:p-9">
        {message ? (
          <>
            <AlertCircle className="mx-auto text-rose-700" size={32} />
            <h1 className="mt-4 text-2xl font-semibold text-stone-900">Email verification needs attention</h1>
            <p role="alert" className="mt-3 text-sm leading-6 text-stone-600">{message}</p>
            {!/already (been )?(confirmed|verified)|already been used/i.test(message) && (
              <form onSubmit={resendConfirmation} className="mx-auto mt-5 max-w-sm text-left">
                <label htmlFor="resend-email" className="text-sm font-medium text-stone-700">Email address</label>
                <div className="relative mt-1.5">
                  <Mail size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input id="resend-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required className="min-h-11 w-full rounded-xl border border-stone-300 pl-10 pr-3 outline-none focus:border-[#75477d]" />
                </div>
                <button type="submit" disabled={resending} className="mt-3 min-h-11 w-full rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60">
                  {resending ? "Sending..." : "Resend confirmation email"}
                </button>
                {resendMessage && <p role="status" className="mt-2 text-sm text-emerald-800">{resendMessage}</p>}
                {resendError && <p role="alert" className="mt-2 text-sm text-rose-700">{resendError}</p>}
              </form>
            )}
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/signup" className="rounded-xl bg-[#512c58] px-5 py-3 text-sm font-semibold text-white">Return to sign up</Link>
              <Link to="/login" className="rounded-xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700">Sign in</Link>
            </div>
          </>
        ) : (
          <>
            <LoaderCircle className="mx-auto animate-spin text-[#512c58]" size={32} />
            <h1 className="mt-4 text-2xl font-semibold text-stone-900">Confirming your email</h1>
            <p role="status" className="mt-3 text-sm text-stone-600">Hang tight while we securely verify your link.</p>
          </>
        )}
      </section>
    </main>
  );
}
