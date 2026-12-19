import React, { useCallback, useEffect, useState } from "react";
import { Check, CirclePlus, KeyRound, Pencil, RefreshCw, ShieldCheck, UserRoundCheck, UserRoundX, Users, X } from "lucide-react";
import { apiFetch } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { User, UserRole } from "../types";

type ManagedRole = Exclude<UserRole, "owner">;
type UserForm = { name: string; email: string; role: ManagedRole; phone: string; territory: string };
const EMPTY_FORM: UserForm = { name: "", email: "", role: "admin", phone: "", territory: "" };
const ROLES: Array<{ value: ManagedRole; label: string }> = [
  { value: "admin", label: "Administrator" },
  { value: "salesman", label: "Salesman" },
  { value: "production_supervisor", label: "Production Supervisor" },
  { value: "auditor", label: "Auditor" },
];

const inputClass = "w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20";
const validPassword = (value: string) => value.length >= 12 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);

export const UserManagement: React.FC<{ refreshTrigger?: number }> = ({ refreshTrigger = 0 }) => {
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);
  const [password, setPassword] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch<{ users: User[] }>("/auth/users");
      setUsers(result.users);
      setError("");
    } catch (err: any) {
      setError(err.message || "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadUsers(); }, [loadUsers, refreshTrigger]);

  const startCreate = () => {
    setError(""); setNotice(""); setForm(EMPTY_FORM); setPassword(""); setCreating(true);
  };
  const closeForm = () => { setCreating(false); setEditing(null); setResetting(null); setPassword(""); };

  const saveUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validPassword(password)) {
      setError("Use at least 12 characters with uppercase, lowercase, and a number."); return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      if (creating) {
        await apiFetch("/auth/users", { method: "POST", body: JSON.stringify({ ...form, password }) });
        setNotice("Account created. Share the initial password with the user through a secure channel.");
      } else if (editing) {
        await apiFetch(`/auth/users/${editing.id}`, { method: "PATCH", body: JSON.stringify(form) });
        setNotice("User details updated.");
      }
      closeForm(); await loadUsers();
    } catch (err: any) {
      setError(err.message || "Could not save the user.");
    } finally { setSaving(false); }
  };

  const saveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await apiFetch(`/auth/users/${editing.id}`, { method: "PATCH", body: JSON.stringify(form) });
      closeForm(); setNotice("User details updated."); await loadUsers();
    } catch (err: any) { setError(err.message || "Could not update the user."); }
    finally { setSaving(false); }
  };

  const setActive = async (person: User) => {
    setError(""); setNotice("");
    try {
      await apiFetch(`/auth/users/${person.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !person.is_active }) });
      setNotice(person.is_active ? "Account deactivated; existing sessions have been revoked." : "Account activated.");
      await loadUsers();
    } catch (err: any) { setError(err.message || "Could not change account status."); }
  };

  const decideRegistration = async (person: User, action: "approve" | "reject") => {
    setError(""); setNotice("");
    try {
      await apiFetch(`/auth/users/${person.id}/approval`, { method: "POST", body: JSON.stringify({ action }) });
      setNotice(action === "approve" ? `${person.name} can now sign in.` : `Registration for ${person.name} was rejected.`);
      await loadUsers();
    } catch (err: any) { setError(err.message || "Could not update the registration."); }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resetting) return;
    if (!validPassword(password)) { setError("Use at least 12 characters with uppercase, lowercase, and a number."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      await apiFetch(`/auth/users/${resetting.id}/password`, { method: "POST", body: JSON.stringify({ password }) });
      setNotice(`Password reset for ${resetting.name}. Share it through a secure channel.`);
      closeForm(); await loadUsers();
    } catch (err: any) { setError(err.message || "Could not reset the password."); }
    finally { setSaving(false); }
  };

  const beginEdit = (person: User) => {
    setError(""); setNotice(""); setForm({ name: person.name, email: person.email, role: person.role as ManagedRole, phone: person.phone || "", territory: person.territory || "" }); setEditing(person);
  };

  const statusLabel = (person: User) => person.approval_status === "pending" ? "Pending approval" : person.approval_status === "rejected" ? "Rejected" : person.is_active ? "Active" : "Disabled";
  const statusStyle = (person: User) => person.approval_status === "pending" ? "bg-amber-50 text-amber-800" : person.approval_status === "rejected" || !person.is_active ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700";

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-700">Access & accounts</p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">{isOwner ? "User Management" : "Salesman Approvals"}</h1>
          <p className="mt-1 text-sm text-slate-500">{isOwner ? "Manage team accounts, access, and sign-in credentials." : "Review Salesman registrations waiting for approval."}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void loadUsers()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw className="h-4 w-4" />Refresh</button>
          {isOwner && <button onClick={startCreate} className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-700"><CirclePlus className="h-4 w-4" />Create account</button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</div>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="rounded-xl bg-orange-50 p-2 text-orange-700"><Users className="h-5 w-5" /></div>
          <div><h2 className="font-bold text-slate-900">{isOwner ? "Team accounts" : "Pending Salesman registrations"}</h2><p className="text-xs text-slate-500">{loading ? "Loading accounts…" : `${users.length} ${users.length === 1 ? "account" : "accounts"}`}</p></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Name / Email</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Territory</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && users.map((person) => {
                const isPending = person.approval_status === "pending";
                const isRejected = person.approval_status === "rejected";
                const protectedOwner = person.role === "owner";
                return <tr key={person.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4"><div className="font-semibold text-slate-900">{person.name}</div><div className="mt-0.5 text-xs text-slate-500">{person.email}</div></td>
                  <td className="px-5 py-4"><span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{person.role.replace(/_/g, " ")}</span></td>
                  <td className="px-5 py-4 text-slate-600">{person.territory || "—"}</td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyle(person)}`}>{statusLabel(person)}</span></td>
                  <td className="px-5 py-4"><div className="flex justify-end gap-2">
                    {isPending && <><button onClick={() => void decideRegistration(person, "approve")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"><Check className="h-3.5 w-3.5" />Approve</button>{isOwner && <button onClick={() => void decideRegistration(person, "reject")} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"><X className="h-3.5 w-3.5" />Reject</button>}</>}
                    {isOwner && isRejected && <button onClick={() => void decideRegistration(person, "approve")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"><UserRoundCheck className="h-3.5 w-3.5" />Approve</button>}
                    {isOwner && !protectedOwner && person.approval_status === "approved" && <>
                      <button title="Edit user" onClick={() => beginEdit(person)} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
                      <button title="Reset password" onClick={() => { setError(""); setPassword(""); setResetting(person); }} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"><KeyRound className="h-4 w-4" /></button>
                      <button title={person.is_active ? "Deactivate account" : "Activate account"} onClick={() => void setActive(person)} className={`rounded-lg border p-2 ${person.is_active ? "border-rose-200 text-rose-700 hover:bg-rose-50" : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"}`}>{person.is_active ? <UserRoundX className="h-4 w-4" /> : <UserRoundCheck className="h-4 w-4" />}</button>
                    </>}
                  </div></td>
                </tr>;
              })}
              {!loading && users.length === 0 && <tr><td colSpan={5} className="px-5 py-14 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-semibold text-slate-700">{isOwner ? "No user accounts found." : "No registrations are waiting for review."}</p><p className="mt-1 text-xs text-slate-500">{isOwner ? "Create an account or invite Salesmen to register." : "New Salesman registrations will appear here."}</p></td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {(creating || editing) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
        <form onSubmit={creating ? saveUser : saveDetails} className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
          <div><h2 className="text-xl font-bold text-slate-900">{creating ? "Create account" : "Edit account"}</h2><p className="mt-1 text-sm text-slate-500">Owner accounts cannot be created or modified here.</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">Full name<input required maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={`${inputClass} mt-1.5`} /></label>
            <label className="text-xs font-semibold text-slate-600">Email<input required type="email" maxLength={150} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={`${inputClass} mt-1.5`} /></label>
            <label className="text-xs font-semibold text-slate-600">Role<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as ManagedRole })} className={`${inputClass} mt-1.5`}>{ROLES.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">Phone (optional)<input maxLength={30} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className={`${inputClass} mt-1.5`} /></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Territory / department (optional)<input maxLength={100} value={form.territory} onChange={e => setForm({ ...form, territory: e.target.value })} className={`${inputClass} mt-1.5`} /></label>
            {creating && <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Initial password<input required type="password" minLength={12} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} className={`${inputClass} mt-1.5`} /><span className="mt-1 block font-normal text-slate-500">At least 12 characters with uppercase, lowercase, and a number. Share it privately.</span></label>}
          </div>
          {error && <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" onClick={closeForm} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button><button disabled={saving} className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : creating ? "Create account" : "Save changes"}</button></div>
        </form>
      </div>}

      {resetting && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
        <form onSubmit={savePassword} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
          <div><h2 className="text-xl font-bold text-slate-900">Reset password</h2><p className="mt-1 text-sm text-slate-500">For {resetting.name} ({resetting.email}). Existing sessions will be revoked.</p></div>
          <label className="block text-xs font-semibold text-slate-600">New password<input autoFocus required type="password" minLength={12} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} className={`${inputClass} mt-1.5`} /><span className="mt-1 block font-normal text-slate-500">12+ characters with uppercase, lowercase, and a number.</span></label>
          {error && <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" onClick={closeForm} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button><button disabled={saving} className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Resetting…" : "Reset password"}</button></div>
        </form>
      </div>}
    </div>
  );
};
