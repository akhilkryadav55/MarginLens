import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Command,
  Cpu,
  Database,
  Download,
  Filter,
  FileUp,
  Gauge,
  GitBranch,
  Layers3,
  LogOut,
  Menu,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  TrendingDown,
  TrendingUp,
  Upload,
  Users,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";
import { LineChart } from "./components/LineChart";
import { api, setCsrfToken } from "./lib/api";
import type { AuthSession } from "./lib/api";
import { deriveDashboard, eventsInRange } from "./lib/analytics";
import { downloadCsvSample, downloadCustomerCsv, readImportFile } from "./lib/csv";
import { compactNumber, currency, dateLabel, percent, titleCase } from "./lib/format";
import type { AppState, CustomerMetrics, Recommendation, RecommendationStatus } from "./types";

type View = "overview" | "usage" | "customers" | "intelligence" | "integrations" | "settings" | "help" | "policy" | "terms";
type Theme = "dark" | "light";
type ToastKind = "success" | "error" | "info";
type ToastState = { message: string; kind: ToastKind } | null;

const MarginOrb = lazy(() => import("./components/MarginOrb").then((module) => ({ default: module.MarginOrb })));

const viewNames: Record<View, string> = {
  overview: "Overview",
  usage: "Usage explorer",
  customers: "Customers",
  intelligence: "Intelligence",
  integrations: "Data sources",
  settings: "Workspace settings",
  help: "Help & architecture",
  policy: "Privacy & security policy",
  terms: "Terms & conditions",
};

