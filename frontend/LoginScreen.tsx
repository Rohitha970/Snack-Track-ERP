import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  Factory,
  ShieldCheck,
  Smartphone,
  Wrench,
  FileSpreadsheet,
  Crown,
  ArrowRight,
  Lock,
  Mail,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../api/client";

const DEMO_ACCOUNTS = [
  {
    role: "Factory Owner",
    email: "owner@snacktrack.in",
    desc: "Summary KPIs, variance alerts, cost/packet & dues",
    icon: Crown,
    badge: "Executive",
    color: "from-amber-500 to-orange-600",
  },
  {
    role: "Administrator",
    email: "admin@snacktrack.in",
    desc: "Verify orders, GST invoices, dispatch & payments",
    icon: ShieldCheck,
    badge: "Billing Desk",
    color: "from-orange-600 to-rose-600",
  },
  {
    role: "Salesman A (TN)",
    email: "salesman.a@snacktrack.in",
    desc: "Mobile field orders, offline queue & status",
    icon: Smartphone,
    badge: "Mobile Field",
    color: "from-sky-500 to-indigo-600",
  },
  {
    role: "Salesman B (KA)",
    email: "salesman.b@snacktrack.in",
    desc: "Distributor B (Karnataka) inter-state orders",
    icon: Smartphone,
    badge: "Mobile Field",
    color: "from-indigo-500 to-violet-600",
  },
  {
    role: "Production Supervisor",
    email: "supervisor@snacktrack.in",
    desc: "Purchases, BOM runs, output, wastage & overheads",
    icon: Wrench,
    badge: "Floor Tablet",
    color: "from-emerald-500 to-teal-600",
  },
  {
    role: "Accountant / Auditor",
    email: "auditor@snacktrack.in",
    desc: "Read-only GSTR-1/3B, stock ledger, audit & exports",
    icon: FileSpreadsheet,
    badge: "Read-Only",
    color: "from-slate-600 to-slate-800",
  },
];

