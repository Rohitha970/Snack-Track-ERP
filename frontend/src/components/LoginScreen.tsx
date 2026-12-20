import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Factory, ShieldCheck, Smartphone, Wrench, FileSpreadsheet, Crown,
  ArrowRight, Lock, Mail, Eye, EyeOff, Sparkles, Boxes, TrendingUp,
  ClipboardCheck, CheckCircle2, ChevronLeft, UserRoundPlus, Clock,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  apiFetch,
  clearDemoExpiryAt,
  formatDemoHoursMinutes,
  getDemoRemainingSeconds,
  getDemoWorkspace,
  isDemoActive,
  setDemoExpiryAt,
  setDemoWorkspace,
} from "../api/client";

const DEMO_DEFAULT_ACCOUNTS: Record<string, string> = {
  owner: "owner@snacktrack.in",
  admin: "admin@snacktrack.in",
  salesman: "salesman.a@snacktrack.in",
  production_supervisor: "supervisor@snacktrack.in",
  auditor: "auditor@snacktrack.in",
};

const ROLE_OPTIONS = [
  { role: "Factory Owner", value: "owner", desc: "Executive overview, KPIs, alerts and analytics", icon: Crown, badge: "Executive", detail: "A complete view of factory performance and business health." },
  { role: "Administrator", value: "admin", desc: "Orders, GST invoices, dispatch and payments", icon: ShieldCheck, badge: "Billing desk", detail: "Manage customer orders, billing, dispatch and collections." },
  { role: "Salesman", value: "salesman", desc: "Field orders, customers and order status", icon: Smartphone, badge: "Field sales", detail: "Capture customer orders and follow their progress." },
  { role: "Production Supervisor", value: "production_supervisor", desc: "Purchases, BOM, production and wastage", icon: Wrench, badge: "Production", detail: "Track recipes, production runs, stock and wastage." },
  { role: "Accountant / Auditor", value: "auditor", desc: "Reports, stock ledger and audit records", icon: FileSpreadsheet, badge: "Read only", detail: "Review reports, ledgers and audit information." },
] as const;

