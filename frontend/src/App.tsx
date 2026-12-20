import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Factory,
  LogOut,
  Crown,
  ShieldCheck,
  Smartphone,
  Wrench,
  FileSpreadsheet,
  FlaskConical,
  Menu,
  X,
  Radio,
  Users,
} from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { apiFetch, clearDemoExpiryAt, isDemoSession, setDemoExpiryAt, setDemoWorkspace } from "./api/client";
import { useLiveSync } from "./api/useLiveSync";
import { LoginScreen } from "./components/LoginScreen";
import { BenchmarkTracker } from "./components/BenchmarkTracker";
import { DemoExpiryBanner } from "./components/UI";
import { OwnerDashboard } from "./pages/OwnerDashboard";
import { SalesmanPortal } from "./pages/SalesmanPortal";
import { AdminWorkspace } from "./pages/AdminWorkspace";
import { ProductionFloor } from "./pages/ProductionFloor";
import { AuditorReports } from "./pages/AuditorReports";
import { UserManagement } from "./pages/UserManagement";
import { getRoleHomeTab } from "./roleRouting";
import { FactorySettings, UserRole } from "./types";

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  owner: [
    { id: "overview", label: "Owner Overview", icon: Crown },
    { id: "orders", label: "Orders & GST Billing", icon: ShieldCheck },
    { id: "production", label: "Production & Stock", icon: Wrench },
    { id: "reports", label: "Auditor Reports", icon: FileSpreadsheet },
    { id: "users", label: "User Management", icon: Users },
  ],
  admin: [
    { id: "orders", label: "Billing & Orders Desk", icon: ShieldCheck },
    { id: "production", label: "Inventory & Production", icon: Wrench },
    { id: "reports", label: "Financial Reports", icon: FileSpreadsheet },
    { id: "users", label: "Salesman Approvals", icon: Users },
  ],
  salesman: [{ id: "salesman", label: "Field Order App", icon: Smartphone }],
  production_supervisor: [
    { id: "production", label: "Production Floor", icon: Wrench },
    { id: "reports", label: "Stock & Variance Reports", icon: FileSpreadsheet },
  ],
  auditor: [{ id: "reports", label: "Audit & GST Reports", icon: FileSpreadsheet }],
};

