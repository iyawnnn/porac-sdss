"use client";

import { useState } from "react";
import { CheckCircle2, LockIcon, LogOutIcon, XCircle } from "lucide-react";
import { useAuthSubmit } from "@/components/features/auth/useAuthSubmit";
import { AuthAlert, PasswordInput } from "@/components/features/auth/AuthFields";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import type { AdminSession } from "@/lib/auth/session";
import { accountLabel } from "@/lib/utils/adminScope";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const INPUT = "h-9 max-md:h-10 md:text-sm";
const PANEL = "overflow-hidden rounded-xl border border-border bg-card";
const MIN_LENGTH = 8;

function emptyDraft() {
  return { currentPassword: "", newPassword: "", confirmPassword: "" };
}

function initials(name: string): string {
  const names = name.trim().split(/\s+/);
  return `${names[0]?.[0] ?? ""}${names.at(-1)?.[0] ?? ""}`.toUpperCase() || "?";
}

type FeedbackState = "neutral" | "met" | "error";

// Neutral until it matters: green once met, red only after the field was left or a submit was tried.
function FieldFeedback({ id, state, children }: { id: string; state: FeedbackState; children: React.ReactNode }) {
  const Icon = state === "met" ? CheckCircle2 : state === "error" ? XCircle : null;
  return (
    <FieldDescription
      className={cn("flex items-start gap-1.5 text-xs", state === "met" && "text-status-resolved-ink", state === "error" && "text-danger-ink")}
      id={id}
    >
      {Icon && <Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" />}
      <span>{children}</span>
    </FieldDescription>
  );
}

export function AdminAccountSecurityPanel({ session }: { session: AdminSession | null }) {
  const [draft, setDraft] = useState(emptyDraft());
  const [touched, setTouched] = useState({ newPassword: false, confirmPassword: false });
  const [attempted, setAttempted] = useState(false);
  const [success, setSuccess] = useState("");
  const { error, submitting, clearError, submit } = useAuthSubmit({ keepPendingOnSuccess: false });

  if (!session) {
    return <p className="text-sm text-muted-foreground">Sign in to manage your account.</p>;
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    setAttempted(true);
    return submit(e, async () => {
      setSuccess("");
      if (draft.newPassword !== draft.confirmPassword) {
        return "New password and confirmation don't match.";
      }

      const res = await fetch("/api/admin/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: draft.currentPassword, newPassword: draft.newPassword }),
      });

      if (res.ok) {
        setDraft(emptyDraft());
        setTouched({ newPassword: false, confirmPassword: false });
        setAttempted(false);
        setSuccess("Password changed. Your other signed-in sessions have been signed out.");
        return;
      }
      const data = await res.json().catch(() => null);
      return data?.message ?? "Couldn't change your password. Try again.";
    });
  }

  const lengthState: FeedbackState =
    draft.newPassword.length >= MIN_LENGTH ? "met" : touched.newPassword || attempted ? "error" : "neutral";

  // Shown once both fields have text; a mismatch only after the confirmation is left, a submit is
  // tried, or the confirmation is already as long as the new password.
  const bothFilled = draft.newPassword.length > 0 && draft.confirmPassword.length > 0;
  const matches = draft.newPassword === draft.confirmPassword;
  const showMatch =
    bothFilled && (matches || touched.confirmPassword || attempted || draft.confirmPassword.length >= draft.newPassword.length);

  const profile = [
    ["Account type", accountLabel(session)],
    ["Responsible office", session.office ?? "No office assigned"],
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="profile-heading" className={PANEL}>
        <h2 className="sr-only" id="profile-heading">Profile</h2>
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <Avatar className="size-14">
            <AvatarFallback className="bg-primary/10 text-base font-semibold text-primary">{initials(session.adminName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-base font-semibold wrap-anywhere">{session.adminName}</p>
            <p className="text-sm text-muted-foreground wrap-anywhere">{session.email}</p>
          </div>
        </div>
        <dl className="grid border-t border-border sm:grid-cols-2">
          {profile.map(([label, value], index) => (
            <div className={cn("flex flex-col gap-0.5 px-5 py-4 sm:px-6", index > 0 && "border-t border-border sm:border-t-0 sm:border-l")} key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-sm font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="flex items-center gap-2 border-t border-border bg-muted/50 px-5 py-3 text-xs text-muted-foreground sm:px-6">
          <LockIcon aria-hidden="true" className="size-3.5 shrink-0" />
          Account information is managed by your system administrator.
        </p>
      </section>

      <section aria-labelledby="password-heading" className={PANEL}>
        <div className="border-b border-border px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold" id="password-heading">Change password</h2>
          <p className="text-sm text-muted-foreground">Enter your current password, then choose a new one.</p>
        </div>
        <form
          onChange={() => {
            clearError();
            setSuccess("");
          }}
          onInvalidCapture={() => setAttempted(true)}
          onSubmit={handleSubmit}
        >
          <div className="flex flex-col gap-5 p-5 sm:px-6">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="current-password">Current password</FieldLabel>
              <PasswordInput
                autoComplete="current-password"
                className={INPUT}
                id="current-password"
                onChange={(e) => setDraft((d) => ({ ...d, currentPassword: e.target.value }))}
                placeholder="Enter current password"
                required
                value={draft.currentPassword}
              />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="new-password">New password</FieldLabel>
              <PasswordInput
                aria-describedby="new-password-hint"
                aria-invalid={lengthState === "error" || undefined}
                autoComplete="new-password"
                className={INPUT}
                id="new-password"
                minLength={MIN_LENGTH}
                onBlur={() => draft.newPassword && setTouched((t) => ({ ...t, newPassword: true }))}
                onChange={(e) => setDraft((d) => ({ ...d, newPassword: e.target.value }))}
                placeholder="Enter new password"
                required
                value={draft.newPassword}
              />
              <FieldFeedback id="new-password-hint" state={lengthState}>
                Use at least {MIN_LENGTH} characters.
              </FieldFeedback>
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
              <PasswordInput
                aria-describedby={showMatch ? "confirm-password-feedback" : undefined}
                aria-invalid={(showMatch && !matches) || undefined}
                autoComplete="new-password"
                className={INPUT}
                id="confirm-password"
                minLength={MIN_LENGTH}
                onBlur={() => draft.confirmPassword && setTouched((t) => ({ ...t, confirmPassword: true }))}
                onChange={(e) => setDraft((d) => ({ ...d, confirmPassword: e.target.value }))}
                placeholder="Re-enter new password"
                required
                value={draft.confirmPassword}
              />
              <div aria-live="polite">
                {showMatch && (
                  <FieldFeedback id="confirm-password-feedback" state={matches ? "met" : "error"}>
                    {matches ? "Passwords match." : "Passwords don't match."}
                  </FieldFeedback>
                )}
              </div>
            </Field>
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : success && <AuthAlert tone="success">{success}</AuthAlert>}
          </div>
          <div className="flex flex-col gap-3 border-t border-border bg-muted/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <LogOutIcon aria-hidden="true" className="size-3.5 shrink-0" />
              Changing your password signs out your other sessions.
            </p>
            <Button aria-busy={submitting || undefined} className="h-9 px-4 max-sm:h-10 max-sm:w-full" disabled={submitting} type="submit">
              {submitting && <Spinner aria-hidden="true" className="motion-reduce:animate-none" />}
              {submitting ? "Changing password…" : "Change password"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