export const LoginScreen: React.FC = () => {
  const { login, logout } = useAuth();
  const initialDemoActive = isDemoActive();
  const [selectedRole, setSelectedRole] = useState<(typeof ROLE_OPTIONS)[number]["value"] | null>(null);
  const [email, setEmail] = useState(initialDemoActive ? "owner@snacktrack.in" : "");
  const [password, setPassword] = useState(initialDemoActive ? "snack123" : "");
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [registrationName, setRegistrationName] = useState("");
  const [registrationEmail, setRegistrationEmail] = useState("");
  const [registrationPassword, setRegistrationPassword] = useState("");
  const [registrationConfirm, setRegistrationConfirm] = useState("");
  const [registrationSuccess, setRegistrationSuccess] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoActive, setDemoActive] = useState(initialDemoActive);
  const [demoExpiredNotice, setDemoExpiredNotice] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<Record<string, string>>(DEMO_DEFAULT_ACCOUNTS);
  const [demoPassword, setDemoPassword] = useState("snack123");
  const [demoRemaining, setDemoRemaining] = useState(() => (initialDemoActive ? getDemoRemainingSeconds() : 0));

  useEffect(() => {
    if (getDemoWorkspace() && getDemoRemainingSeconds() <= 0) {
      setDemoWorkspace(null);
      clearDemoExpiryAt();
      setDemoActive(false);
      setDemoExpiredNotice(true);
    }
  }, []);

  useEffect(() => {
    if (!demoActive) {
      setDemoRemaining(0);
      return;
    }
    const tick = () => {
      const rem = getDemoRemainingSeconds();
      setDemoRemaining(rem);
      if (rem <= 0) {
        setDemoWorkspace(null);
        clearDemoExpiryAt();
        setDemoActive(false);
        setDemoExpiredNotice(true);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [demoActive]);

  const leaveDemoMode = () => {
    setDemoWorkspace(null);
    clearDemoExpiryAt();
    setDemoActive(false);
    setDemoExpiredNotice(false);
    setEmail("");
    setPassword("");
    setSelectedRole(null);
    setError(null);
  };

  const startInteractiveDemo = async () => {
    setError(null);
    setDemoExpiredNotice(false);
    setSubmitting(true);
    try {
      const result = await apiFetch<{ workspace_token: string; expires_in_seconds: number; accounts: Record<string, string>; password: string }>("/demo/start", { method: "POST" });
      setDemoWorkspace(result.workspace_token);
      setDemoExpiryAt(result.expires_in_seconds ?? 7200);
      setDemoAccounts(result.accounts || DEMO_DEFAULT_ACCOUNTS);
      setDemoPassword(result.password || "snack123");
      setDemoRemaining(result.expires_in_seconds ?? 7200);
      setDemoActive(true);
      setSelectedRole("owner");
      setEmail(result.accounts.owner);
      setPassword(result.password);
    } catch (err: any) {
      setError(err.message || "Could not start the interactive demo.");
    } finally { setSubmitting(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedRole) { setError("Please select your role before signing in."); return; }
    setSubmitting(true);
    try {
      const authenticatedUser = await login(email.trim(), password);
      if (authenticatedUser.role !== selectedRole) {
        logout();
        setError("Access denied: your account does not belong to the selected role. Please select the correct role.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to sign in");
    } finally { setSubmitting(false); }
  };

  const handleRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setRegistrationSuccess("");
    if (registrationPassword !== registrationConfirm) { setError("Passwords do not match."); return; }
    setSubmitting(true);
    try {
      const result = await apiFetch<{ message: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: registrationName, email: registrationEmail, password: registrationPassword }),
      });
      setRegistrationSuccess(result.message);
      setRegistrationName(""); setRegistrationEmail(""); setRegistrationPassword(""); setRegistrationConfirm("");
      setRegistering(false);
    } catch (err: any) {
      setError(err.message || "Registration could not be submitted.");
    } finally { setSubmitting(false); }
  };

  const selected = ROLE_OPTIONS.find((role) => role.value === selectedRole);
  const inputClass = "w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-500/10";

  return (
    <div className="min-h-screen bg-[#f5f6f8] p-0 lg:p-4 xl:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-[1600px] overflow-hidden rounded-none border border-slate-200/70 bg-white shadow-2xl shadow-slate-900/10 lg:rounded-[28px]">
        {/* Brand / product story panel */}
        <section className="relative hidden w-[42%] flex-col justify-between overflow-hidden bg-[#101827] p-10 text-white lg:flex xl:p-14">
          <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 15% 15%, rgba(249,115,22,.38), transparent 30%), radial-gradient(circle at 90% 85%, rgba(234,88,12,.26), transparent 32%)" }} />
          <div className="absolute -right-24 top-1/3 h-80 w-80 rounded-full border border-orange-300/10" />
          <div className="absolute -right-12 top-[38%] h-56 w-56 rounded-full border border-orange-300/10" />
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .65 }} className="relative z-10">
            <div className="mb-12 inline-flex items-center gap-2 rounded-full border border-orange-300/20 bg-white/[0.07] px-4 py-2 text-xs font-semibold tracking-wide text-orange-200 backdrop-blur">
              <Factory className="h-4 w-4 text-orange-400" /> SOUTH INDIAN PACKAGED SNACKS ERP
            </div>
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 shadow-lg shadow-orange-950/40">
              <Boxes className="h-7 w-7 text-white" />
            </div>
            <h1 className="text-5xl font-black tracking-tight xl:text-6xl">SnackTrack<span className="text-orange-400">.</span></h1>
            <p className="mt-4 max-w-lg text-2xl font-semibold leading-snug text-orange-300">Smart Food Manufacturing Management System</p>
            <p className="mt-6 max-w-lg text-sm leading-7 text-slate-300">One connected workspace for every step — from field orders and GST billing to production, inventory, analytics and audit.</p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .2, duration: .6 }} className="relative z-10 my-12 rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-md">
            <div className="mb-5 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-[.18em] text-slate-300">Connected operations</span><span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300"><span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,.8)]" /> Unified workflow</span></div>
            <div className="grid grid-cols-3 gap-3">
              {[{ icon: Smartphone, title: "Sales", sub: "Orders" }, { icon: Factory, title: "Factory", sub: "Production" }, { icon: ClipboardCheck, title: "Audit", sub: "Reports" }].map((item, i) => <div key={item.title} className="relative rounded-xl border border-white/10 bg-slate-950/30 p-3 text-center">{i < 2 && <span className="absolute -right-3 top-1/2 z-10 h-px w-3 bg-orange-400/70" />}<item.icon className="mx-auto mb-2 h-5 w-5 text-orange-300" /><p className="text-xs font-bold">{item.title}</p><p className="mt-1 text-[10px] text-slate-400">{item.sub}</p></div>)}
            </div>
            <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4 text-xs text-slate-300"><TrendingUp className="h-4 w-4 text-orange-300" /> Every transaction. One source of truth.</div>
          </motion.div>
          <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-500"><span>SNACKTRACK FOODS PVT. LTD.</span><span className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" /> Secure role-based access</span></div>
        </section>

        {/* Authentication panel */}
        <main className="flex min-w-0 flex-1 items-center justify-center bg-[radial-gradient(circle_at_top_right,_#fff7ed_0,_#ffffff_38%,_#f8fafc_100%)] px-5 py-8 sm:px-10 lg:px-12 xl:px-20">
          <div className="w-full max-w-[760px]">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5 }}>
              <div className="mb-7 flex items-center justify-between lg:hidden"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-600 text-white"><Boxes className="h-6 w-6" /></div><div><p className="text-xl font-black text-slate-900">SnackTrack<span className="text-orange-600">.</span></p><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Manufacturing ERP</p></div></div><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-700">SECURE ACCESS</span></div>
              <div className="mb-7 flex items-center justify-between">
                <div><div className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-orange-600"><Sparkles className="h-4 w-4" /> Welcome to your workspace</div><h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{registering ? "Join the team" : "Sign in to SnackTrack"}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">{registering ? "Submit your details to request Salesman account access." : "Choose your workspace role and continue with your registered credentials."}</p></div>
                <div className="hidden h-14 w-14 items-center justify-center rounded-2xl border border-orange-100 bg-orange-50 text-orange-600 sm:flex"><Lock className="h-6 w-6" /></div>
              </div>

              <AnimatePresence mode="wait">
                {registering ? (
                  <motion.section key="register" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: .2 }} className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-900/[0.06] sm:p-8">
                    <div className="mb-6 flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-100 text-orange-700"><UserRoundPlus className="h-5 w-5" /></div><div><h3 className="font-bold text-slate-900">Salesman registration</h3><p className="text-xs text-slate-500">Your request will be reviewed before access is enabled.</p></div></div>
                    <form onSubmit={handleRegistration} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Full name</span><input required maxLength={120} autoComplete="name" value={registrationName} onChange={e => setRegistrationName(e.target.value)} className={inputClass} placeholder="Enter your full name" /></label>
                      <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Email address</span><input required type="email" maxLength={150} autoComplete="email" value={registrationEmail} onChange={e => setRegistrationEmail(e.target.value)} className={inputClass} placeholder="name@company.com" /></label>
                      <label><span className="mb-1.5 block text-xs font-semibold text-slate-700">Password</span><div className="relative"><input required type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} value={registrationPassword} onChange={e => setRegistrationPassword(e.target.value)} className={`${inputClass} pr-12`} placeholder="Create password" /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:bg-slate-100">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div><span className="mt-1.5 block text-[11px] text-slate-500">12+ characters with uppercase, lowercase, and a number.</span></label>
                      <label><span className="mb-1.5 block text-xs font-semibold text-slate-700">Confirm password</span><input required type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} value={registrationConfirm} onChange={e => setRegistrationConfirm(e.target.value)} className={inputClass} placeholder="Re-enter password" /></label>
                      <div className="sm:col-span-2"><button type="submit" disabled={submitting} className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-600/20 transition-all hover:-translate-y-0.5 hover:from-orange-700 hover:to-orange-600 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60">{submitting ? "Submitting request…" : "Submit registration request"}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></button></div>
                      <p className="sm:col-span-2 text-center text-xs text-slate-500">This creates a pending Salesman account request only.</p>
                    </form>
                  </motion.section>
                ) : (
                  <motion.section key="login" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: .2 }} className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xl shadow-slate-900/[0.06] sm:p-7 xl:p-8">
                    <div className="mb-5 rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="max-w-lg">
                          <p className="text-sm font-extrabold text-slate-900">Explore the live interactive demo</p>
                          <p className="mt-1 text-xs text-slate-600">Start a private temporary workspace. All five roles share its sample business data.</p>
                          <p className="mt-2 text-xs text-slate-700">
                            <strong>Demo Access:</strong> Your demo workspace remains active for 2 hours from the time you start the demo. After expiry, the workspace is automatically removed.
                          </p>
                        </div>
                        <button type="button" onClick={startInteractiveDemo} disabled={submitting} className="rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-orange-700 disabled:opacity-60">{submitting ? "Preparing…" : demoActive ? "Start a New Demo" : "Start Interactive Demo"}</button>
                      </div>
                      {demoExpiredNotice && !demoActive && (
                        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                          <strong>Previous demo expired:</strong> Your 2-hour demo workspace has expired and was automatically removed. Click <strong>Start Interactive Demo</strong> to launch a fresh workspace, or sign in with regular ERP credentials below.
                        </div>
                      )}
                      {demoActive && (() => {
                        const { hours, minutes } = formatDemoHoursMinutes(demoRemaining);
                        const warn = demoRemaining > 0 && demoRemaining <= 15 * 60;
                        return (
                          <div className="mt-3 rounded-xl bg-white/90 border border-orange-100 p-3 text-[11px] text-slate-600 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-bold text-emerald-700 flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5" />
                                Private demo workspace active · Remaining:{" "}
                                <span className={`font-mono ${warn ? "text-rose-700" : "text-emerald-800"}`}>
                                  {hours}h {minutes}m
                                </span>
                              </p>
                              <button
                                type="button"
                                onClick={leaveDemoMode}
                                className="text-[11px] font-semibold text-slate-500 hover:text-rose-700 underline"
                              >
                                Leave demo mode
                              </button>
                            </div>
                            <p>Password for all demo roles: <strong>{demoPassword}</strong> (click any role card below to autofill)</p>
                            <p>Owner: {demoAccounts.owner} · Admin: {demoAccounts.admin} · Salesman: {demoAccounts.salesman}</p>
                            <p>Production: {demoAccounts.production_supervisor} · Auditor: {demoAccounts.auditor}</p>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="mb-4 flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-[.15em] text-slate-500">01 <span className="mx-1 text-orange-500">/</span> Select your role</p><span className="text-[10px] font-semibold text-slate-400">5 ACCESS TYPES</span></div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {ROLE_OPTIONS.map((option) => {
                        const Icon = option.icon; const active = selectedRole === option.value;
                        return <motion.button key={option.value} type="button" onClick={() => {
                          setSelectedRole(option.value);
                          setError(null);
                          if (demoActive) {
                            setEmail(demoAccounts[option.value] || DEMO_DEFAULT_ACCOUNTS[option.value] || "");
                            setPassword(demoPassword);
                          }
                        }} aria-pressed={active} whileHover={{ y: -3 }} whileTap={{ scale: .98 }} transition={{ type: "spring", stiffness: 380, damping: 24 }} className={`group relative min-h-[142px] overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200 sm:p-4 ${active ? "border-orange-500 bg-gradient-to-br from-orange-50 to-white shadow-lg shadow-orange-500/10 ring-2 ring-orange-500/15" : "border-slate-200 bg-white hover:border-orange-300 hover:bg-orange-50/40 hover:shadow-md"}`}>
                          {active && <span className="absolute right-3 top-3"><CheckCircle2 className="h-4 w-4 text-orange-600" /></span>}
                          <span className={`mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${active ? "bg-orange-600 text-white shadow-md shadow-orange-600/20" : "bg-slate-100 text-slate-600 group-hover:bg-orange-100 group-hover:text-orange-700"}`}><Icon className="h-[18px] w-[18px]" /></span>
                          <span className="block pr-2 text-xs font-extrabold leading-snug text-slate-900 sm:text-[13px]">{option.role}</span>
                          <span className="mt-1.5 block text-[10px] leading-relaxed text-slate-500">{option.desc}</span>
                          <span className={`mt-3 inline-block rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wider ${active ? "bg-orange-100 text-orange-800" : "bg-slate-100 text-slate-500"}`}>{option.badge}</span>
                        </motion.button>;
                      })}
                    </div>

                    <AnimatePresence mode="wait">
                      {selected && <motion.div key={selected.value} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-4 overflow-hidden"><div className="flex items-center gap-2 rounded-xl border border-orange-100 bg-orange-50/70 px-3.5 py-3 text-xs text-orange-900"><CheckCircle2 className="h-4 w-4 shrink-0 text-orange-600" /><span><strong>{selected.role} workspace selected.</strong> {selected.detail}</span></div></motion.div>}
                    </AnimatePresence>

                    <div className="mb-4 mt-6 flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-[.15em] text-slate-500">02 <span className="mx-1 text-orange-500">/</span> Account credentials</p><span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700"><ShieldCheck className="h-3.5 w-3.5" /> Protected sign-in</span></div>
                    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label><span className="mb-1.5 block text-xs font-semibold text-slate-700">Email address</span><div className="relative"><Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className={`${inputClass} pl-10`} placeholder="Enter registered email" /></div></label>
                      <label><span className="mb-1.5 block text-xs font-semibold text-slate-700">Password</span><div className="relative"><Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type={showPassword ? "text" : "password"} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={`${inputClass} pl-10 pr-12`} placeholder="Enter your password" /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 transition hover:bg-slate-100">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></label>
                      <div className="sm:col-span-2"><button type="submit" disabled={submitting} className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 via-orange-600 to-amber-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-600/20 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-orange-600/25 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? "Authenticating…" : "Continue to workspace"}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></button></div>
                    </form>
                  </motion.section>
                )}
              </AnimatePresence>

              {error && <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-700"><span className="mt-0.5">!</span>{error}</motion.div>}
              {registrationSuccess && <div role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800"><CheckCircle2 className="h-4 w-4" />{registrationSuccess}</div>}

              <div className="mt-6 flex flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
                {registering ? <button type="button" onClick={() => { setRegistering(false); setError(null); }} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 transition hover:text-orange-700"><ChevronLeft className="h-4 w-4" /> Back to sign in</button> : <button type="button" onClick={() => { setRegistering(true); setError(null); setRegistrationSuccess(""); }} className="inline-flex items-center gap-2 text-sm font-bold text-orange-700 transition hover:text-orange-800"><UserRoundPlus className="h-4 w-4" /> Salesman? Request access</button>}
                <p className="text-[10px] font-medium text-slate-400">SnackTrack Foods Pvt. Ltd. <span className="mx-1">·</span> Role-based access</p>
              </div>
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  );
};