const Shell: React.FC = () => {
  const { user, loading, login, logout } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showBenchmark, setShowBenchmark] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [settings, setSettings] = useState<FactorySettings | null>(null);
  const [demoRestarting, setDemoRestarting] = useState(false);
  const [demoRestartError, setDemoRestartError] = useState<string | null>(null);

  const navItems = useMemo(() => (user ? ROLE_NAV[user.role] : []), [user]);
  const [activeTab, setActiveTab] = useState<string>("");

  const loadSettings = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ settings: FactorySettings }>("/settings");
      setSettings(res.settings);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings, refreshKey]);

  useLiveSync(
    useCallback(() => {
      setRefreshKey((k) => k + 1);
    }, []),
    Boolean(user),
    5000
  );

  const currentTab = useMemo(() => {
    if (!user || !navItems.length) return "";
    if (navItems.some((n) => n.id === activeTab)) return activeTab;
    return getRoleHomeTab(user.role);
  }, [navItems, activeTab, user]);

  const endInteractiveDemo = async () => {
    try {
      await apiFetch("/demo/end", { method: "POST" });
    } catch (error) {
      console.warn("Demo cleanup request failed; the workspace will still expire automatically.", error);
    } finally {
      clearDemoExpiryAt();
      setDemoWorkspace(null);
      logout();
    }
  };

  const restartInteractiveDemo = async () => {
    if (!user) return;
    setDemoRestarting(true);
    setDemoRestartError(null);
    try {
      const result = await apiFetch<{
        workspace_token: string;
        expires_in_seconds: number;
        accounts: Record<string, string>;
        password: string;
      }>("/demo/start", { method: "POST" });
      setDemoWorkspace(result.workspace_token);
      setDemoExpiryAt(result.expires_in_seconds ?? 7200);
      const roleEmail = result.accounts[user.role] || result.accounts.owner;
      if (roleEmail && result.password) {
        await login(roleEmail, result.password);
      } else {
        logout();
      }
      setRefreshKey((k) => k + 1);
    } catch (err: any) {
      setDemoRestartError(err.message || "Could not restart the interactive demo.");
    } finally {
      setDemoRestarting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-slate-600 font-semibold">
        Loading SnackTrack...
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const renderPage = () => {
    switch (currentTab) {
      case "overview":
        return <OwnerDashboard onNavigate={setActiveTab} refreshTrigger={refreshKey} />;
      case "salesman":
        return <SalesmanPortal refreshTrigger={refreshKey} />;
      case "orders":
        return <AdminWorkspace onNavigate={setActiveTab} refreshTrigger={refreshKey} />;
      case "production":
        return <ProductionFloor refreshTrigger={refreshKey} />;
      case "reports":
        return (
          <AuditorReports
            isReadOnly={user.role === "auditor"}
            refreshTrigger={refreshKey}
            availableReports={user.role === "production_supervisor" ? ["stock", "production"] : undefined}
          />
        );
      case "users":
        return <UserManagement refreshTrigger={refreshKey} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex flex-col lg:flex-row print:hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 bg-slate-900 text-white flex-col justify-between p-5 shrink-0">
        <div>
          <div className="flex items-center gap-2.5 pb-5 border-b border-slate-800">
            <div className="p-2 rounded-xl bg-orange-600 text-white">
              <Factory className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-base tracking-tight leading-none">SnackTrack</h1>
              <p className="text-[11px] text-orange-300 mt-0.5">Smart Manufacturing</p>
            </div>
          </div>

          <div className="mt-5 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    isActive ? "text-white" : "text-slate-400 hover:text-white hover:bg-white/5"
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="sidebarActivePill"
                      className="absolute inset-0 bg-orange-600 rounded-xl"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    />
                  )}
                  <Icon className="w-4 h-4 relative z-10" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-800">
          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px] font-semibold flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 animate-pulse" /> Real-Time DB Sync Active
          </div>

          <button
            onClick={() => setShowBenchmark(true)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-orange-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <FlaskConical className="w-4 h-4" /> Benchmark Verifier
          </button>

          <div className="p-3 rounded-xl bg-slate-800/80 text-xs">
            <p className="font-bold text-white truncate">{user.name}</p>
            <p className="text-orange-300 uppercase tracking-wider text-[10px] font-bold mt-0.5">
              {user.role.replace("_", " ")}
            </p>
            <button
              onClick={logout}
              className="mt-2.5 w-full py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" /> Switch Role / Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-orange-600">
            <Factory className="w-4 h-4" />
          </div>
          <div>
            <span className="font-extrabold text-sm">SnackTrack</span>
            <span className="ml-2 text-[10px] uppercase px-2 py-0.5 rounded bg-white/10 text-orange-200">
              {user.role.replace("_", " ")}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowBenchmark(true)}
            className="p-2 rounded-lg bg-white/10 text-orange-300"
            title="Benchmark Verifier"
          >
            <FlaskConical className="w-4 h-4" />
          </button>
          <button
            onClick={() => setMobileNavOpen((v) => !v)}
            className="p-2 rounded-lg bg-white/10"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {mobileNavOpen && (
        <div className="lg:hidden bg-slate-800 text-white px-4 py-3 space-y-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm font-semibold ${
                currentTab === item.id ? "bg-orange-600 text-white" : "text-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            onClick={logout}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-rose-300"
          >
            Sign Out ({user.name})
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
        {isDemoSession() && (
          <div className="mb-4">
            <DemoExpiryBanner
              onRestartDemo={restartInteractiveDemo}
              onExitDemo={endInteractiveDemo}
              restarting={demoRestarting}
              restartError={demoRestartError}
            />
          </div>
        )}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {navItems.find((n) => n.id === currentTab)?.label}
            </h2>
            <p className="text-xs text-slate-500">
              {settings ? `${settings.company_name} (${settings.state_name} GSTIN: ${settings.gstin})` : "SnackTrack ERP"} • Logged in as{" "}
              <strong>{user.name}</strong>
            </p>
          </div>
          <button
            onClick={logout}
            className="hidden sm:inline-flex lg:hidden items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <LogOut className="w-3.5 h-3.5" /> Switch Role
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={currentTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {renderPage()}
          </motion.div>
        </AnimatePresence>
      </main>

      <BenchmarkTracker
        open={showBenchmark}
        onClose={() => setShowBenchmark(false)}
        canReset={false}
        onDataChanged={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