function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [publicLegalPage, setPublicLegalPage] = useState<"policy" | "terms" | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    try { return window.localStorage.getItem("marginlens-theme") === "light" ? "light" : "dark"; }
    catch { return "dark"; }
  });
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>("overview");
  const [range, setRange] = useState(30);
  const [search, setSearch] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);
  const [selectedRecommendation, setSelectedRecommendation] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [sync, setSync] = useState<"loading" | "saved" | "saving" | "offline">("loading");
  const [apiHealthy, setApiHealthy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());

  const showToast = useCallback((message: string, kind: ToastKind = "success") => {
    setToast({ message, kind });
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setSync("loading");
    try {
      const session = await api.authSession();
      setAuthSession(session);
      setCsrfToken(session.csrfToken);
      if (!session.authenticated) {
        setState(null);
        setApiHealthy(true);
        setSync("saved");
        return;
      }
      const [workspace, health] = await Promise.all([api.load(), api.health()]);
      setState(workspace);
      setApiHealthy(health.ok);
      setSync("saved");
    } catch (error) {
      setSync("offline");
      showToast(error instanceof Error ? error.message : "Could not reach the MarginLens API.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem("marginlens-theme", theme); } catch { /* Theme remains available for this session. */ }
  }, [theme]);

  useEffect(() => {
    const onSessionExpired = () => {
      setCsrfToken(undefined);
      setAuthSession({ authenticated: false, setupRequired: false });
      setState(null);
    };
    window.addEventListener("marginlens-session-expired", onSessionExpired);
    return () => window.removeEventListener("marginlens-session-expired", onSessionExpired);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setImportOpen(false);
        setSelectedCustomer(null);
        setSelectedRecommendation(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (commandOpen) window.setTimeout(() => searchRef.current?.focus(), 30);
  }, [commandOpen]);

  const persist = useCallback(
    (next: AppState) => {
      setState(next);
      setSync("saving");
      saveQueue.current = saveQueue.current
        .catch(() => undefined)
        .then(() => api.save(next))
        .then((saved) => {
          setState(saved);
          setSync("saved");
          return saved;
        })
        .catch((error: unknown) => {
          setSync("offline");
          showToast(error instanceof Error ? error.message : "Could not save this change.", "error");
          return null;
        });
    },
    [showToast],
  );

  const metrics = useMemo(() => (state ? deriveDashboard(state, range) : null), [state, range]);
  const selectedCustomerMetrics = useMemo(
    () => metrics?.customers.find((customer) => customer.id === selectedCustomer) || null,
    [metrics, selectedCustomer],
  );
  const selectedRec = state?.recommendations.find((recommendation) => recommendation.id === selectedRecommendation) || null;

  const navigate = (next: View) => {
    setView(next);
    setMobileNavOpen(false);
    setCommandOpen(false);
    setSearch("");
  };

  const updateRecommendation = (id: string, status: RecommendationStatus) => {
    if (!state) return;
    const next = {
      ...state,
      recommendations: state.recommendations.map((recommendation) =>
        recommendation.id === id ? { ...recommendation, status } : recommendation,
      ),
      settings: { ...state.settings, updatedAt: new Date().toISOString() },
    };
    persist(next);
    setSelectedRecommendation(null);
    showToast(
      status === "approved" ? "Simulation approved and added to the rollout queue." : "Recommendation dismissed.",
      status === "approved" ? "success" : "info",
    );
  };

  const importFile = async (file: File) => {
    setSync("saving");
    try {
      const rows = await readImportFile(file);
      const result = await api.importRows(rows);
      setState(result.state);
      setSync("saved");
      setImportOpen(false);
      showToast(result.imported + " usage rows added to the workspace.");
    } catch (error) {
      setSync("saved");
      throw error;
    }
  };

  const addCustomerScan = (customer: CustomerMetrics) => {
    if (!state) return;
    const existing = state.recommendations.some((item) => item.customerId === customer.id && item.status !== "dismissed" && item.category === "Margin scan");
    if (existing) {
      showToast("A current margin scan already exists for this customer.", "info");
      return;
    }
    const savings = Math.max(80, Math.round(customer.costUsd * (customer.margin < state.settings.marginFloor ? 0.1 : 0.04)));
    const recommendation: Recommendation = {
      id: "scan-" + customer.id + "-" + Date.now(),
      customerId: customer.id,
      title: customer.margin < state.settings.marginFloor ? "Review this account's inference allowance" : "Protect this account's healthy margin",
      category: "Margin scan",
      description:
        customer.margin < state.settings.marginFloor
          ? "Recent inference cost is below your workspace margin floor. Review model mix, repeat context, and plan allowance before the next renewal."
          : "This account is within the workspace margin floor. Keep its current model mix visible and watch for changes in volume or response shape.",
      monthlySavingsUsd: savings,
      confidence: customer.margin < state.settings.marginFloor ? 89 : 78,
      status: "review",
      evidence: [
        "Current 30-day inference cost: " + currency(customer.costUsd),
        "Recurring revenue: " + currency(customer.mrrUsd),
        "Gross margin: " + percent(customer.margin) + " against a " + percent(state.settings.marginFloor) + " floor",
      ],
      createdAt: new Date().toISOString(),
    };
    persist({
      ...state,
      recommendations: [recommendation, ...state.recommendations],
      settings: { ...state.settings, updatedAt: new Date().toISOString() },
    });
    setSelectedRecommendation(recommendation.id);
    showToast("A traceable margin review was created.", "success");
  };

  const resetWorkspace = async () => {
    try {
      const fresh = await api.reset();
      setState(fresh);
      setConfirmReset(false);
      setSync("saved");
      showToast("Demo workspace restored.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Workspace could not be restored.", "error");
    }
  };

  const authenticate = async (input: { password: string; token?: string }) => {
    const session = input.token
      ? await api.setUpAdmin(input.token, input.password)
      : await api.logIn(input.password);
    setCsrfToken(session.csrfToken);
    setAuthSession(session);
    setPublicLegalPage(null);
    await loadWorkspace();
  };

  const logOut = async () => {
    try {
      await api.logOut();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "The server could not confirm sign-out.", "error");
    } finally {
      setCsrfToken(undefined);
      setAuthSession({ authenticated: false, setupRequired: false });
      setState(null);
      setPublicLegalPage(null);
      setView("overview");
    }
  };

  if (loading) {
    return (
      <main className="loading-screen">
        <div className="loading-mark"><span /></div>
        <p>Opening your secure workspace</p>
        <div className="loading-track"><span /></div>
      </main>
    );
  }

  if (authSession && !authSession.authenticated) {
    if (publicLegalPage) {
      return <PublicLegalPage page={publicLegalPage} onBack={() => setPublicLegalPage(null)} onChangePage={setPublicLegalPage} theme={theme} onToggleTheme={() => setTheme((value) => value === "dark" ? "light" : "dark")} />;
    }
    return <AuthGate setupRequired={authSession?.setupRequired ?? true} onSubmit={authenticate} onOpenLegal={setPublicLegalPage} theme={theme} onToggleTheme={() => setTheme((value) => value === "dark" ? "light" : "dark")} />;
  }

  if (!state || !metrics) {
    return (
      <main className="offline-screen">
        <div className="brand-mark">M</div>
        <p className="eyebrow">LOCAL WORKSPACE</p>
        <h1>Your margin model is waiting.</h1>
        <p className="muted-copy">Start the MarginLens API and the dashboard will load your saved workspace.</p>
        <button className="button button-primary" onClick={() => void loadWorkspace()}><RefreshCw size={15} /> Retry connection</button>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <div className={"mobile-scrim" + (mobileNavOpen ? " visible" : "")} onClick={() => setMobileNavOpen(false)} />
      <aside className={"sidebar" + (mobileNavOpen ? " sidebar-open" : "")}>
        <div className="brand-lockup">
          <div className="brand-mark"><span /></div>
          <div><strong>marginlens</strong><small>AI UNIT ECONOMICS</small></div>
        </div>
        <button className="workspace-select" onClick={() => navigate("settings")}>
          <span className="workspace-avatar">N</span>
          <span className="workspace-name"><b>{state.settings.workspaceName}</b><small>Scale workspace</small></span>
          <ChevronDown size={15} />
        </button>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          <NavItem active={view === "overview"} icon={<Layers3 size={17} />} label="Overview" onClick={() => navigate("overview")} onHover={() => navigate("overview")} />
          <NavItem active={view === "usage"} icon={<Activity size={17} />} label="Usage explorer" onClick={() => navigate("usage")} onHover={() => navigate("usage")} />
          <NavItem active={view === "customers"} icon={<Users size={17} />} label="Customers" count={state.customers.length} onClick={() => navigate("customers")} onHover={() => navigate("customers")} />
          <NavItem active={view === "intelligence"} icon={<Sparkles size={17} />} label="Intelligence" count={state.recommendations.filter((item) => item.status === "ready" || item.status === "review").length} onClick={() => navigate("intelligence")} onHover={() => navigate("intelligence")} />
        </nav>
        <div className="nav-caption nav-caption-spaced">CONFIGURE</div>
        <nav className="primary-nav" aria-label="Workspace configuration">
          <NavItem active={view === "integrations"} icon={<GitBranch size={17} />} label="Data sources" onClick={() => navigate("integrations")} onHover={() => navigate("integrations")} />
          <NavItem active={view === "settings"} icon={<Settings2 size={17} />} label="Settings" onClick={() => navigate("settings")} onHover={() => navigate("settings")} />
          <NavItem active={view === "help" || view === "policy" || view === "terms"} icon={<BookOpen size={17} />} label="Help & policy" onClick={() => navigate("help")} onHover={() => navigate("help")} />
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-health">
          <div className="health-orbit"><span /><span /><span /></div>
          <div className="health-copy"><b>{apiHealthy ? "Workspace online" : "Checking workspace"}</b><small><i className={apiHealthy ? "status-dot status-dot-green" : "status-dot"} /> {sync === "saving" ? "Saving changes…" : sync === "saved" ? "Local API · synced" : "Local API · " + sync}</small></div>
          <button className="icon-button tiny" aria-label="Refresh workspace data" onClick={() => void loadWorkspace()}><RefreshCw size={14} /></button>
        </div>
        <div className="sidebar-footer">
          <div className="user-avatar">AD</div>
          <div><b>Workspace admin</b><small>Owner access</small></div>
          <button className="icon-button tiny" aria-label="Help & policy" onClick={() => navigate("help")}><CircleHelp size={16} /></button>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={19} /></button>
            <div className="breadcrumb"><span>Workspace</span><i>/</i><b>{viewNames[view]}</b></div>
            <span className="environment-chip"><span /> LIVE DEMO</span>
          </div>
          <div className="topbar-actions">
            <button className="search-trigger" aria-label="Search anything" title="Search anything" onClick={() => setCommandOpen(true)}><Search size={15} /><span>Search anything</span><kbd><Command size={11} /> K</kbd></button>
            <button className="icon-button notification-button" aria-label="Open recommendations" onClick={() => navigate("intelligence")}><Bell size={17} /></button>
            <button className="icon-button theme-toggle" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={theme === "light"} title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setTheme((value) => value === "dark" ? "light" : "dark")}><span className="theme-toggle-label">{theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}</span></button>
            <div className="topbar-divider" />
            <button className="icon-button signout-button" aria-label="Sign out" title="Sign out" onClick={() => void logOut()}><LogOut size={15} /></button>
          </div>
        </header>

        <div className="page-frame">
          {view === "overview" && <OverviewPage state={state} metrics={metrics} range={range} setRange={setRange} onImport={() => setImportOpen(true)} onView={navigate} onCustomer={setSelectedCustomer} onRecommendation={setSelectedRecommendation} />}
          {view === "usage" && <UsagePage state={state} range={range} setRange={setRange} onImport={() => setImportOpen(true)} onCustomer={setSelectedCustomer} />}
          {view === "customers" && <CustomersPage state={state} metrics={metrics} onCustomer={setSelectedCustomer} onExport={() => downloadCustomerCsv(state)} />}
          {view === "intelligence" && <IntelligencePage state={state} onRecommendation={setSelectedRecommendation} />}
          {view === "integrations" && <IntegrationsPage onImport={() => setImportOpen(true)} onHelp={() => navigate("help")} apiHealthy={apiHealthy} />}
          {view === "settings" && <SettingsPage state={state} onSave={persist} onReset={() => setConfirmReset(true)} />}
          {view === "help" && <HelpPage onNavigate={navigate} />}
          {view === "policy" && <PolicyPage onNavigate={navigate} />}
          {view === "terms" && <TermsPage onNavigate={navigate} />}
        </div>
        <footer className="app-footer">
          <span>MarginLens <i>·</i> demo workspace</span>
          <span><span className={sync === "saved" ? "status-dot status-dot-green" : "status-dot"} /> {sync === "saving" ? "Saving" : sync === "saved" ? "All changes saved" : sync === "offline" ? "Connection issue" : "Connecting"}</span>
          <span className="footer-links"><button onClick={() => navigate("policy")}>Privacy & security</button><button onClick={() => navigate("terms")}>Terms</button><button onClick={() => navigate("help")}>Help</button></span>
        </footer>
      </main>

      {importOpen && <ImportModal onClose={() => setImportOpen(false)} onImport={importFile} />}
      {commandOpen && <CommandPalette query={search} setQuery={setSearch} inputRef={searchRef} state={state} onClose={() => setCommandOpen(false)} onNavigate={navigate} onCustomer={setSelectedCustomer} onImport={() => { setCommandOpen(false); setImportOpen(true); }} />}
      {selectedCustomerMetrics && <CustomerDrawer customer={selectedCustomerMetrics} state={state} onClose={() => setSelectedCustomer(null)} onScan={() => addCustomerScan(selectedCustomerMetrics)} />}
      {selectedRec && <RecommendationDialog recommendation={selectedRec} customer={state.customers.find((customer) => customer.id === selectedRec.customerId)?.name || "Customer"} onClose={() => setSelectedRecommendation(null)} onUpdate={updateRecommendation} />}
      {confirmReset && <ConfirmModal title="Restore the demo workspace?" description="This replaces your current local demo dataset and recommendation states with the original sample workspace." confirmText="Restore demo data" onCancel={() => setConfirmReset(false)} onConfirm={() => void resetWorkspace()} />}
      {toast && <div className={"toast toast-" + toast.kind}><span className="toast-icon">{toast.kind === "success" ? <Check size={14} /> : toast.kind === "error" ? <X size={14} /> : <Sparkles size={14} />}</span><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={13} /></button></div>}
    </div>
  );
}

function AuthGate(props: {
  setupRequired: boolean;
  onSubmit: (input: { password: string; token?: string }) => Promise<void>;
  onOpenLegal: (page: "policy" | "terms") => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (props.setupRequired && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await props.onSubmit({ password, token: props.setupRequired ? token : undefined });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <div className="auth-top-actions"><span className="auth-secure-label"><Shield size={14} /> PRIVATE WORKSPACE</span><button className="icon-button theme-toggle" aria-label={props.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={props.theme === "light"} onClick={props.onToggleTheme}>{props.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button></div>
      <section className="auth-card">
        <div className="auth-brand"><div className="brand-mark"><span /></div><span><b>MarginLens</b><small>AI UNIT ECONOMICS</small></span></div>
        <p className="eyebrow">OWNER ACCESS / ENCRYPTED WORKSPACE</p>
        <h1>{props.setupRequired ? "Create your admin password." : "Welcome back."}</h1>
        <p className="auth-description">{props.setupRequired ? "This one-time setup creates the only administrator account. There is no public sign-up." : "Sign in to open your private unit-economics workspace."}</p>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {props.setupRequired && <label className="auth-field"><span>ONE-TIME SETUP TOKEN</span><input autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} maxLength={256} required placeholder="Paste the token from the server console" /></label>}
          <label className="auth-field"><span>{props.setupRequired ? "ADMIN PASSWORD · 14–128 CHARACTERS" : "ADMIN PASSWORD"}</span><input type="password" autoComplete={props.setupRequired ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} minLength={props.setupRequired ? 14 : undefined} maxLength={128} required /></label>
          {props.setupRequired && <label className="auth-field"><span>CONFIRM PASSWORD</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={14} maxLength={128} required /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={busy || (props.setupRequired && token.length < 24)}>{busy ? "Securing workspace…" : props.setupRequired ? "Create secure workspace" : "Sign in"}<ArrowRight size={15} /></button>
        </form>
        {props.setupRequired && <p className="auth-hint">The setup token is printed once when the local API starts. It is required only to create the first admin account.</p>}
        <div className="auth-legal-links"><button onClick={() => props.onOpenLegal("policy")}>Privacy & security policy</button><button onClick={() => props.onOpenLegal("terms")}>Terms & conditions</button></div>
      </section>
      <p className="auth-footnote">MarginLens · self-hosted workspace · no third-party AI calls</p>
    </main>
  );
}

function PublicLegalPage(props: { page: "policy" | "terms"; onBack: () => void; onChangePage: (page: "policy" | "terms") => void; theme: Theme; onToggleTheme: () => void }) {
  return (
    <main className="legal-screen">
      <header className="legal-topbar"><button className="text-button" onClick={props.onBack}><ArrowRight className="back-arrow" size={14} /> Back to sign in</button><div className="auth-brand"><div className="brand-mark"><span /></div><b>MarginLens</b></div><button className="icon-button theme-toggle" aria-label={props.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={props.theme === "light"} onClick={props.onToggleTheme}>{props.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button></header>
      <LegalContent page={props.page} onChangePage={props.onChangePage} />
    </main>
  );
}

function LegalContent(props: { page: "policy" | "terms"; onChangePage: (page: "policy" | "terms") => void }) {
  const policy = props.page === "policy";
  return (
    <article className="legal-content">
      <p className="eyebrow">MARGINLENS / {policy ? "PRIVACY & SECURITY" : "SERVICE TERMS"} / EFFECTIVE 28 NOVEMBER 2026</p>
      <h1>{policy ? "Privacy & security policy" : "Terms & conditions"}</h1>
      {policy ? <>
        <p className="legal-lead">MarginLens is a self-hosted workspace for examining AI usage costs and customer margin. This policy explains what the application stores and how its security controls work.</p>
        <h2>Data handled</h2><p>The workspace stores the usage events, customer labels, revenue inputs, model prices, settings, and review decisions that an administrator imports or enters. The API also writes operational audit lines with the request IP address and timestamp for setup, sign-in, sign-out, imports, resets, and workspace changes; the deployment host may retain these logs. Seed accounts and events are fictional examples. The application does not send workspace data to an AI model provider or analytics service.</p>
        <h2>Storage and retention</h2><p>Workspace state is encrypted with AES-256-GCM before it is written to the configured local data directory. Development creates a local encryption key in the ignored <code>.data/</code> directory. Production requires a separately managed <code>MARGINLENS_ENCRYPTION_KEY</code>; losing that key makes encrypted data unrecoverable. Admin password records use salted scrypt hashes and are never stored as plaintext. Data remains until the administrator resets or removes the workspace and its backups.</p>
        <h2>Access and sessions</h2><p>The first administrator is created with a one-time setup token. There is no public registration. Protected API routes require an authenticated session, same-origin request validation, and a CSRF token for changes. Session cookies are HttpOnly and SameSite=Strict; production cookies are Secure and require HTTPS. Sign out to invalidate the current session.</p>
        <h2>Security controls and limits</h2><p>The server applies input limits, rate limits, security headers, and path restrictions. A deployment still depends on its host, TLS reverse proxy, DNS, firewall, backups, operating system permissions, and secret management. The in-process rate limiter is intended for a single app instance; use an edge or shared limiter when running multiple instances. Do not import data you are not authorized to process.</p>
        <h2>Administrator responsibilities</h2><p>Keep the encryption key and setup token in a secrets manager, restrict access to the data directory and backups, rotate keys with a tested migration plan, keep Node.js and dependencies patched, and use HTTPS on the configured custom domain. Do not publish secrets or production data in the source repository.</p>
      </> : <>
        <p className="legal-lead">These terms describe use of the MarginLens software. By using a deployed workspace, you agree to follow them and the policies set by its administrator.</p>
        <h2>Purpose and scope</h2><p>MarginLens calculates estimates from usage, revenue, token, cost, and model-pricing data provided by the workspace administrator. Recommendations are explanatory simulations for human review. They do not alter customer billing, model routing, prompts, or production systems.</p>
        <h2>Data and rights</h2><p>You are responsible for having the right to import and process the data you provide, for its accuracy, and for complying with obligations to your customers and providers. You retain rights to your imported data. The administrator controls storage, access, backups, and deletion for the deployed workspace.</p>
        <h2>No financial or operational advice</h2><p>Calculated margins and savings are estimates, not accounting, tax, legal, or financial advice. Verify provider prices, billing rules, revenue definitions, and all recommendations before acting on them.</p>
        <h2>Availability and responsibility</h2><p>The software is supplied as-is for evaluation and self-hosting. The maintainer does not guarantee uninterrupted service or that estimates are complete or error-free. You are responsible for securing your deployment, protecting credentials and encryption keys, maintaining backups, and deciding whether the software is suitable for your use.</p>
        <h2>Changes and contact</h2><p>Terms may be revised with later releases. For a deployed workspace, contact its administrator about data access or operational questions. For a source-code issue, use the repository's issue or security-reporting process once the repository is published.</p>
      </>}
      <div className="legal-switch"><button className="text-button" onClick={() => props.onChangePage(policy ? "terms" : "policy")}>Read {policy ? "terms & conditions" : "privacy & security policy"} <ArrowRight size={14} /></button></div>
    </article>
  );
}

function HelpPage(props: { onNavigate: (view: View) => void }) {
  return <>
    <PageHeading eyebrow="WORKSPACE / HELP" title="A clear path from usage to margin." description="Learn what each control does, how your data flows, and which integrations are currently available." />
    <div className="help-grid">
      <section className="panel help-panel"><span className="help-icon"><BookOpen size={18} /></span><h2>Working flow</h2><ol><li>Import a CSV or JSON usage export from Overview or Data sources.</li><li>Review account cost, gross margin, and evidence-backed recommendations.</li><li>Approve or dismiss a recommendation to update its review state. Approval is a simulation only.</li><li>Adjust the margin floor and workspace label in Settings.</li></ol><button className="button button-secondary" onClick={() => props.onNavigate("integrations")}>Open data sources <ArrowRight size={14} /></button></section>
      <section className="panel help-panel"><span className="help-icon"><Database size={18} /></span><h2>Data architecture</h2><p>React and Three.js render the dashboard. A same-origin Node.js API validates requests, enforces an admin session, and encrypts workspace state with AES-256-GCM before local persistence. Production requires HTTPS, a custom-origin setting, and a separately managed encryption key.</p><div className="architecture-flow"><span>Browser + CSRF</span><ArrowRight size={14} /><span>Node API</span><ArrowRight size={14} /><span>Encrypted store</span></div><button className="button button-secondary" onClick={() => props.onNavigate("policy")}>Read security policy <ArrowRight size={14} /></button></section>
      <section className="panel help-panel"><span className="help-icon"><Sparkles size={18} /></span><h2>Recommendations</h2><p>The current recommendation engine is deterministic and evidence-backed. The app does not call an LLM. Approve, dismiss, and restore controls change only the local review queue; there are no provider or customer-side actions hidden behind them.</p></section>
      <section className="panel help-panel"><span className="help-icon"><ShieldCheck size={18} /></span><h2>Keyboard and accessibility</h2><p>Use Ctrl+K or ⌘K to search pages, customers, and import actions. Sidebar links work on click, keyboard focus, and hover. The 3D margin constellation can be rotated by pointer or touch drag and has a text summary.</p><button className="button button-secondary" onClick={() => props.onNavigate("terms")}>Read terms & conditions <ArrowRight size={14} /></button></section>
    </div>
  </>;
}

function PolicyPage(props: { onNavigate: (view: View) => void }) {
  return <><PageHeading eyebrow="WORKSPACE / POLICY" title="Privacy & security policy." description="How MarginLens stores workspace data, protects access, and defines operator responsibilities." right={<button className="button button-secondary" onClick={() => props.onNavigate("terms")}>Terms & conditions <ArrowRight size={14} /></button>} /><LegalContent page="policy" onChangePage={(page) => props.onNavigate(page)} /></>;
}

function TermsPage(props: { onNavigate: (view: View) => void }) {
  return <><PageHeading eyebrow="WORKSPACE / TERMS" title="Terms & conditions." description="The scope and limits of this self-hosted software." right={<button className="button button-secondary" onClick={() => props.onNavigate("policy")}>Privacy & security <ArrowRight size={14} /></button>} /><LegalContent page="terms" onChangePage={(page) => props.onNavigate(page)} /></>;
}

function NavItem(props: { active: boolean; icon: React.ReactNode; label: string; count?: number; onClick: () => void; onHover: () => void }) {
  return (
    <button className={"nav-item" + (props.active ? " nav-item-active" : "")} onClick={props.onClick} onMouseEnter={props.onHover}>
      <span className="nav-item-icon">{props.icon}</span><span>{props.label}</span>
      {props.count !== undefined && <span className="nav-count">{props.count}</span>}
      {props.active && <i className="nav-active-marker" />}
    </button>
  );
}

function PageHeading(props: { eyebrow: string; title: React.ReactNode; description: string; right?: React.ReactNode }) {
  return (
    <div className="page-heading">
      <div><p className="eyebrow">{props.eyebrow}</p><h1>{props.title}</h1><p className="page-description">{props.description}</p></div>
      {props.right && <div className="heading-actions">{props.right}</div>}
    </div>
  );
}

function MetricCard(props: { label: string; value: string; note: string; icon: React.ReactNode; accent?: string; trend?: number; progress?: number }) {
  const trend = props.trend ?? 0;
  const trendUp = trend >= 0;
  return (
    <div className={"metric-card" + (props.accent ? " metric-card-" + props.accent : "")}>
      <div className="metric-top"><span>{props.label}</span><span className="metric-icon">{props.icon}</span></div>
      <strong className="metric-value">{props.value}</strong>
      <div className="metric-note">
        {props.trend !== undefined && <span className={"trend-pill " + (trendUp ? "trend-up" : "trend-down")}>{trendUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{Math.abs(trend).toFixed(1)}%</span>}
        <span>{props.note}</span>
      </div>
      {props.progress !== undefined && <div className="metric-progress"><i style={{ width: Math.min(100, Math.max(4, props.progress)) + "%" }} /></div>}
    </div>
  );
}

function OverviewPage(props: {
  state: AppState;
  metrics: ReturnType<typeof deriveDashboard>;
  range: number;
  setRange: (days: number) => void;
  onImport: () => void;
  onView: (view: View) => void;
  onCustomer: (id: string) => void;
  onRecommendation: (id: string) => void;
}) {
  const atRiskCount = props.metrics.customers.filter((customer) => customer.margin < props.state.settings.marginFloor).length;
  const recommendations = props.state.recommendations.filter((item) => item.status === "ready" || item.status === "review").slice(0, 3);
  const topCustomers = [...props.metrics.customers].sort((a, b) => b.mrrUsd - a.mrrUsd).slice(0, 5);
  return (
    <>
      <PageHeading
        eyebrow={new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase() + " · UNIT ECONOMICS"}
        title={<>Know what every AI customer <span className="headline-accent">actually costs.</span></>}
        description="Customer-level gross margin, model economics, and clear next steps — in one live view."
        right={<><button className="button button-secondary" onClick={props.onImport}><Upload size={15} /> Import usage</button><button className="button button-primary" onClick={() => props.onView("intelligence")}><Sparkles size={15} /> Review insights <ArrowRight size={14} /></button></>}
      />
      <div className="metric-grid">
        <MetricCard label="AI inference spend" value={currency(props.metrics.cost)} note="last 30 days · all models" icon={<Zap size={17} />} accent="lime" trend={props.metrics.costTrend} />
        <MetricCard label="Monthly recurring revenue" value={currency(props.metrics.revenue)} note="across tracked accounts" icon={<Activity size={17} />} accent="purple" />
        <MetricCard label="Gross margin" value={percent(props.metrics.margin)} note={"workspace floor at " + percent(props.state.settings.marginFloor)} icon={<Gauge size={17} />} accent="mint" progress={props.metrics.margin} />
        <MetricCard label="Revenue below floor" value={currency(props.metrics.atRiskRevenue)} note={atRiskCount + " accounts need attention"} icon={<ShieldCheck size={17} />} accent="coral" />
      </div>

      <section className="overview-grid">
        <div className="panel performance-panel">
          <div className="panel-heading">
            <div><div className="panel-title-line"><h2>Spend vs. recurring revenue</h2><span className="live-dot-label"><i /> LIVE</span></div><p>Every token translated into a customer cost curve.</p></div>
            <RangeSwitch value={props.range} onChange={props.setRange} />
          </div>
          <div className="chart-summary">
            <div><span className="chart-summary-dot chart-summary-cost" /> <strong>{currency(props.metrics.cost)}</strong><small>30D inference cost</small></div>
            <div className="chart-summary-divider" />
            <div><span className="chart-summary-dot chart-summary-revenue" /> <strong>{currency(props.metrics.revenue)}</strong><small>monthly recurring revenue</small></div>
            <div className="chart-insight"><TrendingUp size={15} /><span>Cost trend <b>{props.metrics.costTrend >= 0 ? "+" : ""}{props.metrics.costTrend.toFixed(1)}%</b> vs. previous 7 days</span></div>
          </div>
          <LineChart points={props.metrics.chart} />
          <div className="chart-footnote"><span>Revenue shown as daily MRR baseline</span><span>Source: usage events · {props.range} day window</span></div>
        </div>

        <div className="panel orb-panel">
          <div className="panel-heading orb-heading"><div><h2>Margin constellation</h2><p>Portfolio health, at a glance</p></div><button className="icon-button" aria-label="Open customer portfolio" onClick={() => props.onView("customers")}><MoreHorizontal size={17} /></button></div>
          <Suspense fallback={<div className="orb-stage orb-loading-stage"><div className="orb-glow" /><div className="orb-fallback-core" /></div>}>
            <MarginOrb margin={props.metrics.margin} />
          </Suspense>
          <div className="orb-stats">
            <div><span>MODELS TRACKED</span><b>{props.metrics.modelBreakdown.length.toString().padStart(2, "0")}</b></div>
            <div><span>AT-RISK ACCOUNTS</span><b className={atRiskCount > 0 ? "text-coral" : ""}>{atRiskCount.toString().padStart(2, "0")}</b></div>
            <div><span>SAVINGS IN VIEW</span><b>{currency(props.metrics.savingsPipeline, true)}</b></div>
          </div>
        </div>
      </section>

      <section className="lower-grid">
        <div className="panel customer-panel">
          <div className="panel-heading panel-heading-tight">
            <div><h2>Customer economics</h2><p>Recurring revenue paired with actual inference cost.</p></div>
            <button className="text-button" onClick={() => props.onView("customers")}>View all <ArrowRight size={14} /></button>
          </div>
          <CustomerTable customers={topCustomers} marginFloor={props.state.settings.marginFloor} onCustomer={props.onCustomer} compact />
        </div>
        <div className="panel recommendations-panel">
          <div className="panel-heading panel-heading-tight">
            <div><div className="panel-title-line"><h2>Next best actions</h2><span className="count-badge">{recommendations.length}</span></div><p>Evidence-backed opportunities to protect margin.</p></div>
            <button className="icon-button" aria-label="Open intelligence center" onClick={() => props.onView("intelligence")}><ArrowRight size={15} /></button>
          </div>
          <div className="recommendation-list">
            {recommendations.length > 0 ? recommendations.map((recommendation, index) => {
              const customer = props.state.customers.find((item) => item.id === recommendation.customerId);
              return (
                <button className="recommendation-row" key={recommendation.id} onClick={() => props.onRecommendation(recommendation.id)}>
                  <span className={"recommendation-icon recommendation-icon-" + index}><WandSparkles size={15} /></span>
                  <span className="recommendation-content"><b>{recommendation.title}</b><small>{customer?.name || "Customer"} <i>·</i> {recommendation.category}</small></span>
                  <span className="recommendation-value">{currency(recommendation.monthlySavingsUsd)}<small>/mo</small></span>
                  <ArrowRight size={14} className="recommendation-arrow" />
                </button>
              );
            }) : <EmptyState icon={<CheckCircle2 size={18} />} title="You're caught up" text="New recommendations appear as usage changes." />}
          </div>
          <div className="recommendation-footer"><span><span className="status-dot status-dot-green" /> {props.metrics.savingsPipeline > 0 ? currency(props.metrics.savingsPipeline) + " savings identified" : "No open savings opportunities"}</span><button onClick={() => props.onView("intelligence")}>Open intelligence <ArrowRight size={13} /></button></div>
        </div>
      </section>
    </>
  );
}

function RangeSwitch(props: { value: number; onChange: (days: number) => void }) {
  return (
    <div className="range-switch" aria-label="Chart range">
      {[7, 30, 90].map((days) => <button key={days} className={props.value === days ? "selected" : ""} onClick={() => props.onChange(days)}>{days}D</button>)}
    </div>
  );
}

function CustomerTable(props: { customers: CustomerMetrics[]; marginFloor: number; onCustomer: (id: string) => void; compact?: boolean }) {
  return (
    <div className="table-scroll">
      <table className="data-table customer-table">
        <thead><tr><th>Customer</th><th>MRR</th><th>AI cost <span className="th-period">30D</span></th><th>Gross margin</th><th>Requests</th><th /></tr></thead>
        <tbody>
          {props.customers.map((customer) => {
            const atRisk = customer.margin < props.marginFloor;
            return (
              <tr key={customer.id} onClick={() => props.onCustomer(customer.id)} className="clickable-row">
                <td><div className="customer-identity"><span className="customer-glyph" style={{ "--customer-color": customer.color } as React.CSSProperties}>{customer.name.slice(0, 1)}</span><span><b>{customer.name}</b><small>{customer.segment}</small></span></div></td>
                <td className="cell-mono">{currency(customer.mrrUsd)}</td>
                <td className="cell-mono">{currency(customer.costUsd)}</td>
                <td><div className="margin-cell"><span className={"margin-value" + (atRisk ? " text-coral" : "")}>{percent(customer.margin)}</span><span className="margin-track"><i className={atRisk ? "margin-fill margin-fill-risk" : "margin-fill"} style={{ width: Math.max(3, Math.min(100, customer.margin)) + "%" }} /></span></div></td>
                <td className="cell-muted cell-mono">{compactNumber(customer.requests)}</td>
                <td><ArrowRight size={14} className="table-arrow" /></td>
              </tr>
            );
          })}
          {props.customers.length === 0 && <tr><td colSpan={6}><EmptyState icon={<Users size={18} />} title="No customers match" text="Try another search or import more usage data." /></td></tr>}
        </tbody>
      </table>
      {!props.compact && <div className="table-floor"><span><i className="legend-dot cost-dot" /> Usage window: last 30 days</span><span>Margin floor: {percent(props.marginFloor)}</span></div>}
    </div>
  );
}

function CustomersPage(props: { state: AppState; metrics: ReturnType<typeof deriveDashboard>; onCustomer: (id: string) => void; onExport: () => void }) {
  const [query, setQuery] = useState("");
  const filtered = props.metrics.customers.filter((customer) =>
    [customer.name, customer.segment, customer.plan].some((value) => value.toLowerCase().includes(query.toLowerCase())),
  );
  const riskCount = filtered.filter((customer) => customer.margin < props.state.settings.marginFloor).length;
  return (
    <>
      <PageHeading eyebrow="PORTFOLIO / CUSTOMER ECONOMICS" title="Your AI customers, in full." description="Find margin exposure and usage concentration before they become surprises." right={<button className="button button-secondary" onClick={props.onExport}><Download size={15} /> Export CSV</button>} />
      <div className="subnav-row">
        <div className="subnav-tabs"><span className="subnav-tab active">All customers <b>{filtered.length}</b></span><span className="subnav-tab">Below floor <b className={riskCount > 0 ? "text-coral" : ""}>{riskCount}</b></span></div>
        <label className="inline-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customers…" /><kbd>/</kbd></label>
      </div>
      <div className="panel table-panel full-table-panel">
        <div className="panel-heading panel-heading-tight"><div><h2>Tracked accounts</h2><p>Cost to serve uses events recorded during the last 30 days.</p></div><span className="table-window-label">LAST 30 DAYS</span></div>
        <CustomerTable customers={filtered} marginFloor={props.state.settings.marginFloor} onCustomer={props.onCustomer} />
      </div>
      <div className="table-insight-strip"><span className="insight-strip-icon"><ShieldCheck size={16} /></span><span><b>{riskCount} accounts</b> are currently under the {percent(props.state.settings.marginFloor)} workspace floor.</span><span className="strip-spacer" /><span className="muted-copy">The floor can be edited in Settings.</span></div>
    </>
  );
}

function UsagePage(props: { state: AppState; range: number; setRange: (days: number) => void; onImport: () => void; onCustomer: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const inRange = useMemo(() => eventsInRange(props.state.events, props.range), [props.state.events, props.range]);
  const models = [...new Set(inRange.map((event) => event.model))].sort();
  const rows = [...inRange]
    .filter((event) => {
      const customer = props.state.customers.find((item) => item.id === event.customerId);
      const matchesQuery = [customer?.name || "", event.model, event.feature].some((value) => value.toLowerCase().includes(query.toLowerCase()));
      return matchesQuery && (modelFilter === "all" || event.model === modelFilter);
    })
    .sort((a, b) => b.costUsd - a.costUsd)
    .slice(0, 120);
  const totalCost = inRange.reduce((total, event) => total + event.costUsd, 0);
  const totalRequests = inRange.reduce((total, event) => total + event.requests, 0);
  const totalTokens = inRange.reduce((total, event) => total + event.inputTokens + event.outputTokens, 0);
  return (
    <>
      <PageHeading eyebrow="OBSERVABILITY / RAW USAGE" title="Every call has a cost." description="Inspect the usage that powers your margin model, down to the customer and feature." right={<button className="button button-primary" onClick={props.onImport}><FileUp size={15} /> Import usage</button>} />
      <div className="usage-summary-grid">
        <div className="usage-summary-card"><span>INFERENCE COST</span><b>{currency(totalCost)}</b><small>Selected window · {props.range} days</small></div>
        <div className="usage-summary-card"><span>MODEL REQUESTS</span><b>{compactNumber(totalRequests)}</b><small>Aggregated from ingested spans</small></div>
        <div className="usage-summary-card"><span>PROCESSED TOKENS</span><b>{compactNumber(totalTokens)}</b><small>Input + output usage</small></div>
        <div className="usage-summary-card"><span>DATA EVENTS</span><b>{compactNumber(inRange.length)}</b><small>Normalized trace records</small></div>
      </div>
      <div className="subnav-row usage-filters">
        <div className="range-switch"><button className={props.range === 7 ? "selected" : ""} onClick={() => props.setRange(7)}>7D</button><button className={props.range === 30 ? "selected" : ""} onClick={() => props.setRange(30)}>30D</button><button className={props.range === 90 ? "selected" : ""} onClick={() => props.setRange(90)}>90D</button></div>
        <label className="inline-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter customer, model or feature…" /></label>
        <label className="select-filter"><FilterIcon /><select value={modelFilter} onChange={(event) => setModelFilter(event.target.value)}><option value="all">All models</option>{models.map((model) => <option key={model} value={model}>{model}</option>)}</select><ChevronDown size={13} /></label>
      </div>
      <div className="panel table-panel usage-table-panel">
        <div className="panel-heading panel-heading-tight"><div><h2>Normalized usage</h2><p>Largest events first · showing {rows.length} of {inRange.length} records.</p></div><span className="live-dot-label"><i /> DATA LIVE</span></div>
        <div className="table-scroll">
          <table className="data-table usage-table">
            <thead><tr><th>Customer</th><th>Model</th><th>Feature</th><th>Requests</th><th>Input tokens</th><th>Output tokens</th><th>Cost</th><th>Recorded</th></tr></thead>
            <tbody>
              {rows.map((event) => {
                const customer = props.state.customers.find((item) => item.id === event.customerId);
                return (
                  <tr key={event.id}>
                    <td><button className="table-customer-button" onClick={() => customer && props.onCustomer(customer.id)}><span className="customer-glyph small-glyph" style={{ "--customer-color": customer?.color || "#9ea7a0" } as React.CSSProperties}>{customer?.name.slice(0, 1) || "?"}</span>{customer?.name || "Unknown customer"}</button></td>
                    <td><span className="model-pill"><i />{event.model}</span></td>
                    <td className="cell-muted">{event.feature}</td><td className="cell-mono">{compactNumber(event.requests)}</td><td className="cell-mono">{compactNumber(event.inputTokens)}</td><td className="cell-mono">{compactNumber(event.outputTokens)}</td><td className="cell-mono cost-cell">{currency(event.costUsd)}</td><td className="cell-muted">{dateLabel(event.recordedAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <EmptyState icon={<Database size={18} />} title="No usage in this view" text="Try a wider date range or import a usage file." />}
        </div>
        <div className="usage-table-footer"><span>Costs are stored at ingestion time using the submitted amount or the demo model price list.</span><span>CSV and JSON imports · Up to 5,000 rows</span></div>
      </div>
    </>
  );
}

function FilterIcon() {
  return <span className="filter-icon"><Filter size={14} /></span>;
}

function IntelligencePage(props: { state: AppState; onRecommendation: (id: string) => void }) {
  const [activeFilter, setActiveFilter] = useState("open");
  const visible = [...props.state.recommendations]
    .filter((item) => activeFilter === "all" || (activeFilter === "open" ? item.status === "ready" || item.status === "review" : item.status === activeFilter))
    .sort((a, b) => b.monthlySavingsUsd - a.monthlySavingsUsd);
  const pipeline = visible.filter((item) => item.status !== "dismissed").reduce((sum, item) => sum + item.monthlySavingsUsd, 0);
  const approved = props.state.recommendations.filter((item) => item.status === "approved").length;
  return (
    <>
      <PageHeading eyebrow="AUTONOMOUS INTELLIGENCE / APPROVAL REQUIRED" title="An engine for better unit economics." description="Review the signals, inspect the evidence, and approve changes when your team is ready." right={<span className="human-gate-chip"><ShieldCheck size={14} /> Human approval enabled</span>} />
      <div className="intelligence-hero">
        <div className="intelligence-hero-orbit"><div className="intelligence-core"><Sparkles size={24} /></div><span className="orbit-ring orbit-ring-one" /><span className="orbit-ring orbit-ring-two" /><span className="orbit-ring orbit-ring-three" /></div>
        <div className="intelligence-hero-copy"><p className="eyebrow">MARGINLENS RECOMMENDATION ENGINE</p><h2>Explainable signals.<br /><span>Reviewable actions.</span></h2><p>Usage and revenue stay in the same frame. Recommendations include the underlying measurements, confidence, and the next step for an owner to review.</p><div className="intelligence-hero-foot"><span><i className="status-dot status-dot-green" /> Monitoring {props.state.customers.length} customers</span><span><ShieldCheck size={13} /> No changes run without your approval</span></div></div>
        <div className="intelligence-hero-stat"><span>OPEN SAVINGS PIPELINE</span><b>{currency(pipeline)}</b><small>Monthly forecast · not booked savings</small><div className="hero-stat-divider" /><span>APPROVED SIMULATIONS</span><strong>{approved.toString().padStart(2, "0")}</strong></div>
      </div>
      <div className="subnav-row intelligence-filters">
        <div className="subnav-tabs"><button className={"subnav-tab" + (activeFilter === "open" ? " active" : "")} onClick={() => setActiveFilter("open")}>Open <b>{props.state.recommendations.filter((item) => item.status === "ready" || item.status === "review").length}</b></button><button className={"subnav-tab" + (activeFilter === "approved" ? " active" : "")} onClick={() => setActiveFilter("approved")}>Approved <b>{approved}</b></button><button className={"subnav-tab" + (activeFilter === "dismissed" ? " active" : "")} onClick={() => setActiveFilter("dismissed")}>Dismissed</button><button className={"subnav-tab" + (activeFilter === "all" ? " active" : "")} onClick={() => setActiveFilter("all")}>All</button></div>
        <span className="sort-label"><TrendingDown size={14} /> Sorted by estimated impact</span>
      </div>
      <div className="intelligence-grid">
        {visible.map((recommendation, index) => {
          const customer = props.state.customers.find((item) => item.id === recommendation.customerId);
          return (
            <button className="intelligence-card" key={recommendation.id} onClick={() => props.onRecommendation(recommendation.id)}>
              <div className="intelligence-card-top"><span className={"intel-symbol intel-symbol-" + index}><WandSparkles size={17} /></span><span className={"status-pill status-" + recommendation.status}>{titleCase(recommendation.status)}</span><MoreHorizontal size={16} className="intel-more" /></div>
              <span className="intel-category">{recommendation.category}</span>
              <h3>{recommendation.title}</h3>
              <p>{recommendation.description}</p>
              <div className="intel-card-bottom"><span className="intel-customer"><span className="customer-glyph small-glyph" style={{ "--customer-color": customer?.color || "#9ea7a0" } as React.CSSProperties}>{customer?.name.slice(0, 1) || "?"}</span>{customer?.name || "Customer"}</span><span className="intel-savings">{currency(recommendation.monthlySavingsUsd)}<small>/mo</small></span></div>
              <div className="confidence-row"><span>CONFIDENCE</span><b>{recommendation.confidence}%</b><div className="confidence-track"><i style={{ width: recommendation.confidence + "%" }} /></div></div>
              <div className="intel-open-row">Inspect recommendation <ArrowRight size={14} /></div>
            </button>
          );
        })}
        {visible.length === 0 && <div className="panel empty-panel"><EmptyState icon={<CheckCircle2 size={19} />} title="Nothing in this queue" text="As usage shifts, the recommendation engine will surface new actions here." /></div>}
      </div>
      <p className="intelligence-disclaimer"><ShieldCheck size={14} /> Recommendations are simulations based on the current imported dataset. This demo does not change model routing, customer billing, or production systems.</p>
    </>
  );
}

function IntegrationsPage(props: { onImport: () => void; onHelp: () => void; apiHealthy: boolean }) {
  const [copied, setCopied] = useState(false);
  const copyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + "/api/import");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <>
      <PageHeading eyebrow="PLATFORM / CONNECTIVITY" title="One clean path into your economics." description="Import validated CSV or JSON usage now. Future integrations stay clearly marked until implemented." right={<button className="button button-primary" onClick={props.onImport}><Plus size={15} /> Add data</button>} />
      <div className="integration-status-banner"><div className="integration-status-icon"><Activity size={18} /></div><div><b>MarginLens API is {props.apiHealthy ? "online" : "not responding"}</b><span>{props.apiHealthy ? "Your local workspace is accepting events and saving state." : "Start the local development server, then reconnect."}</span></div><span className="integration-health"><i className={props.apiHealthy ? "status-dot status-dot-green" : "status-dot"} /> {props.apiHealthy ? "HEALTHY" : "OFFLINE"}</span></div>
      <div className="integration-grid">
        <div className="panel integration-card integration-card-primary"><div className="integration-card-head"><div className="integration-brand-icon otel-icon"><Activity size={20} /></div><span className="integration-badge integration-connected"><i /> ACTIVE</span></div><h3>Authenticated CSV / JSON import</h3><p>Choose a usage export, review required fields, and submit it through the protected API. Customer IDs are the join key for unit economics.</p><div className="integration-code"><span>POST</span><code>{window.location.origin}/api/import</code><button onClick={() => void copyEndpoint()} aria-label="Copy import endpoint">{copied ? <Check size={14} /> : <span>Copy</span>}</button></div><div className="integration-card-foot"><span><CheckCircle2 size={14} /> Validated file ingest</span><button onClick={props.onImport}>Import a file <ArrowRight size={13} /></button></div></div>
        <div className="panel integration-card"><div className="integration-card-head"><div className="integration-brand-icon stripe-icon"><span>S</span></div><span className="integration-badge integration-planned">NOT CONNECTED</span></div><h3>Stripe Billing</h3><p>This connector is not implemented. No Stripe data is accessed or transmitted. Any future connection should start read-only and require owner authorization.</p><div className="integration-placeholder"><span className="placeholder-node"><CreditCardIcon /></span><i /><span className="placeholder-node"><Database size={15} /></span><i /><span className="placeholder-node"><Gauge size={15} /></span></div><div className="integration-card-foot"><span><ShieldCheck size={14} /> No external connection</span><span className="planned-copy">Planned</span></div></div>
        <div className="panel integration-card"><div className="integration-card-head"><div className="integration-brand-icon database-icon"><Database size={19} /></div><span className="integration-badge integration-connected"><i /> ACTIVE</span></div><h3>Encrypted local workspace store</h3><p>Workspace changes are AES-256-GCM encrypted before persistence in the configured data directory.</p><div className="store-architecture"><span>Browser + CSRF</span><ArrowRight size={13} /><span>REST API</span><ArrowRight size={13} /><span>Encrypted store</span></div><div className="integration-card-foot"><span><LockKeyIcon /> Local-first persistence</span><button onClick={props.onHelp}>View architecture <ArrowRight size={13} /></button></div></div>
      </div>
      <div className="ingest-note"><span className="ingest-note-icon"><Sparkles size={16} /></span><div><b>Clean, comparable cost data begins at the source.</b><p>Attach a stable customer ID and feature name to every generation. Submit the provider-reported token count and exact cost when available. MarginLens keeps the event fields and calculates account margins locally.</p></div><button className="button button-secondary" onClick={props.onImport}><Upload size={14} /> Import a file</button></div>
    </>
  );
}

function CreditCardIcon() {
  return <span className="credit-card-glyph">▤</span>;
}
function LockKeyIcon() {
  return <span className="tiny-lock">●</span>;
}
function SettingsPage(props: { state: AppState; onSave: (state: AppState) => void; onReset: () => void }) {
  const [name, setName] = useState(props.state.settings.workspaceName);
  const [saved, setSaved] = useState(true);
  const [activeSection, setActiveSection] = useState("profile");
  useEffect(() => setName(props.state.settings.workspaceName), [props.state.settings.workspaceName]);
  const jumpTo = (id: string) => {
    setActiveSection(id);
    document.getElementById("settings-" + id)?.scrollIntoView({ block: "start" });
  };
  const updateFloor = (value: number) => {
    props.onSave({
      ...props.state,
      settings: { ...props.state.settings, marginFloor: value, updatedAt: new Date().toISOString() },
    });
  };
  const saveName = () => {
    const nextName = name.trim().slice(0, 100) || "MarginLens workspace";
    setName(nextName);
    props.onSave({
      ...props.state,
      settings: { ...props.state.settings, workspaceName: nextName, updatedAt: new Date().toISOString() },
    });
    setSaved(true);
  };
  return (
    <>
      <PageHeading eyebrow="WORKSPACE / PREFERENCES" title="Make the signal yours." description="Adjust the assumptions that power your customer margin and recommendation views." />
      <div className="settings-layout">
        <aside className="settings-nav panel"><span className="settings-nav-label">PREFERENCES</span><button className={"settings-nav-item" + (activeSection === "profile" ? " selected" : "")} onClick={() => jumpTo("profile")} onMouseEnter={() => setActiveSection("profile")}><Settings2 size={15} /> General</button><button className={"settings-nav-item" + (activeSection === "margin" ? " selected" : "")} onClick={() => jumpTo("margin")} onMouseEnter={() => setActiveSection("margin")}><Gauge size={15} /> Margin policies</button><button className={"settings-nav-item" + (activeSection === "data" ? " selected" : "")} onClick={() => jumpTo("data")} onMouseEnter={() => setActiveSection("data")}><Database size={15} /> Data & retention</button></aside>
        <div className="settings-content">
          <section className="panel settings-panel" id="settings-profile">
            <div className="settings-section-head"><div><h2>Workspace profile</h2><p>Give this unit-economics space a useful name.</p></div><span className="settings-mark"><Layers3 size={16} /></span></div>
            <label className="field-label">WORKSPACE NAME</label>
            <div className="setting-input-row"><input value={name} maxLength={100} onChange={(event) => { setName(event.target.value); setSaved(false); }} onKeyDown={(event) => { if (event.key === "Enter") saveName(); }} /><button className="button button-secondary" onClick={saveName} disabled={saved}>Save changes</button></div>
            <p className="field-hint">Shown in the workspace selector and saved locally.</p>
          </section>
          <section className="panel settings-panel" id="settings-margin">
            <div className="settings-section-head"><div><h2>Margin floor</h2><p>Accounts under this threshold appear in the at-risk queue.</p></div><span className="settings-mark settings-mark-lime"><ShieldCheck size={16} /></span></div>
            <div className="floor-value-row"><span>Gross margin threshold</span><strong>{props.state.settings.marginFloor}<small>%</small></strong></div>
            <input className="floor-slider" type="range" min="40" max="95" step="1" value={props.state.settings.marginFloor} onChange={(event) => updateFloor(Number(event.target.value))} style={{ "--slider-progress": ((props.state.settings.marginFloor - 40) / 55) * 100 + "%" } as React.CSSProperties} />
            <div className="range-label-row"><span>40% · flexible</span><span>95% · strict</span></div>
            <div className="policy-example"><span className="policy-example-icon"><Sparkles size={14} /></span><span><b>Policy outcome</b><small>{props.state.customers.filter((customer) => {
              const customerEvents = eventsInRange(props.state.events, 30).filter((event) => event.customerId === customer.id);
              const cost = customerEvents.reduce((total, event) => total + event.costUsd, 0);
              const margin = customer.mrrUsd ? ((customer.mrrUsd - cost) / customer.mrrUsd) * 100 : 0;
              return margin < props.state.settings.marginFloor;
            }).length} account(s) will be flagged using current data.</small></span></div>
          </section>
          <section className="panel settings-panel" id="settings-data">
            <div className="settings-section-head"><div><h2>Demo model pricing</h2><p>Imported events with cost_usd use the submitted value. These rates only apply when cost is omitted.</p></div><span className="settings-mark settings-mark-purple"><Cpu size={16} /></span></div>
            <div className="pricing-list"><div><span>gpt-4o</span><small>$2.50 input / $10.00 output per 1M tokens</small></div><div><span>gpt-4o-mini</span><small>$0.15 input / $0.60 output per 1M tokens</small></div><div><span>claude-3-5-sonnet</span><small>$3.00 input / $15.00 output per 1M tokens</small></div><div><span>gemini-2-5-flash</span><small>$0.30 input / $2.50 output per 1M tokens</small></div></div>
            <p className="field-hint">Illustrative pricing for the demo. Costs are captured at import time and do not change when this code is updated.</p>
          </section>
          <section className="panel settings-panel reset-panel" id="settings-retention">
            <div><h2>Restore demo data</h2><p>Replace the current local workspace with the original sample customers and recommendations.</p></div><button className="button button-danger-light" onClick={props.onReset}><RefreshCw size={14} /> Restore workspace</button>
          </section>
          <p className="settings-security-note"><ShieldCheck size={15} /> Owner-only access is enabled. Workspace state is encrypted at rest; production also requires HTTPS, a verified custom domain, and separately managed secrets.</p>
        </div>
      </div>
    </>
  );
}

function ImportModal(props: { onClose: () => void; onImport: (file: File) => Promise<void> }) {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseFile = (selected: File | undefined) => {
    if (!selected) return;
    if (selected.size > 5 * 1024 * 1024) {
      setError("Choose a file smaller than 5 MB.");
      return;
    }
    setFile(selected);
    setError("");
  };
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await props.onImport(file);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The file could not be read.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <ModalShell onClose={props.onClose} wide={false}>
      <div className="modal-header"><div className="modal-icon"><FileUp size={18} /></div><button className="icon-button" aria-label="Close import dialog" onClick={props.onClose}><X size={17} /></button></div>
      <p className="eyebrow">DATA INGESTION</p><h2 className="modal-title">Bring your usage into focus.</h2><p className="modal-copy">Import a CSV or JSON file to update this workspace. The original demo remains available as a downloadable sample.</p>
      <button className={"dropzone" + (dragging ? " dropzone-active" : "")} onClick={() => inputRef.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files[0]); }}>
        <input ref={inputRef} type="file" accept=".csv,.json,text/csv,application/json" onChange={(event) => chooseFile(event.target.files?.[0])} hidden />
        <span className="dropzone-icon"><Upload size={19} /></span>
        {file ? <><b>{file.name}</b><small>{(file.size / 1024).toFixed(0)} KB · ready to import</small></> : <><b>Drop a file here, or browse</b><small>CSV or JSON · max 5 MB · up to 5,000 rows</small></>}
      </button>
      {error && <p className="form-error">{error}</p>}
      <div className="import-schema"><span>REQUIRED FIELDS</span><p><code>customer_id</code> <code>customer_name</code> <code>input_tokens</code> <code>output_tokens</code></p><small>Optional: model, feature, request_count, revenue_usd, cost_usd, recorded_at, event_id.</small></div>
      <div className="modal-actions modal-actions-split"><button className="text-button" onClick={downloadCsvSample}><Download size={14} /> Download sample CSV</button><button className="button button-primary" disabled={!file || busy} onClick={() => void submit()}>{busy ? <><RefreshCw size={14} className="spin" /> Importing…</> : <>Import data <ArrowRight size={14} /></>}</button></div>
    </ModalShell>
  );
}

function CustomerDrawer(props: { customer: CustomerMetrics; state: AppState; onClose: () => void; onScan: () => void }) {
  const events = eventsInRange(props.state.events, 30).filter((event) => event.customerId === props.customer.id);
  const modelMap = new Map<string, number>();
  const featureMap = new Map<string, number>();
  events.forEach((event) => {
    modelMap.set(event.model, (modelMap.get(event.model) || 0) + event.costUsd);
    featureMap.set(event.feature, (featureMap.get(event.feature) || 0) + event.costUsd);
  });
  const models = [...modelMap.entries()].sort((a, b) => b[1] - a[1]);
  const features = [...featureMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <div className="drawer-backdrop" onClick={props.onClose}>
      <aside className="customer-drawer" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-topline"><span className="eyebrow">CUSTOMER PROFILE / 30D</span><button className="icon-button" aria-label="Close customer profile" onClick={props.onClose}><X size={17} /></button></div>
        <div className="drawer-identity"><span className="customer-glyph drawer-glyph" style={{ "--customer-color": props.customer.color } as React.CSSProperties}>{props.customer.name.slice(0, 1)}</span><div><h2>{props.customer.name}</h2><span>{props.customer.segment} <i>·</i> {props.customer.plan}</span></div><span className={"status-pill " + (props.customer.margin < props.state.settings.marginFloor ? "status-review" : "status-approved")}>{props.customer.margin < props.state.settings.marginFloor ? "Below floor" : "Healthy"}</span></div>
        <div className="drawer-kpis"><div><span>MONTHLY REVENUE</span><b>{currency(props.customer.mrrUsd)}</b></div><div><span>INFERENCE COST</span><b>{currency(props.customer.costUsd)}</b></div><div><span>GROSS MARGIN</span><b className={props.customer.margin < props.state.settings.marginFloor ? "text-coral" : "text-lime"}>{percent(props.customer.margin)}</b></div></div>
        <div className="drawer-section">
          <div className="drawer-section-heading"><h3>Cost by model</h3><span>last 30 days</span></div>
          {models.map(([name, value], index) => <div className="breakdown-row" key={name}><span className={"model-color model-color-" + index} /><span>{name}</span><b>{currency(value)}</b><i>{props.customer.costUsd > 0 ? percent((value / props.customer.costUsd) * 100, 0) : "0%"}</i></div>)}
          {models.length === 0 && <p className="drawer-empty">No model events for this customer in the selected window.</p>}
        </div>
        <div className="drawer-section feature-section">
          <div className="drawer-section-heading"><h3>Feature cost drivers</h3><span>ranked by cost</span></div>
          {features.map(([name, value]) => <div className="feature-row" key={name}><div><span>{name}</span><i style={{ width: (props.customer.costUsd ? (value / props.customer.costUsd) * 100 : 0) + "%" }} /></div><b>{currency(value)}</b></div>)}
        </div>
        <div className="drawer-usage-row"><div><span>REQUESTS</span><b>{compactNumber(props.customer.requests)}</b></div><div><span>INPUT TOKENS</span><b>{compactNumber(props.customer.inputTokens)}</b></div><div><span>OUTPUT TOKENS</span><b>{compactNumber(props.customer.outputTokens)}</b></div></div>
        <div className="drawer-note"><Sparkles size={15} /><span><b>MarginLens scan</b><small>Compare this account against the {percent(props.state.settings.marginFloor)} workspace floor and surface a traceable review.</small></span></div>
        <button className="button button-primary drawer-scan-button" onClick={props.onScan}><WandSparkles size={15} /> Run customer margin scan <ArrowRight size={14} /></button>
      </aside>
    </div>
  );
}

function RecommendationDialog(props: { recommendation: Recommendation; customer: string; onClose: () => void; onUpdate: (id: string, status: RecommendationStatus) => void }) {
  const recommendation = props.recommendation;
  return (
    <ModalShell onClose={props.onClose} wide>
      <div className="modal-header"><div className="modal-icon modal-icon-purple"><WandSparkles size={18} /></div><button className="icon-button" aria-label="Close recommendation" onClick={props.onClose}><X size={17} /></button></div>
      <p className="eyebrow">{recommendation.category.toUpperCase()} / HUMAN REVIEW</p><h2 className="modal-title">{recommendation.title}</h2><p className="modal-copy">{recommendation.description}</p>
      <div className="recommendation-detail-summary"><div><span>ACCOUNT</span><b>{props.customer}</b></div><div><span>ESTIMATED SAVINGS</span><b className="text-lime">{currency(recommendation.monthlySavingsUsd)}<small>/mo</small></b></div><div><span>CONFIDENCE</span><b>{recommendation.confidence}%</b></div></div>
      <div className="evidence-block"><div className="evidence-heading"><span><ShieldCheck size={15} /> Evidence behind this recommendation</span><span>TRACEABLE INPUTS</span></div><ul>{recommendation.evidence.map((evidence, index) => <li key={index}><CheckCircle2 size={14} /><span>{evidence}</span></li>)}</ul></div>
      <div className="simulation-callout"><span className="simulation-icon"><Activity size={15} /></span><span><b>Simulation only — production remains unchanged.</b><small>Approving adds this forecast to your rollout queue. It does not modify customer billing, prompts, or model routing.</small></span></div>
      <div className="modal-actions modal-actions-end">
        <span className={"status-pill status-" + recommendation.status}>{titleCase(recommendation.status)}</span>
        <div className="modal-action-spacer" />
        {recommendation.status !== "dismissed" && <button className="button button-secondary" onClick={() => props.onUpdate(recommendation.id, "dismissed")}>Dismiss</button>}
        {recommendation.status !== "approved" && recommendation.status !== "dismissed" && <button className="button button-primary" onClick={() => props.onUpdate(recommendation.id, "approved")}><Check size={14} /> Approve simulation</button>}
        {recommendation.status === "approved" && <span className="approved-confirm"><CheckCircle2 size={15} /> In rollout queue</span>}
        {recommendation.status === "dismissed" && <button className="button button-secondary" onClick={() => props.onUpdate(recommendation.id, "ready")}>Restore to queue</button>}
      </div>
    </ModalShell>
  );
}

function ConfirmModal(props: { title: string; description: string; confirmText: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <ModalShell onClose={props.onCancel}>
      <div className="modal-header"><div className="modal-icon"><RefreshCw size={17} /></div><button className="icon-button" aria-label="Close confirmation" onClick={props.onCancel}><X size={17} /></button></div>
      <p className="eyebrow">WORKSPACE ACTION</p><h2 className="modal-title">{props.title}</h2><p className="modal-copy">{props.description}</p>
      <div className="modal-actions modal-actions-end"><button className="button button-secondary" onClick={props.onCancel}>Cancel</button><button className="button button-danger" onClick={props.onConfirm}>{props.confirmText}</button></div>
    </ModalShell>
  );
}

function ModalShell(props: { children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) props.onClose(); }}><section className={"modal-card" + (props.wide ? " modal-card-wide" : "")}>{props.children}</section></div>;
}

function CommandPalette(props: { query: string; setQuery: (query: string) => void; inputRef: React.RefObject<HTMLInputElement | null>; state: AppState; onClose: () => void; onNavigate: (view: View) => void; onCustomer: (id: string) => void; onImport: () => void }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const query = props.query.toLowerCase();
  const navOptions = (Object.keys(viewNames) as View[])
    .filter((view) => viewNames[view].toLowerCase().includes(query))
    .map((view) => ({ id: "view-" + view, label: viewNames[view], detail: "Navigate to workspace", icon: <Layers3 size={15} />, action: () => props.onNavigate(view) }));
  const customerOptions = props.state.customers
    .filter((customer) => customer.name.toLowerCase().includes(query))
    .slice(0, 4)
    .map((customer) => ({ id: "customer-" + customer.id, label: customer.name, detail: customer.segment, icon: <Users size={15} />, action: () => { props.onClose(); props.onCustomer(customer.id); } }));
  const importOption = "import usage".includes(query) || "import".includes(query)
    ? [{ id: "import", label: "Import usage data", detail: "CSV or JSON", icon: <Upload size={15} />, action: props.onImport }]
    : [];
  const options = [...importOption, ...navOptions, ...customerOptions].slice(0, 8);
  useEffect(() => setActiveIndex(0), [props.query]);
  return (
    <ModalShell onClose={props.onClose}>
      <div className="command-search"><Search size={18} /><input ref={props.inputRef} value={props.query} onChange={(event) => props.setQuery(event.target.value)} onKeyDown={(event) => {
        if (event.key === "ArrowDown" && options.length > 0) { event.preventDefault(); setActiveIndex((index) => (index + 1) % options.length); }
        if (event.key === "ArrowUp" && options.length > 0) { event.preventDefault(); setActiveIndex((index) => (index - 1 + options.length) % options.length); }
        if (event.key === "Enter") { event.preventDefault(); options[activeIndex]?.action(); }
      }} placeholder="Search customers, pages, actions…" /><kbd>ESC</kbd></div>
      <div className="command-results"><span className="command-section-label">{query ? "MATCHING RESULTS" : "QUICK ACTIONS"}</span>{options.map((option, index) => <button className={index === activeIndex ? "command-option-active" : ""} key={option.id} onMouseEnter={() => setActiveIndex(index)} onClick={option.action}><span className="command-option-icon">{option.icon}</span><span><b>{option.label}</b><small>{option.detail}</small></span><ArrowRight size={14} /></button>)}{options.length === 0 && <div className="command-empty">No matching customers or actions.</div>}</div>
      <div className="command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> to navigate</span><span><kbd>↵</kbd> to select</span></div>
    </ModalShell>
  );
}

function EmptyState(props: { icon: React.ReactNode; title: string; text: string }) {
  return <div className="empty-state"><span className="empty-state-icon">{props.icon}</span><b>{props.title}</b><small>{props.text}</small></div>;
}

export default App;
