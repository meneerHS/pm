"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUser,
  changeMyPassword,
  deleteMyAccount,
  listUsers,
  UnauthorizedError,
  updateMyProfile,
  type AdminUserView,
  type UserProfile,
  type UserRole,
} from "@/lib/api";

type AccountModalProps = {
  user: UserProfile;
  onUserChange: (updated: UserProfile) => void;
  onAccountDeleted: () => void;
  onUnauthorized?: () => void;
  onClose: () => void;
};

type AccountTab = "profile" | "users";

export const AccountModal = ({
  user,
  onUserChange,
  onAccountDeleted,
  onUnauthorized,
  onClose,
}: AccountModalProps) => {
  const [tab, setTab] = useState<AccountTab>("profile");
  const [displayName, setDisplayName] = useState(user.display_name);
  const [email, setEmail] = useState(user.email);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwStatus, setPwStatus] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const [isSavingPw, setIsSavingPw] = useState(false);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingSelf, setIsDeletingSelf] = useState(false);

  const [users, setUsers] = useState<AdminUserView[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [newUserDisplayName, setNewUserDisplayName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("member");
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  const isAdmin = user.role === "admin";

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingUsers(true);
    setUsersError(null);
    try {
      const data = await listUsers();
      setUsers(data);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setUsersError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setIsLoadingUsers(false);
    }
  }, [isAdmin, onUnauthorized]);

  useEffect(() => {
    if (tab === "users" && isAdmin) {
      void loadUsers();
    }
  }, [tab, isAdmin, loadUsers]);

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileStatus(null);
    setProfileError(null);
    setIsSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        display_name: displayName.trim(),
        email: email.trim(),
      });
      onUserChange(updated);
      setProfileStatus("Profile updated.");
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setProfileError(
        err instanceof Error ? err.message : "Failed to update profile."
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPwStatus(null);
    setPwError(null);
    setIsSavingPw(true);
    try {
      await changeMyPassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwStatus("Password updated.");
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setPwError(
        err instanceof Error ? err.message : "Failed to change password."
      );
    } finally {
      setIsSavingPw(false);
    }
  };

  const handleDeleteSelf = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDeleteError(null);
    setIsDeletingSelf(true);
    try {
      await deleteMyAccount(deletePassword);
      onAccountDeleted();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setDeleteError(
        err instanceof Error ? err.message : "Failed to delete account."
      );
    } finally {
      setIsDeletingSelf(false);
    }
  };

  const handleAdminCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUsersError(null);
    setIsCreatingUser(true);
    try {
      await adminCreateUser({
        username: newUsername.trim(),
        password: newUserPassword,
        display_name: newUserDisplayName.trim(),
        email: newUserEmail.trim(),
        role: newUserRole,
      });
      setNewUsername("");
      setNewUserDisplayName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserRole("member");
      await loadUsers();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setUsersError(
        err instanceof Error ? err.message : "Failed to create user."
      );
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleToggleRole = async (target: AdminUserView) => {
    setUsersError(null);
    const nextRole: UserRole = target.role === "admin" ? "member" : "admin";
    try {
      const updated = await adminUpdateUser(target.id, { role: nextRole });
      if (updated.id === user.id) {
        onUserChange(updated);
      }
      await loadUsers();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setUsersError(
        err instanceof Error ? err.message : "Failed to update user role."
      );
    }
  };

  const handleDeleteUser = async (target: AdminUserView) => {
    setUsersError(null);
    try {
      await adminDeleteUser(target.id);
      await loadUsers();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setUsersError(
        err instanceof Error ? err.message : "Failed to delete user."
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Account and user management"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--navy-dark)]/40 px-4 py-6 backdrop-blur-xs"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-[var(--stroke)] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--stroke)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="h-6 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--navy-dark)]">
                Account &amp; Workspace Settings
              </h2>
              <p className="text-xs text-[var(--gray-text)]">
                Signed in as {user.username} ({user.role})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--gray-text)] hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
          >
            Close
          </button>
        </div>

        <div className="flex gap-2 border-b border-[var(--stroke)] px-6 py-2.5">
          <button
            type="button"
            onClick={() => setTab("profile")}
            className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
              tab === "profile"
                ? "bg-[var(--primary-blue)] text-white"
                : "bg-[var(--surface)] text-[var(--navy-dark)] hover:text-[var(--primary-blue)]"
            }`}
          >
            My Profile
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                tab === "users"
                  ? "bg-[var(--primary-blue)] text-white"
                  : "bg-[var(--surface)] text-[var(--navy-dark)] hover:text-[var(--primary-blue)]"
              }`}
            >
              Manage Users
            </button>
          )}
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {tab === "profile" ? (
            <>
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--navy-dark)]">
                  Profile details
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-display-name"
                      className="block text-xs font-semibold text-[var(--navy-dark)]"
                    >
                      Display name
                    </label>
                    <input
                      id="profile-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-email"
                      className="block text-xs font-semibold text-[var(--navy-dark)]"
                    >
                      Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={120}
                      className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                    />
                  </div>
                </div>
                {profileStatus && (
                  <p className="text-xs font-semibold text-emerald-700">
                    {profileStatus}
                  </p>
                )}
                {profileError && (
                  <p role="alert" className="text-xs font-semibold text-red-700">
                    {profileError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="rounded-full bg-[var(--secondary-purple)] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  Save profile
                </button>
              </form>

              <hr className="border-[var(--stroke)]" />

              <form onSubmit={handleChangePassword} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--navy-dark)]">
                  Change password
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="current-password"
                      className="block text-xs font-semibold text-[var(--navy-dark)]"
                    >
                      Current password
                    </label>
                    <input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-password"
                      className="block text-xs font-semibold text-[var(--navy-dark)]"
                    >
                      New password
                    </label>
                    <input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={6}
                      required
                      className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                    />
                  </div>
                </div>
                {pwStatus && (
                  <p className="text-xs font-semibold text-emerald-700">
                    {pwStatus}
                  </p>
                )}
                {pwError && (
                  <p role="alert" className="text-xs font-semibold text-red-700">
                    {pwError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSavingPw}
                  className="rounded-full bg-[var(--primary-blue)] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  Update password
                </button>
              </form>

              <hr className="border-[var(--stroke)]" />

              <form onSubmit={handleDeleteSelf} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Delete account
                </h3>
                <p className="text-xs text-[var(--gray-text)]">
                  Permanently removes your account, boards, and AI chat history.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    aria-label="Confirm password to delete account"
                    placeholder="Enter password to confirm"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    required
                    className="min-w-[200px] flex-1 rounded-xl border border-red-200 bg-red-50/40 px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-red-400"
                  />
                  <button
                    type="submit"
                    disabled={isDeletingSelf}
                    className="rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                  >
                    Delete my account
                  </button>
                </div>
                {deleteError && (
                  <p role="alert" className="text-xs font-semibold text-red-700">
                    {deleteError}
                  </p>
                )}
              </form>
            </>
          ) : (
            <div className="space-y-5">
              <form
                onSubmit={handleAdminCreateUser}
                className="space-y-3 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] p-4"
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--navy-dark)]">
                  Add team member
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label="New user username"
                    placeholder="Username (min 3 chars)"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    minLength={3}
                    required
                    className="rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  />
                  <input
                    type="password"
                    aria-label="New user password"
                    placeholder="Password (min 6 chars)"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    minLength={6}
                    required
                    className="rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  />
                  <input
                    type="text"
                    aria-label="New user display name"
                    placeholder="Display name"
                    value={newUserDisplayName}
                    onChange={(e) => setNewUserDisplayName(e.target.value)}
                    className="rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                  />
                  <div className="flex gap-2">
                    <input
                      type="email"
                      aria-label="New user email"
                      placeholder="Email (optional)"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    />
                    <select
                      aria-label="New user role"
                      value={newUserRole}
                      onChange={(e) =>
                        setNewUserRole(e.target.value as UserRole)
                      }
                      className="rounded-xl border border-[var(--stroke)] bg-white px-2.5 py-2 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isCreatingUser}
                  className="rounded-full bg-[var(--secondary-purple)] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  Create user
                </button>
              </form>

              {usersError && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                >
                  {usersError}
                </p>
              )}

              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--navy-dark)]">
                  Workspace users ({users.length})
                </h3>
                {isLoadingUsers ? (
                  <p className="text-xs text-[var(--gray-text)]">
                    Loading users...
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--stroke)] rounded-xl border border-[var(--stroke)]">
                    {users.map((entry) => (
                      <div
                        key={entry.id}
                        data-testid={`user-row-${entry.username}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[var(--navy-dark)]">
                            {entry.display_name || entry.username}{" "}
                            <span className="font-normal text-[var(--gray-text)]">
                              (@{entry.username})
                            </span>
                          </p>
                          <p className="text-[11px] text-[var(--gray-text)]">
                            {entry.email || "No email"} - {entry.board_count}{" "}
                            {entry.board_count === 1 ? "board" : "boards"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[var(--primary-blue)]">
                            {entry.role}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleToggleRole(entry)}
                            className="rounded-lg border border-[var(--stroke)] px-2.5 py-1 text-[11px] font-semibold text-[var(--navy-dark)] hover:border-[var(--primary-blue)]"
                          >
                            {entry.role === "admin"
                              ? "Make member"
                              : "Make admin"}
                          </button>
                          {entry.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(entry)}
                              aria-label={`Delete user ${entry.username}`}
                              className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
