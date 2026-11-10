"use client";

import { useEffect, useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginForm } from "@/components/LoginForm";
import { getMe, logout } from "@/lib/api";

export default function Home() {
  const [username, setUsername] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    let active = true;
    getMe()
      .then((data) => {
        if (!active) return;
        setUsername(data ? data.username : null);
      })
      .catch(() => {
        if (active) setUsername(null);
      })
      .finally(() => {
        if (active) setIsCheckingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await logout().catch(() => {});
    setUsername(null);
  };

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
        Loading...
      </div>
    );
  }

  if (!username) {
    return <LoginForm onLoginSuccess={(user) => setUsername(user)} />;
  }

  return <KanbanBoard username={username} onLogout={handleLogout} />;
}
