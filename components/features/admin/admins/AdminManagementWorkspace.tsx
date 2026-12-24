"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import {
  KeyRoundIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RotateCcwIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  UserCheckIcon,
  UserPlus,
  UserXIcon,
  UsersIcon,
} from "lucide-react";
import { PasswordInput } from "@/components/features/auth/AuthFields";
import { Field, FieldLabel } from "@/components/ui/field";
import type { AdminAccountRow, AdminAccountType, AdminOffice } from "@/lib/types/admin-admins";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { Checkbox } from "@/components/ui/checkbox";
import { staffDescription } from "@/lib/utils/adminScope";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Hint } from "@/components/ui/tooltip";
import { EmptyState } from "../shared/EmptyState";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";

type AccountFields = { accountType: AdminAccountType; office: AdminOffice | null; isFocal: boolean };
type ActionKind = "edit" | "reset" | "deactivate" | "reactivate";
const OWN_ACCOUNT_REASON = "Another System Administrator must change your own account";
const CONTROL = "h-9 max-md:h-10";
const FOOTER_BUTTON = "max-md:min-h-10";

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

function FormError({ children }: { children: string }) {
  return children ? <p className="text-sm text-destructive" role="alert">{children}</p> : null;
}

function fullName(admin: AdminAccountRow) {
  return `${admin.first_name} ${admin.last_name}`;
}

function initials(admin: AdminAccountRow) {
  return `${admin.first_name.trim()[0] ?? ""}${admin.last_name.trim()[0] ?? ""}`.toUpperCase() || "?";
}

// The Work Orders drawer's frame: a bordered header, a scrolling body and a
// pinned footer, so a long form never pushes its buttons off screen.
function AccountDrawer({ open, onOpenChange, title, description, children, returnFocus }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; children: React.ReactNode; returnFocus?: () => void;
}) {
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent className="gap-0 bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-md" onCloseAutoFocus={returnFocus && ((e) => { e.preventDefault(); returnFocus(); })}>
        <SheetHeader className="gap-1 border-b border-border px-5 py-4 pr-12">
          <SheetTitle className="text-base font-semibold wrap-anywhere">{title}</SheetTitle>
          <SheetDescription className="text-xs">{description}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

function DrawerForm({ children, footer, onSubmit }: { children: React.ReactNode; footer: React.ReactNode; onSubmit: (e: React.FormEvent<HTMLFormElement>) => void }) {
  return (
    <form autoComplete="off" className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">{children}</div>
      <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
    </form>
  );
}

function DrawerCancel() {
  return <SheetClose asChild><Button className={FOOTER_BUTTON} type="button" variant="outline">Cancel</Button></SheetClose>;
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

function CreateAdminDrawer({ onCreated }: { onCreated: (admin: AdminAccountRow) => void }) {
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
    <>
      <Button className="max-md:min-h-10" onClick={() => setOpen(true)} size="sm">
        <UserPlus /> Add Admin
      </Button>
      <AccountDrawer
        description="Creates a login with a temporary password. Share it with the admin out of band."
        onOpenChange={(next) => (next ? setOpen(true) : resetAndClose())}
        open={open}
        title="Add administrator account"
      >
        <DrawerForm
          footer={<>
            <DrawerCancel />
            <Button className={FOOTER_BUTTON} disabled={submitting} type="submit">{submitting ? "Creating…" : "Create admin"}</Button>
          </>}
          onSubmit={handleSubmit}
        >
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
          <div className="border-t border-border pt-4">
            <StaffAccountFields value={draft} onChange={(fields) => setDraft((d) => ({ ...d, ...fields }))} />
          </div>
          <FormError>{error}</FormError>
        </DrawerForm>
      </AccountDrawer>
    </>
  );
}

interface ActionProps { admin: AdminAccountRow; open: boolean; onClose: () => void; onUpdated: (admin: AdminAccountRow) => void; returnFocus: () => void }

function EditAccountDrawer({ admin, open, onClose, onUpdated, returnFocus }: ActionProps) {
  const saved: AccountFields = { accountType: admin.account_type, office: admin.office, isFocal: admin.is_focal };
  const [fields, setFields] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = fields.accountType !== saved.accountType || fields.office !== saved.office || fields.isFocal !== saved.isFocal;

  function close() {
    setFields(saved);
    setError("");
    onClose();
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
      onClose();
    }
    setSaving(false);
  }

  return (
    <AccountDrawer description="Saving a change signs them out of every existing session." onOpenChange={(next) => !next && close()} open={open} returnFocus={returnFocus} title={`Edit ${fullName(admin)}`}>
      <DrawerForm
        footer={<>
          <DrawerCancel />
          <Button className={FOOTER_BUTTON} disabled={!dirty || saving} type="submit">{saving ? "Saving…" : "Save"}</Button>
        </>}
        onSubmit={handleSave}
      >
        <p className="text-sm wrap-anywhere text-muted-foreground">{admin.email}</p>
        <StaffAccountFields value={fields} onChange={setFields} disabled={saving} />
        <FormError>{error}</FormError>
      </DrawerForm>
    </AccountDrawer>
  );
}

