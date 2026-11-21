"use client";

import { useState, type FormEvent } from "react";
import { login, register, type UserProfile } from "@/lib/api";

type LoginFormProps = {
  onLoginSuccess: (user: UserProfile) => void;
};

type AuthMode = "login" | "register";

export const LoginForm = ({ onLoginSuccess }: LoginFormProps) => {
  const [mode, setMode] = useState<AuthMode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const user =
        mode === "login"
          ? await login(username.trim(), password)
          : await register({
              username: username.trim(),
              password,
              display_name: displayName.trim(),
              email: email.trim(),
            });
      onLoginSuccess(user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reach server. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-12">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative w-full max-w-md rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 shadow-[var(--shadow)] backdrop-blur">
        <div className="mb-6">
          <div className="h-1.5 w-12 rounded-full bg-[var(--accent-yellow)]" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
            Project Management Studio
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[var(--navy-dark)]">
            {mode === "login"
              ? "Sign in to Kanban Studio"
              : "Create your account"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--gray-text)]">
            {mode === "login"
              ? "Enter your credentials to manage your boards and tasks."
              : "Register a workspace account with your own starter Kanban board."}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => switchMode("login")}
            className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
              mode === "login"
                ? "bg-white text-[var(--navy-dark)] shadow-2xs"
                : "text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => switchMode("register")}
            className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
              mode === "register"
                ? "bg-white text-[var(--navy-dark)] shadow-2xs"
                : "text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={mode === "login" ? "user" : "alex_pm"}
              autoComplete="username"
              minLength={mode === "register" ? 3 : 1}
              maxLength={40}
              required
              className="mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
            />
          </div>

          {mode === "register" && (
            <>
              <div>
                <label
                  htmlFor="register-display-name"
                  className="block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
                >
                  Display name
                </label>
                <input
                  id="register-display-name"
                  type="text"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Alex Morgan"
                  maxLength={80}
                  className="mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
                />
              </div>

              <div>
                <label
                  htmlFor="register-email"
                  className="block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
                >
                  Email (optional)
                </label>
                <input
                  id="register-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="alex@company.com"
                  maxLength={120}
                  className="mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={mode === "login" ? "password" : "At least 6 characters"}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={mode === "register" ? 6 : 1}
              maxLength={128}
              required
              className="mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {isSubmitting
              ? mode === "login"
                ? "Signing in..."
                : "Creating account..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
      </main>
    </div>
  );
};
