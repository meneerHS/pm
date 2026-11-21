"use client";

import { useCallback, useEffect, useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginForm } from "@/components/LoginForm";
import { getMe, logout, type UserProfile } from "@/lib/api";

export default function Home() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    let active = true;
    getMe()
      .then((data) => {
        if (!active) return;
        setUser(data);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setIsCheckingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLogout = useCallback(async () => {
    await logout().catch(() => {});
    setUser(null);
  }, []);

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <LoginForm onLoginSuccess={(profile) => setUser(profile)} />;
  }

  return (
    <KanbanBoard
      user={user}
      username={user.username}
      onUserChange={(updated) => setUser(updated)}
      onLogout={handleLogout}
    />
  );
}