function ResetPasswordDrawer({ admin, open, onClose, returnFocus }: ActionProps) {
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  function close() {
    setPassword("");
    setConfirmed(false);
    setError("");
    setDone(false);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (done) return close();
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
    <AccountDrawer
      description={done
        ? "Password reset. Share the new temporary password with them out of band — it won't be shown again."
        : "Sets a new temporary password and signs them out of every existing session."}
      onOpenChange={(next) => !next && close()}
      open={open}
      returnFocus={returnFocus}
      title={`Reset password for ${fullName(admin)}`}
    >
      <DrawerForm
        footer={done
          ? <Button className={FOOTER_BUTTON} type="submit">Done</Button>
          : <>
            <DrawerCancel />
            <Button className={FOOTER_BUTTON} disabled={submitting || !confirmed} type="submit">{submitting ? "Resetting…" : "Reset password"}</Button>
          </>}
        onSubmit={handleSubmit}
      >
        <p className="text-sm wrap-anywhere text-muted-foreground">{admin.email}</p>
        {!done && <>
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
          <label className="flex min-h-6 items-start gap-2 text-sm max-md:min-h-10">
            <Checkbox checked={confirmed} className="mt-0.5" onCheckedChange={(checked) => setConfirmed(checked === true)} />
            I understand this signs {fullName(admin)} out everywhere.
          </label>
        </>}
        <FormError>{error}</FormError>
      </DrawerForm>
    </AccountDrawer>
  );
}

