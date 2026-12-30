import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { Brand } from "@/components/Brand";
import { supabase } from "@/integrations/supabase/client";
import { validateAuthSearch } from "@/lib/auth-search";

export const Route = createFileRoute("/auth")({
  validateSearch: validateAuthSearch,
  head: () => ({
    meta: [
      { title: "Log in or create your SmartRecruit account" },
      { name: "description", content: "Access SmartRecruit as a job seeker or employer, or reset your account password securely." },
      { property: "og:title", content: "Your SmartRecruit account" },
      { property: "og:description", content: "A clearer way to find your next role or your next hire." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [recoveryEvent, setRecoveryEvent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const isSignUp = search.mode === "signup";
  const isRecovery = search.mode === "recovery" || recoveryEvent;
  const role = search.role === "employer" ? "employer" : "job_seeker";

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryEvent(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (isRecovery && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      if (isRecovery) {
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        navigate({ to: "/workspace" });
      } else if (isSignUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth`,
            data: {
              full_name: fullName.trim(),
              selected_role: role,
              company_name: role === "employer" ? companyName.trim() : null,
            },
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) navigate({ to: "/workspace" });
        else setMessage("Account created. Check your email to confirm your address, then log in.");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
        navigate({ to: "/workspace" });
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setError("");
    setMessage("");
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth?mode=recovery`,
    });
    if (resetError) setError(resetError.message);
    else setMessage("If an account exists for that email, a password reset link is on its way.");
  }

  async function signInWithGoogle() {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/workspace`,
        },
      });
      if (oauthError) throw oauthError;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not start Google sign-in. Please try again.",
      );
      setBusy(false);
    }
  }

  function changeMode(mode?: "signup") {
    setError("");
    setMessage("");
    setPassword("");
    setConfirmPassword("");
    void navigate({ to: "/auth", search: mode ? { mode, role } : {} });
  }

  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Brand inverse />
        <div className="auth-aside-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> Better matches start here</p>
          <h1>{isRecovery ? "Choose a new password and keep moving forward." : isSignUp ? "Make your next move a thoughtful one." : "Welcome back to a clearer way forward."}</h1>
          <p>Every match comes with a reason. Every decision stays yours.</p>
          <ul><li><Check size={16} /> Understand what fits</li><li><Check size={16} /> Keep your profile in your control</li><li><Check size={16} /> Make the final call yourself</li></ul>
        </div>
        <Link className="back-home" to="/">← Back to home</Link>
      </aside>
      <section className="auth-content">
        <form className="auth-card" onSubmit={(event) => void submit(event)}>
          {!isRecovery && <div className="auth-tabs" role="tablist" aria-label="Account action">
            <button type="button" role="tab" aria-selected={!isSignUp} className={!isSignUp ? "selected" : ""} onClick={() => changeMode()}>Log in</button>
            <button type="button" role="tab" aria-selected={isSignUp} className={isSignUp ? "selected" : ""} onClick={() => changeMode("signup")}>Create account</button>
          </div>}
          {isSignUp && <div className="role-select"><span>I am</span><div>
            <button type="button" aria-pressed={role === "job_seeker"} className={role === "job_seeker" ? "selected" : ""} onClick={() => void navigate({ to: "/auth", search: { mode: "signup", role: "job_seeker" } })}><strong>Looking for work</strong><small>I'm looking for my next role</small></button>
            <button type="button" aria-pressed={role === "employer"} className={role === "employer" ? "selected" : ""} onClick={() => void navigate({ to: "/auth", search: { mode: "signup", role: "employer" } })}><strong>Hiring</strong><small>I'm looking for great people</small></button>
          </div></div>}
          {isSignUp && <Field label={role === "employer" ? "Your name" : "Full name"} value={fullName} onChange={setFullName} autoComplete="name" required />}
          {isSignUp && role === "employer" && <Field label="Company name" value={companyName} onChange={setCompanyName} required />}
          {!isRecovery && <Field label="Email address" type="email" value={email} onChange={setEmail} autoComplete="email" required />}
          <Field
            label={isRecovery ? "New password" : "Password"}
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete={isSignUp || isRecovery ? "new-password" : "current-password"}
            minLength={8}
            required
            {...(isSignUp || isRecovery ? { hint: "Use at least 8 characters." } : {})}
            {...(!isSignUp && !isRecovery ? { action: <button className="text-button" type="button" onClick={() => void resetPassword()}>Forgot password?</button> } : {})}
          />
          {isRecovery && <Field label="Confirm new password" type="password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" minLength={8} required />}
          {error && <div className="form-message error" role="alert">{error}</div>}
          {message && <div className="form-message success" role="status">{message}</div>}
          <button className="button button-primary submit-button" type="submit" disabled={busy}>
            {busy ? "Please wait…" : isRecovery ? "Update password" : isSignUp ? "Create your account" : "Log in"} <ArrowRight size={16} />
          </button>
          {!isRecovery && (
            <>
              <div className="auth-divider" role="separator" aria-label="or">
                <span>or</span>
              </div>
              <button
                type="button"
                className="auth-google-btn"
                disabled={busy}
                onClick={() => void signInWithGoogle()}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                Continue with Google
              </button>
            </>
          )}
          {!isRecovery && <p className="legal-copy">By continuing, you agree to our <a href="#terms">Terms</a> and <Link to="/privacy">Privacy Policy</Link>.</p>}
          {!isRecovery && <p className="auth-toggle">{isSignUp ? "Already have an account?" : "New to SmartRecruit?"} <button type="button" onClick={() => changeMode(isSignUp ? undefined : "signup")}>{isSignUp ? "Log in" : "Create account"}</button></p>}
        </form>
      </section>
    </main>
  );
}

function Field({ label, value, onChange, type = "text", autoComplete, required = false, minLength, hint, action }: { label: string; value: string; onChange: (value: string) => void; type?: string; autoComplete?: string; required?: boolean; minLength?: number; hint?: string; action?: ReactNode }) {
  const id = useId();
  return <div className="form-field"><span className="field-heading"><label htmlFor={id}>{label}</label>{action}</span><input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} required={required} minLength={minLength} /><span className="field-hint">{hint ?? "\u00a0"}</span></div>;
}
