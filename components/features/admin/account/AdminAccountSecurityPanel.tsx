"use client";

import { useState } from "react";
import { useAuthSubmit } from "@/components/features/auth/useAuthSubmit";
import { AuthAlert, PasswordInput, PasswordRequirement } from "@/components/features/auth/AuthFields";
import { Field, FieldLabel } from "@/components/ui/field";
import { SettingsSection } from "@/components/features/citizen/account/AccountSecurityPanel";
import type { AdminSession } from "@/lib/auth/session";
import { staffDescription } from "@/lib/utils/adminScope";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const INPUT = "h-9 max-md:h-10 md:text-sm";

function emptyDraft() {
  return { currentPassword: "", newPassword: "", confirmPassword: "" };
}

export function AdminAccountSecurityPanel({ session }: { session: AdminSession | null }) {
  const [draft, setDraft] = useState(emptyDraft());
  const [success, setSuccess] = useState("");
  const { error, submitting, clearError, submit } = useAuthSubmit({ keepPendingOnSuccess: false });

  if (!session) {
    return <p className="text-sm text-muted-foreground">Sign in to manage your account.</p>;
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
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
        setSuccess("Password changed. Your other signed-in sessions have been signed out.");
        return;
      }
      const data = await res.json().catch(() => null);
      return data?.message ?? "Couldn't change your password.";
    });
  }

  const profile = [["Name", session.adminName], ["Email", session.email], ["Account", staffDescription(session)]];

  return (
    <div className="max-w-4xl">
      <SettingsSection title="Profile" description="A System Administrator sets your account type and office.">
        <dl className="flex max-w-md flex-col divide-y divide-border rounded-lg border border-border">
          {profile.map(([label, value]) => (
            <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:justify-between sm:gap-4" key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-sm font-medium wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
      </SettingsSection>

      <SettingsSection title="Password" description="A new password signs you out of your other sessions.">
        <form className="flex max-w-md flex-col gap-4" onSubmit={handleSubmit} onChange={clearError}>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="current-password">Current password</FieldLabel>
            <PasswordInput
              className={INPUT}
              autoComplete="current-password"
              id="current-password"
              onChange={(e) => setDraft((d) => ({ ...d, currentPassword: e.target.value }))}
              required
              value={draft.currentPassword}
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <PasswordInput
              className={INPUT}
              autoComplete="new-password"
              id="new-password"
              aria-describedby="new-password-hint"
              minLength={8}
              onChange={(e) => setDraft((d) => ({ ...d, newPassword: e.target.value }))}
              required
              value={draft.newPassword}
            />
            <PasswordRequirement id="new-password-hint" password={draft.newPassword} />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
            <PasswordInput
              className={INPUT}
              autoComplete="new-password"
              id="confirm-password"
              minLength={8}
              onChange={(e) => setDraft((d) => ({ ...d, confirmPassword: e.target.value }))}
              required
              value={draft.confirmPassword}
            />
          </Field>
          {error ? <AuthAlert tone="error">{error}</AuthAlert> : success && <AuthAlert tone="success">{success}</AuthAlert>}
          <Button aria-busy={submitting} className="h-9 w-fit px-4 max-md:h-10" disabled={submitting} type="submit">
            {submitting ? "Changing…" : "Change password"}
            {submitting && <Spinner aria-hidden="true" className="motion-reduce:animate-none" />}
          </Button>
        </form>
      </SettingsSection>
    </div>
  );
}