// Deactivating and reactivating both change who can sign in, so each asks first.
function StatusChangeDialog({ admin, open, onClose, onUpdated, returnFocus, deactivate }: ActionProps & { deactivate: boolean }) {
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const name = fullName(admin);

  function close() {
    setConfirmed(false);
    setError("");
    onClose();
  }

  async function handleConfirm() {
    setSubmitting(true);
    setError("");
    const { data, error: failure } = deactivate
      ? await sendAccountRequest(`/${admin.id}/deactivate`, "POST", "Could not deactivate this admin.")
      : await sendAccountRequest(`/${admin.id}/reactivate`, "POST", "Could not reactivate this admin.");
    if (failure) {
      setError(failure);
    } else {
      onUpdated(data as AdminAccountRow);
      close();
    }
    setSubmitting(false);
  }

  return (
    <Dialog onOpenChange={(next) => !next && close()} open={open}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={(e) => { e.preventDefault(); returnFocus(); }}>
        <DialogHeader>
          <DialogTitle>{deactivate ? `Deactivate ${name}?` : `Reactivate ${name}?`}</DialogTitle>
          <DialogDescription>
            {deactivate
              ? "This immediately signs them out of every existing session and blocks login until reactivated."
              : "They can sign in again with their current password and regain their account type and office access."}
          </DialogDescription>
        </DialogHeader>
        {deactivate && (
          <label className="flex min-h-6 items-center gap-2 text-sm max-md:min-h-10">
            <Checkbox checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />
            I understand this signs {name} out everywhere.
          </label>
        )}
        <FormError>{error}</FormError>
        <DialogFooter className="[&_button]:max-md:min-h-10">
          <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          {deactivate
            ? <Button disabled={submitting || !confirmed} onClick={handleConfirm} type="button" variant="destructive">{submitting ? "Deactivating…" : "Deactivate"}</Button>
            : <Button disabled={submitting} onClick={handleConfirm} type="button">{submitting ? "Reactivating…" : "Reactivate"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return active ? (
    <Badge className="border-transparent bg-status-resolved-tint text-status-resolved-ink" variant="outline">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />Active
    </Badge>
  ) : (
    <Badge className="border-border bg-muted text-muted-foreground" variant="outline">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current opacity-60" />Deactivated
    </Badge>
  );
}

// One menu per row. A protected action stays listed but disabled, and the
// reason is written at the foot of the menu so nothing vanishes unexplained.
function AccountActions({ admin, isSelf, deactivateReason, onAction }: {
  admin: AdminAccountRow; isSelf: boolean; deactivateReason?: string; onAction: (kind: ActionKind, admin: AdminAccountRow, trigger: HTMLElement | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const reason = isSelf ? OWN_ACCOUNT_REASON : deactivateReason;
  const label = `Actions for ${fullName(admin)}`;
  return (
    <DropdownMenu modal={false}>
      <Hint label="Account actions">
        <DropdownMenuTrigger asChild>
          <Button aria-label={label} ref={trigger} className="size-8 text-muted-foreground hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground max-md:size-10" size="icon" variant="ghost">
            <MoreHorizontalIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">{admin.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={isSelf} onSelect={() => onAction("edit", admin, trigger.current)}>
          <PencilIcon aria-hidden="true" /> Edit account
        </DropdownMenuItem>
        {isSelf ? (
          <DropdownMenuItem asChild>
            <Link href="/admin/account"><KeyRoundIcon aria-hidden="true" /> Change password</Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onAction("reset", admin, trigger.current)}>
            <KeyRoundIcon aria-hidden="true" /> Reset password
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {admin.is_active ? (
          <DropdownMenuItem disabled={Boolean(deactivateReason)} onSelect={() => onAction("deactivate", admin, trigger.current)} variant="destructive">
            <UserXIcon aria-hidden="true" /> Deactivate account
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onAction("reactivate", admin, trigger.current)}>
            <UserCheckIcon aria-hidden="true" /> Reactivate account
          </DropdownMenuItem>
        )}
        {reason && <p className="px-1.5 pt-1.5 pb-1 text-xs text-muted-foreground">{reason}</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccountIdentity({ admin, isSelf }: { admin: AdminAccountRow; isSelf: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar className="size-8 shrink-0">
        <AvatarFallback className={`text-[11px] font-semibold ${admin.is_active ? "bg-[var(--brand-subtle)] text-primary" : "bg-muted text-muted-foreground"}`}>
          {initials(admin)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 whitespace-normal">
        <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] font-medium wrap-anywhere">
          {fullName(admin)}
          {isSelf && <span className="rounded border border-border px-1 text-[10px] font-medium text-muted-foreground">You</span>}
        </p>
        <p className="text-xs wrap-anywhere text-muted-foreground">{admin.email}</p>
      </div>
    </div>
  );
}

const ACCOUNT_FILTERS = ["MEO Personnel", "MDRRMO Personnel", "Focal Personnel", "System Administrator"];
const NO_FILTERS = { search: "", account: "all", status: "all" };

function describe(admin: AdminAccountRow) {
  return staffDescription({ accountType: admin.account_type, isFocal: admin.is_focal, office: admin.office });
}

function FiltersPopover({ filters, activeCount, onChange }: {
  filters: typeof NO_FILTERS; activeCount: number; onChange: (patch: Partial<typeof NO_FILTERS>) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button className="h-8 gap-1.5 bg-card px-2.5 text-[13px] max-md:h-10" size="sm" variant="outline">
          <SlidersHorizontalIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
          Filters
          {activeCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand-subtle)] px-1 font-mono text-[10px] font-semibold text-primary">{activeCount}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3">
        <div className="space-y-1.5">
          <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">Account type</p>
          <Select onValueChange={(account) => onChange({ account })} value={filters.account}>
            <SelectTrigger aria-label="Filter by account" className="w-full bg-card" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All accounts</SelectItem>
              {ACCOUNT_FILTERS.map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">Status</p>
          <Select onValueChange={(status) => onChange({ status })} value={filters.status}>
            <SelectTrigger aria-label="Filter by status" className="w-full bg-card" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="deactivated">Deactivated</SelectItem>
            </SelectGroup></SelectContent>
          </Select>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const CENTER = "text-center";

export function AdminManagementWorkspace({
  initialAdmins,
  currentAdminId,
}: {
  initialAdmins: AdminAccountRow[];
  currentAdminId?: number;
}) {
  const [admins, setAdmins] = useState(initialAdmins);
  const [filters, setFilters] = useState(NO_FILTERS);
  // opener: the menu item that opened a drawer is gone once it closes, so focus goes back to the row's menu button.
  const [action, setAction] = useState<{ kind: ActionKind; admin: AdminAccountRow; opener: HTMLElement | null } | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const activeSystemAdminCount = admins.filter((a) => a.account_type === "SYSTEM_ADMIN" && a.is_active).length;

  // The API returns every staff account at once, so filtering is local.
  const search = filters.search.trim().toLowerCase();
  const visible = admins.filter((a) =>
    `${a.first_name} ${a.last_name} ${a.email}`.toLowerCase().includes(search) &&
    (filters.account === "all" || describe(a) === filters.account) &&
    (filters.status === "all" || a.is_active === (filters.status === "active")));
  const activeFilterCount = Number(filters.account !== "all") + Number(filters.status !== "all");
  const filtered = search !== "" || activeFilterCount > 0;

  function handleCreated(created: AdminAccountRow) {
    setAdmins((prev) => [created, ...prev]);
    // A filter must not hide the account that was just created.
    setFilters(NO_FILTERS);
  }
  function handleUpdated(updated: AdminAccountRow) {
    setAdmins((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  }
  function openAction(kind: ActionKind, admin: AdminAccountRow, trigger: HTMLElement | null) {
    setAction({ kind, admin, opener: trigger });
    setActionOpen(true);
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
    <AccountActions admin={admin} deactivateReason={deactivateDisabledReason(admin)} isSelf={admin.id === currentAdminId} onAction={openAction} />
  );
  const actionKey = action && `${action.kind}-${action.admin.id}`;
  const actionProps = action && { admin: action.admin, onClose: () => setActionOpen(false), onUpdated: handleUpdated, open: actionOpen, returnFocus: () => action.opener?.focus() };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Admin Management</h1>
        <CreateAdminDrawer onCreated={handleCreated} />
      </div>

      <section aria-label="Staff accounts" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <div className="relative w-full max-w-[340px] min-w-40 flex-1 max-md:max-w-none max-md:basis-full">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search staff" className="h-10 bg-card pl-8 text-[13px] md:h-8" onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Name or email" type="search" value={filters.search} />
          </div>
          <FiltersPopover activeCount={activeFilterCount} filters={filters} onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))} />
          {filtered && (
            <Button className="h-10 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground md:h-8" onClick={() => setFilters(NO_FILTERS)} size="sm" variant="ghost">
              <RotateCcwIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              Reset filters
            </Button>
          )}
        </div>

        <div className="hidden min-w-0 lg:block">
          <Table className="table-fixed [&_td]:px-3 [&_td]:py-2.5 [&_th]:h-9 [&_th]:px-3 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-3">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead className={`${TABLE_HEAD_CLASS} w-[34%]`}>Staff</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} ${CENTER} w-[17%]`}>Account type</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} ${CENTER} w-[10%]`}>Office</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} ${CENTER} w-[9%]`}>Focal</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} ${CENTER} w-[13%]`}>Status</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-[11%]`}>Created</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-14`}><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow className="hover:bg-transparent"><TableCell className="p-0 whitespace-normal" colSpan={7}>{empty}</TableCell></TableRow>
              ) : visible.map((admin) => (
                <TableRow className={admin.is_active ? "hover:bg-muted/40" : "text-muted-foreground hover:bg-muted/40"} key={admin.id}>
                  <TableCell><AccountIdentity admin={admin} isSelf={admin.id === currentAdminId} /></TableCell>
                  <TableCell className={`${CENTER} text-[13px] whitespace-normal`}>{admin.account_type === "SYSTEM_ADMIN" ? "System Administrator" : "Personnel"}</TableCell>
                  <TableCell className={`${CENTER} text-[13px]`}>{admin.office ?? <None />}</TableCell>
                  <TableCell className={`${CENTER} text-[13px]`}>{admin.is_focal ? "Yes" : <None />}</TableCell>
                  <TableCell className={CENTER}><StatusBadge active={admin.is_active} /></TableCell>
                  <TableCell className="text-[13px] text-muted-foreground tabular-nums">{formatCreatedDate(admin.created_at)}</TableCell>
                  <TableCell className="text-right">{actions(admin)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="divide-y divide-border lg:hidden">
          {visible.length === 0 ? empty : visible.map((admin) => (
            <article className="flex items-start gap-2 px-4 py-3" key={admin.id}>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <AccountIdentity admin={admin} isSelf={admin.id === currentAdminId} />
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-10.5 text-xs text-muted-foreground">
                  <StatusBadge active={admin.is_active} />
                  <span>{describe(admin)}</span>
                  <span className="tabular-nums">Created {formatCreatedDate(admin.created_at)}</span>
                </div>
              </div>
              {actions(admin)}
            </article>
          ))}
        </div>

        <p aria-live="polite" className="flex min-h-11 items-center border-t border-border bg-muted/50 px-4 text-xs text-muted-foreground">
          {filtered
            ? <span><span className="font-mono text-foreground tabular-nums">{visible.length}</span> of <span className="font-mono text-foreground tabular-nums">{admins.length}</span> accounts</span>
            : <span><span className="font-mono text-foreground tabular-nums">{admins.length}</span> {admins.length === 1 ? "account" : "accounts"}</span>}
        </p>
      </section>

      {action && actionProps && (
        action.kind === "edit" ? <EditAccountDrawer key={actionKey} {...actionProps} />
          : action.kind === "reset" ? <ResetPasswordDrawer key={actionKey} {...actionProps} />
            : <StatusChangeDialog key={actionKey} {...actionProps} deactivate={action.kind === "deactivate"} />
      )}
    </div>
  );
}

function None() {
  return <span className="text-muted-foreground"><span aria-hidden="true">—</span><span className="sr-only">None</span></span>;
}
