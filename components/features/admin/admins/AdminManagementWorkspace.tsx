"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { SearchIcon, UserPlus, UsersIcon } from "lucide-react";
import { PasswordInput } from "@/components/features/auth/AuthFields";
import { Field, FieldLabel } from "@/components/ui/field";
import type { AdminAccountRow, AdminAccountType, AdminOffice } from "@/lib/types/admin-admins";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { Checkbox } from "@/components/ui/checkbox";
import { staffDescription } from "@/lib/utils/adminScope";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "../shared/EmptyState";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";

type AccountFields = { accountType: AdminAccountType; office: AdminOffice | null; isFocal: boolean };
const OWN_ACCOUNT_REASON = "Another System Administrator must change your own account";
const CONTROL = "h-9 max-md:h-10";
const DIALOG_FOOTER = "[&_button]:max-md:min-h-10";

// Sends one account change. A network failure returns a message instead of
// throwing, so a dialog never stays stuck on its pending label.
async function sendAccountRequest(path: string, method: "POST" | "PATCH", fallback: string, body?: object): Promise<{ data: unknown; error?: string }> {
  try {
    const res = await fetch(`/api/admin/admins${path}`, {
      method,
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const data: unknown = await res.json().catch(() => null);
    return res.ok ? { data } : { data: null, error: apiErrorMessage(data, fallback) };
  } catch {
    return { data: null, error: "Could not reach the server. Please try again." };
  }
}

function DialogError({ children }: { children: string }) {
  return children ? <p className="text-sm text-destructive" role="alert">{children}</p> : null;
}

function CancelButton() {
  return <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>;
}

function StaffAccountFields({ value, onChange, disabled = false }: {
  value: AccountFields; onChange: (value: AccountFields) => void; disabled?: boolean;
}) {
  const id = useId();
  const personnel = value.accountType === "PERSONNEL";
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2" disabled={disabled}>
      <legend className="sr-only">Staff account settings</legend>
      <Field className="gap-1.5">
        <FieldLabel htmlFor={id + "-type"}>Account type</FieldLabel>
        <Select disabled={disabled} value={value.accountType} onValueChange={(accountType: AdminAccountType) => onChange({
          accountType, office: accountType === "SYSTEM_ADMIN" ? null : (value.office ?? "MEO"), isFocal: false,
        })}>
          <SelectTrigger id={id + "-type"} className="w-full data-[size=default]:h-9 max-md:data-[size=default]:h-10"><SelectValue /></SelectTrigger>
          <SelectContent><SelectGroup>
            <SelectItem value="PERSONNEL">Personnel</SelectItem>
            <SelectItem value="SYSTEM_ADMIN">System Administrator</SelectItem>
          </SelectGroup></SelectContent>
        </Select>
      </Field>
      <Field className="gap-1.5">
        <FieldLabel htmlFor={id + "-office"}>Office</FieldLabel>
        <Select disabled={disabled || !personnel} value={value.office ?? ""} onValueChange={(office: AdminOffice) => onChange({
          ...value, office, isFocal: office === "MDRRMO" && value.isFocal,
        })}>
          <SelectTrigger id={id + "-office"} className="w-full data-[size=default]:h-9 max-md:data-[size=default]:h-10"><SelectValue placeholder="" /></SelectTrigger>
          <SelectContent><SelectGroup>
            <SelectItem value="MEO">MEO</SelectItem>
            <SelectItem value="MDRRMO">MDRRMO</SelectItem>
          </SelectGroup></SelectContent>
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <label className="flex min-h-6 w-fit items-center gap-2 text-sm max-md:min-h-10" htmlFor={id + "-focal"}>
          <Checkbox id={id + "-focal"} aria-describedby={id + "-focal-hint"} checked={value.isFocal} disabled={disabled || !personnel || value.office !== "MDRRMO"}
            onCheckedChange={(checked) => onChange({ ...value, isFocal: checked === true })} />
          Focal responsibility
        </label>
        <p className="text-xs text-muted-foreground" id={id + "-focal-hint"}>Available to MDRRMO Personnel only.</p>
      </div>
    </fieldset>
  );
}

function formatCreatedDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function emptyDraft() {
  return { firstName: "", lastName: "", email: "", password: "", accountType: "PERSONNEL" as AdminAccountType, isFocal: false, office: "MEO" as AdminOffice | null };
}

function CreateAdminDialog({ onCreated }: { onCreated: (admin: AdminAccountRow) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function resetAndClose() {
    setDraft(emptyDraft());
    setError("");
    setOpen(false);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    const { data, error: failure } = await sendAccountRequest("", "POST", "Could not create admin account.", {
      firstName: draft.firstName,
      lastName: draft.lastName,
      email: draft.email,
      password: draft.password,
      accountType: draft.accountType, office: draft.office, isFocal: draft.isFocal,
    });
    if (failure) {
      setError(failure);
    } else {
      onCreated(data as AdminAccountRow);
      resetAndClose();
    }
    setSubmitting(false);
  }

  return (
    <Dialog onOpenChange={(next) => (next ? setOpen(true) : resetAndClose())} open={open}>
      <DialogTrigger asChild>
        <Button className="max-md:min-h-10" size="sm">
          <UserPlus /> Add Admin
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add administrator account</DialogTitle>
          <DialogDescription>Creates a login with a temporary password. Share it with the admin out of band.</DialogDescription>
        </DialogHeader>
        <form autoComplete="off" className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="admin-first-name">First name</FieldLabel>
              <Input autoComplete="off" className={CONTROL} id="admin-first-name" onChange={(e) => setDraft((d) => ({ ...d, firstName: e.target.value }))} required value={draft.firstName} />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="admin-last-name">Last name</FieldLabel>
              <Input autoComplete="off" className={CONTROL} id="admin-last-name" onChange={(e) => setDraft((d) => ({ ...d, lastName: e.target.value }))} required value={draft.lastName} />
            </Field>
          </div>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="admin-email">Email</FieldLabel>
            <Input autoComplete="off" className={CONTROL} id="admin-email" onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))} required type="email" value={draft.email} />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="admin-password">Temporary password</FieldLabel>
            <PasswordInput
              className={`${CONTROL} md:text-sm`}
              // new-password, not current: this creates another person's
              // credential, so saved logins must never fill it (IAN-29).
              autoComplete="new-password"
              id="admin-password"
              minLength={8}
              onChange={(e) => setDraft((d) => ({ ...d, password: e.target.value }))}
              required
              value={draft.password}
            />
          </Field>
          <StaffAccountFields value={draft} onChange={(fields) => setDraft((d) => ({ ...d, ...fields }))} />
          <DialogError>{error}</DialogError>
          <DialogFooter className={DIALOG_FOOTER}>
            <CancelButton />
            <Button disabled={submitting} type="submit">{submitting ? "Creating…" : "Create admin"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditAccountDialog({ admin, onUpdated }: { admin: AdminAccountRow; onUpdated: (admin: AdminAccountRow) => void }) {
  const saved: AccountFields = { accountType: admin.account_type, office: admin.office, isFocal: admin.is_focal };
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = fields.accountType !== saved.accountType || fields.office !== saved.office || fields.isFocal !== saved.isFocal;

  function handleOpenChange(next: boolean) {
    setFields(saved);
    setError("");
    setOpen(next);
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const { data, error: failure } = await sendAccountRequest(`/${admin.id}`, "PATCH", "Could not update this account.", fields);
    if (failure) {
      setError(failure);
    } else {
      onUpdated(data as AdminAccountRow);
      setOpen(false);
    }
    setSaving(false);
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Edit</Button></DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {admin.first_name} {admin.last_name}</DialogTitle>
          <DialogDescription>Saving a change signs them out of every existing session.</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={handleSave}>
          <StaffAccountFields value={fields} onChange={setFields} disabled={saving} />
          <DialogError>{error}</DialogError>
          <DialogFooter className={DIALOG_FOOTER}>
            <CancelButton />
            <Button disabled={!dirty || saving} type="submit">{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ admin }: { admin: AdminAccountRow }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  function resetAndClose() {
    setPassword("");
    setConfirmed(false);
    setError("");
    setDone(false);
    setOpen(false);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    const { error: failure } = await sendAccountRequest(`/${admin.id}/reset-password`, "POST", "Could not reset the password.", { newPassword: password });
    if (failure) {
      setError(failure);
    } else {
      setPassword("");
      setDone(true);
    }
    setSubmitting(false);
  }

  return (
    <Dialog onOpenChange={(next) => (next ? setOpen(true) : resetAndClose())} open={open}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Reset password
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset password for {admin.first_name} {admin.last_name}</DialogTitle>
          <DialogDescription>
            {done
              ? "Password reset. Share the new temporary password with them out of band — it won't be shown again."
              : "Sets a new temporary password and signs them out of every existing session."}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <DialogFooter className={DIALOG_FOOTER}><Button onClick={resetAndClose} type="button">Done</Button></DialogFooter>
        ) : (
          <form autoComplete="off" className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`reset-password-${admin.id}`}>New temporary password</FieldLabel>
              <PasswordInput
                className={`${CONTROL} md:text-sm`}
                autoComplete="new-password"
                id={`reset-password-${admin.id}`}
                minLength={8}
                onChange={(e) => setPassword(e.target.value)}
                required
                value={password}
              />
            </Field>
            <label className="flex min-h-6 items-center gap-2 text-sm max-md:min-h-10">
              <Checkbox checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />
              I understand this signs {admin.first_name} {admin.last_name} out everywhere.
            </label>
            <DialogError>{error}</DialogError>
            <DialogFooter className={DIALOG_FOOTER}>
              <CancelButton />
              <Button disabled={submitting || !confirmed} type="submit">{submitting ? "Resetting…" : "Reset password"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <Badge variant={active ? "outline" : "secondary"}>
      {active ? "Active" : "Deactivated"}
    </Badge>
  );
}

function DeactivateDialog({
  admin,
  onUpdated,
}: {
  admin: AdminAccountRow;
  onUpdated: (admin: AdminAccountRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function resetAndClose() {
    setConfirmed(false);
    setError("");
    setOpen(false);
  }

  async function handleConfirm() {
    setSubmitting(true);
    setError("");
    const { data, error: failure } = await sendAccountRequest(`/${admin.id}/deactivate`, "POST", "Could not deactivate this admin.");
    if (failure) {
      setError(failure);
    } else {
      onUpdated(data as AdminAccountRow);
      resetAndClose();
    }
    setSubmitting(false);
  }

  return (
    <Dialog onOpenChange={(next) => (next ? setOpen(true) : resetAndClose())} open={open}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Deactivate
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Deactivate {admin.first_name} {admin.last_name}?</DialogTitle>
          <DialogDescription>
            This immediately signs them out of every existing session and blocks login until reactivated.
          </DialogDescription>
        </DialogHeader>
        <label className="flex min-h-6 items-center gap-2 text-sm max-md:min-h-10">
          <Checkbox checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />
          I understand this signs {admin.first_name} {admin.last_name} out everywhere.
        </label>
        <DialogError>{error}</DialogError>
        <DialogFooter className={DIALOG_FOOTER}>
          <CancelButton />
          <Button disabled={submitting || !confirmed} onClick={handleConfirm} type="button" variant="destructive">
            {submitting ? "Deactivating…" : "Deactivate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReactivateButton({ admin, onUpdated }: { admin: AdminAccountRow; onUpdated: (admin: AdminAccountRow) => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleClick() {
    setSubmitting(true);
    setError("");
    const { data, error: failure } = await sendAccountRequest(`/${admin.id}/reactivate`, "POST", "Could not reactivate this admin.");
    if (failure) setError(failure);
    else onUpdated(data as AdminAccountRow);
    setSubmitting(false);
  }

  return (
    <div className="flex flex-col gap-1 whitespace-normal">
      <Button disabled={submitting} onClick={handleClick} size="sm" variant="outline">
        {submitting ? "Reactivating…" : "Reactivate"}
      </Button>
      <DialogError>{error}</DialogError>
    </div>
  );
}

// The row's actions. When an account is protected, the same buttons stay
// visible but disabled, with the reason written out next to them.
function AccountActions({ admin, isSelf, deactivateReason, onUpdated }: {
  admin: AdminAccountRow; isSelf: boolean; deactivateReason?: string; onUpdated: (admin: AdminAccountRow) => void;
}) {
  const reasonId = useId();
  return (
    <div className="flex flex-col gap-1 xl:items-end">
      <div className="flex flex-wrap items-start gap-1.5 xl:flex-nowrap [&_button]:max-xl:min-h-10">
        {isSelf
          ? <Button aria-describedby={reasonId} disabled size="sm" variant="outline">Edit</Button>
          : <EditAccountDialog admin={admin} onUpdated={onUpdated} />}
        {isSelf
          ? <Button asChild className="max-xl:min-h-10" size="sm" variant="outline"><Link href="/admin/account">Change password</Link></Button>
          : <ResetPasswordDialog admin={admin} />}
        {!admin.is_active
          ? <ReactivateButton admin={admin} onUpdated={onUpdated} />
          : deactivateReason
            ? <Button aria-describedby={reasonId} disabled size="sm" variant="outline">Deactivate</Button>
            : <DeactivateDialog admin={admin} onUpdated={onUpdated} />}
      </div>
      {deactivateReason && <p className="text-xs whitespace-normal text-muted-foreground xl:max-w-64 xl:text-right" id={reasonId}>{deactivateReason}</p>}
    </div>
  );
}

function AccountIdentity({ admin, isSelf }: { admin: AdminAccountRow; isSelf: boolean }) {
  return (
    <div className="min-w-0 wrap-anywhere whitespace-normal">
      <p className="font-medium">{admin.first_name} {admin.last_name}{isSelf && <span className="font-normal text-muted-foreground"> (you)</span>}</p>
      <p className="text-xs text-muted-foreground">{admin.email}</p>
    </div>
  );
}

const ACCOUNT_FILTERS = ["MEO \u00b7 Personnel", "MDRRMO \u00b7 Personnel", "Focal Personnel", "System Administrator"];
const NO_FILTERS = { search: "", account: "all", status: "all" };

function describe(admin: AdminAccountRow) {
  return staffDescription({ accountType: admin.account_type, isFocal: admin.is_focal, office: admin.office });
}

export function AdminManagementWorkspace({
  initialAdmins,
  currentAdminId,
}: {
  initialAdmins: AdminAccountRow[];
  currentAdminId?: number;
}) {
  const [admins, setAdmins] = useState(initialAdmins);
  const [filters, setFilters] = useState(NO_FILTERS);
  const activeSystemAdminCount = admins.filter((a) => a.account_type === "SYSTEM_ADMIN" && a.is_active).length;

  // The API returns every staff account at once, so filtering is local.
  const search = filters.search.trim().toLowerCase();
  const visible = admins.filter((a) =>
    `${a.first_name} ${a.last_name} ${a.email}`.toLowerCase().includes(search) &&
    (filters.account === "all" || describe(a) === filters.account) &&
    (filters.status === "all" || a.is_active === (filters.status === "active")));
  const filtered = search !== "" || filters.account !== "all" || filters.status !== "all";

  function handleCreated(created: AdminAccountRow) {
    setAdmins((prev) => [created, ...prev]);
    // A filter must not hide the account that was just created.
    setFilters(NO_FILTERS);
  }
  function handleUpdated(updated: AdminAccountRow) {
    setAdmins((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  }
  function deactivateDisabledReason(admin: AdminAccountRow): string | undefined {
    if (admin.id === currentAdminId) return OWN_ACCOUNT_REASON;
    if (admin.account_type === "SYSTEM_ADMIN" && admin.is_active && activeSystemAdminCount <= 1) {
      return "Cannot deactivate the last active System Administrator.";
    }
    return undefined;
  }

  const empty = filtered
    ? <EmptyState description="Try a different search or filter." icon={UsersIcon} title="No accounts match" />
    : <EmptyState icon={UsersIcon} title="No administrator accounts yet." />;
  const actions = (admin: AdminAccountRow) => (
    <AccountActions admin={admin} deactivateReason={deactivateDisabledReason(admin)} isSelf={admin.id === currentAdminId} onUpdated={handleUpdated} />
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Admin Management</h1>
          <p className="text-sm text-muted-foreground">Create and manage MEO, MDRRMO, and System Administrator accounts.</p>
        </div>
        <CreateAdminDialog onCreated={handleCreated} />
      </div>

      <section aria-label="Staff accounts" className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5 [&_[data-slot=select-trigger]]:max-md:min-h-10">
          <div className="relative w-full sm:max-w-72">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search staff" className="pl-8 max-md:h-10" onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Name or email" type="search" value={filters.search} />
          </div>
          <Select onValueChange={(account) => setFilters((f) => ({ ...f, account }))} value={filters.account}>
            <SelectTrigger aria-label="Filter by account"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All accounts</SelectItem>
              {ACCOUNT_FILTERS.map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
          <Select onValueChange={(status) => setFilters((f) => ({ ...f, status }))} value={filters.status}>
            <SelectTrigger aria-label="Filter by status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="deactivated">Deactivated</SelectItem>
            </SelectGroup></SelectContent>
          </Select>
          {filtered && <Button className="max-md:min-h-10" onClick={() => setFilters(NO_FILTERS)} variant="ghost">Reset filters</Button>}
        </div>

        <div className="hidden min-w-0 xl:block">
          <Table className="min-w-[56rem] [&_td]:px-2.5 [&_td]:py-2 [&_th]:h-9 [&_th]:px-2.5 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                {["Name", "Account type", "Office", "Focal", "Status", "Created"].map((label) => (
                  <TableHead className={TABLE_HEAD_CLASS} key={label}>{label}</TableHead>
                ))}
                <TableHead className={`${TABLE_HEAD_CLASS} text-right`}>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow className="hover:bg-transparent"><TableCell className="p-0 whitespace-normal" colSpan={7}>{empty}</TableCell></TableRow>
              ) : visible.map((admin) => (
                <TableRow className="hover:bg-muted/40" key={admin.id}>
                  <TableCell className="min-w-44"><AccountIdentity admin={admin} isSelf={admin.id === currentAdminId} /></TableCell>
                  <TableCell className="whitespace-normal">{admin.account_type === "SYSTEM_ADMIN" ? "System Administrator" : "Personnel"}</TableCell>
                  <TableCell>{admin.office ?? <None />}</TableCell>
                  <TableCell>{admin.is_focal ? "Yes" : <None />}</TableCell>
                  <TableCell><StatusBadge active={admin.is_active} /></TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{formatCreatedDate(admin.created_at)}</TableCell>
                  <TableCell>{actions(admin)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="divide-y divide-border xl:hidden">
          {visible.length === 0 ? empty : visible.map((admin) => (
            <article className="flex flex-col gap-2.5 px-4 py-3" key={admin.id}>
              <div className="flex items-start justify-between gap-2">
                <AccountIdentity admin={admin} isSelf={admin.id === currentAdminId} />
                <StatusBadge active={admin.is_active} />
              </div>
              <p className="text-xs text-muted-foreground">{describe(admin)} · Created {formatCreatedDate(admin.created_at)}</p>
              {actions(admin)}
            </article>
          ))}
        </div>

        <p aria-live="polite" className="flex min-h-11 items-center border-t border-border px-4 text-sm text-muted-foreground tabular-nums">
          {filtered ? `${visible.length} of ${admins.length} accounts` : `${admins.length} ${admins.length === 1 ? "account" : "accounts"}`}
        </p>
      </section>
    </div>
  );
}

function None() {
  return <span className="text-muted-foreground"><span aria-hidden="true">—</span><span className="sr-only">None</span></span>;
}