export const LoginScreen: React.FC = () => {
  const { login } = useAuth();
  const demoMode = import.meta.env.DEV;
  const [email, setEmail] = useState(demoMode ? "owner@snacktrack.in" : "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [registrationName, setRegistrationName] = useState("");
  const [registrationEmail, setRegistrationEmail] = useState("");
  const [registrationPassword, setRegistrationPassword] = useState("");
  const [registrationConfirm, setRegistrationConfirm] = useState("");
  const [registrationSuccess, setRegistrationSuccess] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err.message || "Failed to sign in");
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("snack123");
    setError(null);
    setSubmitting(true);
    try {
      await login(demoEmail, "snack123");
    } catch (err: any) {
      setError(err.message || "Quick sign-in failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRegistrationSuccess("");
    if (registrationPassword !== registrationConfirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiFetch<{ message: string }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: registrationName, email: registrationEmail, password: registrationPassword }),
      });
      setRegistrationSuccess(result.message);
      setRegistrationName("");
      setRegistrationEmail("");
      setRegistrationPassword("");
      setRegistrationConfirm("");
      setRegistering(false);
    } catch (err: any) {
      setError(err.message || "Registration could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex flex-col lg:flex-row">
      {/* Left Hero Panel */}
      <div className="lg:w-5/12 bg-gradient-to-br from-slate-900 via-slate-900 to-orange-950 text-white p-8 lg:p-12 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-orange-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 bottom-12 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="relative z-10"
        >
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-orange-200 mb-6">
            <Factory className="w-4 h-4 text-orange-400" />
            South Indian Packaged Snacks ERP
          </div>

          <h1 className="text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight">
            SnackTrack
            <span className="block text-orange-400 text-xl lg:text-2xl font-semibold mt-1">
              Smart Food Manufacturing Management System
            </span>
          </h1>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-md">
            Every transaction entered once at its source — linking field salesman orders, GST billing,
            BOM recipe production runs, planned-vs-actual variance alerts, cost-per-packet analytics,
            and monthly auditor reports.
          </p>
        </motion.div>

        {demoMode && <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.25, duration: 0.5 }}
          className="relative z-10 mt-10 space-y-3 text-xs text-slate-300"
        >
          <div className="p-4 rounded-xl bg-white/5 border border-white/10">
            <p className="font-semibold text-white mb-1">NIT Trichy Benchmark Ready</p>
            <p>
              Pre-seeded with Tamil Nadu factory GSTIN (33AABCS1429B1Z5), Murukku 200 g BOM (40 kg flour → 200 packets),
              Retailer A (TN), and Distributor B (KA).
            </p>
          </div>
          <p className="text-slate-400">
            Default demo password for all accounts: <code className="font-mono text-orange-300">snack123</code>
          </p>
        </motion.div>}
      </div>

      {/* Right Sign-In & Role Picker */}
      <div className="flex-1 p-6 lg:p-12 flex items-center justify-center">
        <div className="w-full max-w-2xl space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 lg:p-8"
          >
            <h2 className="text-xl font-bold text-slate-900">{registering ? "Register as a Salesman" : "Sign in to SnackTrack"}</h2>
            <p className="text-sm text-slate-500 mt-1">
              {registering ? "New registrations are reviewed before account access is enabled." : demoMode ? "Enter your credentials or select a demo role for instant access." : "Enter your account credentials to continue."}
            </p>

            {registrationSuccess && <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{registrationSuccess}</div>}

            {error && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                {error}
              </div>
            )}

            {registering ? <form onSubmit={handleRegistration} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Full name</label>
                <input required maxLength={120} autoComplete="name" value={registrationName} onChange={e => setRegistrationName(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Email Address</label>
                <input required type="email" maxLength={150} autoComplete="email" value={registrationEmail} onChange={e => setRegistrationEmail(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Password</label>
                <div className="relative"><input required type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} value={registrationPassword} onChange={e => setRegistrationPassword(e.target.value)} className="w-full px-3 py-2.5 pr-11 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500" /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
                <span className="mt-1 block text-[11px] text-slate-500">12+ characters with uppercase, lowercase, and a number.</span>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Confirm password</label>
                <input required type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} value={registrationConfirm} onChange={e => setRegistrationConfirm(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500" />
              </div>
              <div className="sm:col-span-2"><button type="submit" disabled={submitting} className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold text-sm">{submitting ? "Submitting…" : "Submit for approval"}</button></div>
              <p className="sm:col-span-2 text-center text-xs text-slate-500">This form only creates a pending Salesman account.</p>
            </form> : <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-11 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  />
                  <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
                >
                  {submitting ? "Signing in..." : "Sign In"} <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>}
            <div className="mt-4 text-center text-sm">
              {registering ? <button type="button" onClick={() => { setRegistering(false); setError(null); }} className="font-semibold text-orange-700 hover:text-orange-800">Back to sign in</button> : <button type="button" onClick={() => { setRegistering(true); setError(null); setRegistrationSuccess(""); }} className="font-semibold text-orange-700 hover:text-orange-800">Salesman? Register for access</button>}
            </div>
          </motion.div>

          {/* 1-Click Role Launcher */}
          {demoMode && !registering && <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Quick Role Switcher (Demo Accounts)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {DEMO_ACCOUNTS.map((acc, idx) => {
                const Icon = acc.icon;
                return (
                  <motion.button
                    key={acc.email}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 * idx }}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => quickLogin(acc.email)}
                    disabled={submitting}
                    className="text-left p-3.5 rounded-xl bg-white border border-slate-200 hover:border-orange-300 hover:shadow-md transition-all group"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className={`p-2 rounded-lg bg-gradient-to-br ${acc.color} text-white`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {acc.badge}
                      </span>
                    </div>
                    <p className="font-bold text-sm text-slate-900 group-hover:text-orange-700 transition-colors">
                      {acc.role}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{acc.desc}</p>
                  </motion.button>
                );
              })}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
};
