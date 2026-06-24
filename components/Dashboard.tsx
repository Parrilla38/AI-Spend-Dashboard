"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  Activity,
  BrainCircuit,
  CalendarDays,
  CircleDollarSign,
  DatabaseZap,
  Download,
  Gauge,
  Grid2X2,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UsersRound,
  WalletCards,
  Zap
} from "lucide-react";
import type { Budget, DashboardSummary, Plan, Provider, SessionReview, TaskCategory } from "@/lib/types";

type View = "dashboard" | "timeline" | "models" | "projects" | "sessions" | "skills" | "performance" | "budgets" | "settings" | "export";
type Range = DashboardSummary["range"];
type NavItemDef = { id: View; label: string; icon: React.ReactNode };

const dayLabels = ["Dom", "Lun", "Mar", "Mie", "Jue", "Vie", "Sab"];
const taskLabels: Record<TaskCategory, string> = {
  codigo: "Codigo",
  debugging: "Debugging",
  "diseno-ui": "Diseno UI",
  documentos: "Documentos",
  investigacion: "Investigacion",
  datos: "Datos",
  automatizacion: "Automatizacion",
  estrategia: "Estrategia",
  otro: "Otro"
};
let activeUsdToEur = 0.92;

export default function Dashboard() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState("");
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [range, setRange] = useState<Range>("month");
  const [query, setQuery] = useState("");
  const [planName, setPlanName] = useState("");
  const [planProvider, setPlanProvider] = useState<Provider>("anthropic");
  const [planCost, setPlanCost] = useState("");
  const [budgetScope, setBudgetScope] = useState<"global" | Provider>("global");
  const [budgetCost, setBudgetCost] = useState("");
  const [budgetAlert, setBudgetAlert] = useState("80");
  const [usdToEur, setUsdToEur] = useState("0.92");

  async function refresh() {
    const response = await fetch(`/api/summary?range=${range}`, { cache: "no-store" });
    const json = (await response.json()) as DashboardSummary;
    activeUsdToEur = json.settings.usdToEur;
    setUsdToEur(String(json.settings.usdToEur));
    setData(json);
    setLoading(false);
  }

  async function sync() {
    setSyncing(true);
    setStatus("Sincronizando logs locales de Claude y Codex...");
    const response = await fetch("/api/sync", { method: "POST" });
    const result = (await response.json()) as { scannedFiles: number; insertedEvents: number; insertedSkillMentions: number; durationMs: number };
    setStatus(
      `Sincronizados ${result.scannedFiles} archivos, ${result.insertedEvents} eventos y ${result.insertedSkillMentions} menciones de skills en ${(result.durationMs / 1000).toFixed(1)}s.`
    );
    await refresh();
    setSyncing(false);
  }

  async function savePlan() {
    if (!planName.trim() || Number(planCost) <= 0) {
      setStatus("Mete primero nombre del plan y coste mensual real.");
      return;
    }
    await fetch("/api/plans", {
      method: "POST",
      body: JSON.stringify({
        name: planName.trim(),
        provider: planProvider,
        monthlyUsd: Number(planCost),
        activeSince: new Date().toISOString().slice(0, 10)
      })
    });
    setPlanName("");
    setPlanCost("");
    setStatus("Suscripcion real guardada.");
    await refresh();
  }

  async function saveBudget() {
    if (Number(budgetCost) <= 0) {
      setStatus("Mete primero un presupuesto mensual real.");
      return;
    }
    await fetch("/api/budgets", {
      method: "POST",
      body: JSON.stringify({ scope: budgetScope, monthlyUsd: Number(budgetCost), alertAtPercent: Number(budgetAlert || 80) })
    });
    setBudgetCost("");
    setStatus("Presupuesto real guardado.");
    await refresh();
  }

  async function saveSettings() {
    const value = Number(usdToEur);
    if (!Number.isFinite(value) || value <= 0) {
      setStatus("Mete una tasa USD a EUR valida.");
      return;
    }
    await fetch("/api/settings", {
      method: "POST",
      body: JSON.stringify({ usdToEur: value })
    });
    setStatus("Tasa USD a EUR guardada.");
    await refresh();
  }

  async function saveReview(review: SessionReview) {
    await fetch("/api/session-reviews", {
      method: "POST",
      body: JSON.stringify(review)
    });
    setStatus("Valoracion de sesion guardada.");
    await refresh();
  }

  async function removePlan(id: number) {
    await fetch(`/api/plans?id=${id}`, { method: "DELETE" });
    setStatus("Plan eliminado.");
    await refresh();
  }

  async function removeBudget(id: number) {
    await fetch(`/api/budgets?id=${id}`, { method: "DELETE" });
    setStatus("Presupuesto eliminado.");
    await refresh();
  }

  function exportCsv(kind: "models" | "projects" | "timeseries" | "sessions" | "skills" | "performance") {
    if (!data) return;
    const rows =
      kind === "models"
        ? data.byModel
        : kind === "projects"
          ? data.byProject
          : kind === "sessions"
            ? data.sessions
            : kind === "skills"
              ? data.bySkill
              : kind === "performance"
                ? data.taskModelPerformance
                : data.timeseries;
    if (rows.length === 0) {
      setStatus("No hay filas para exportar.");
      return;
    }
    const keys = Object.keys(rows[0] as Record<string, unknown>);
    const csv = [keys.join(","), ...rows.map((row) => keys.map((key) => csvCell((row as Record<string, unknown>)[key])).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ai-spend-${kind}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus(`Exportadas ${rows.length} filas de ${kind} desde datos reales sincronizados.`);
  }

  useEffect(() => {
    refresh().catch((error) => {
      setStatus(error instanceof Error ? error.message : "No se pudo cargar el panel.");
      setLoading(false);
    });
  }, [range]);

  const nav = useMemo<NavItemDef[]>(
    () => [
      { id: "dashboard", label: "Panel", icon: <LayoutDashboard size={23} /> },
      { id: "timeline", label: "Tiempo", icon: <CalendarDays size={23} /> },
      { id: "models", label: "Modelos", icon: <Grid2X2 size={23} /> },
      { id: "projects", label: "Proyectos", icon: <UsersRound size={23} /> },
      { id: "sessions", label: "Sesiones", icon: <Activity size={23} /> },
      { id: "skills", label: "Skills", icon: <BrainCircuit size={23} /> },
      { id: "performance", label: "Rendimiento", icon: <Trophy size={23} /> },
      { id: "budgets", label: "Presupuestos", icon: <Gauge size={23} /> },
      { id: "settings", label: "Ajustes", icon: <Settings size={23} /> },
      { id: "export", label: "Exportar", icon: <Download size={23} /> }
    ],
    []
  );

  const filteredModels = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.byModel ?? []).filter((row) => !needle || row.model.toLowerCase().includes(needle) || row.provider.includes(needle));
  }, [data, query]);

  const filteredProjects = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.byProject ?? []).filter((row) => !needle || row.project.toLowerCase().includes(needle));
  }, [data, query]);

  const barDays = useMemo(() => {
    const recent = data?.timeseries.slice(-7) ?? [];
    const max = Math.max(1, ...recent.map((row) => row.tokens));
    return recent.map((row, index) => ({
      label: dayLabels[new Date(`${row.date}T00:00:00`).getDay()].slice(0, 1),
      height: Math.max(32, (row.tokens / max) * 150),
      active: index === recent.length - 1
    }));
  }, [data]);

  if (loading) {
    return (
      <main className="app-shell">
        <aside className="sidebar skeleton" />
        <section className="main">
          <div className="card panel">Cargando gasto local real...</div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <Sidebar nav={nav} activeView={activeView} setActiveView={setActiveView} />
      <section className="main">
        <div className="topbar">
          <label className="search">
            <Search size={24} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar proyecto, modelo, proveedor" aria-label="Buscar datos sincronizados" />
          </label>
          <div className="account">
            <button className="icon-button" aria-label="Abrir ajustes" title="Ajustes" onClick={() => setActiveView("settings")}>
              <SlidersHorizontal size={22} />
            </button>
            <button className="icon-button" aria-label="Abrir presupuestos" title="Presupuestos" onClick={() => setActiveView("budgets")}>
              <WalletCards size={22} />
            </button>
            <div className="avatar">AI</div>
            <div>
              <div className="row-title">Gasto local</div>
              <div className="mini">{compact(data?.totals.events)} eventos reales</div>
            </div>
          </div>
        </div>

        <div className="mobile-nav" aria-label="Mobile navigation">
          {nav.map((item) => (
            <button key={item.id} className={activeView === item.id ? "active" : ""} onClick={() => setActiveView(item.id)}>
              {item.label}
            </button>
          ))}
        </div>

        <div className="hero-row">
          <div>
            <h1>{viewTitle(activeView)}</h1>
            <p>{viewSubtitle(activeView)}</p>
          </div>
          <div className="actions">
            <div className="segmented" aria-label="Rango temporal">
              {(["today", "week", "month", "total"] as Range[]).map((item) => (
                <button key={item} className={range === item ? "active" : ""} onClick={() => setRange(item)}>
                  {rangeLabel(item)}
                </button>
              ))}
            </div>
            <button className="btn primary" onClick={sync} disabled={syncing}>
              <DatabaseZap size={20} />
              {syncing ? "Sincronizando" : "Sincronizar"}
            </button>
            <button className="btn" onClick={refresh}>
              <Activity size={20} />
              Actualizar
            </button>
          </div>
        </div>

        {activeView === "dashboard" ? (
          <Overview data={data} barDays={barDays} filteredModels={filteredModels} filteredProjects={filteredProjects} />
        ) : null}
        {activeView === "timeline" ? <TimelineView data={data} barDays={barDays} /> : null}
        {activeView === "models" ? <ModelsView rows={filteredModels} query={query} /> : null}
        {activeView === "projects" ? <ProjectsView rows={filteredProjects} query={query} /> : null}
        {activeView === "sessions" ? <SessionsView data={data} query={query} saveReview={saveReview} /> : null}
        {activeView === "skills" ? <SkillsView data={data} query={query} /> : null}
        {activeView === "performance" ? <PerformanceView data={data} query={query} /> : null}
        {activeView === "budgets" ? (
          <BudgetsView
            data={data}
            budgetScope={budgetScope}
            budgetCost={budgetCost}
            budgetAlert={budgetAlert}
            setBudgetScope={setBudgetScope}
            setBudgetCost={setBudgetCost}
            setBudgetAlert={setBudgetAlert}
            saveBudget={saveBudget}
            removeBudget={removeBudget}
          />
        ) : null}
        {activeView === "settings" ? (
          <SettingsView
            data={data}
            planName={planName}
            planProvider={planProvider}
            planCost={planCost}
            setPlanName={setPlanName}
            setPlanProvider={setPlanProvider}
            setPlanCost={setPlanCost}
            savePlan={savePlan}
            removePlan={removePlan}
            usdToEur={usdToEur}
            setUsdToEur={setUsdToEur}
            saveSettings={saveSettings}
          />
        ) : null}
        {activeView === "export" ? <ExportView data={data} exportCsv={exportCsv} /> : null}

        <div className="status global-status">
          {status || "Todos los totales salen de logs JSONL sincronizados de Claude Code y Codex. Planes y presupuestos quedan vacios hasta que metas valores reales."}
          {data?.unknownModels.length ? <span> Falta precio: {data.unknownModels.join(", ")}.</span> : null}
        </div>
      </section>
    </main>
  );
}

function Overview({
  data,
  barDays,
  filteredModels,
  filteredProjects
}: {
  data: DashboardSummary | null;
  barDays: Array<{ label: string; height: number; active: boolean }>;
  filteredModels: DashboardSummary["byModel"];
  filteredProjects: DashboardSummary["byProject"];
}) {
  const topBudget = data?.budgets[0];
  return (
    <div className="grid">
      <Metric green span="3" title="Gasto API-equivalente" value={money(data?.totals.monthCostUsd)} note={`${money(data?.totals.todayCostUsd)} hoy`} />
      <Metric span="3" title="Tokens totales" value={compact(data?.totals.tokens)} note={`${compact(data?.totals.cacheTokens)} tokens cache`} />
      <Metric span="3" title="Sesiones" value={compact(data?.totals.sessions)} note={`${compact(data?.totals.events)} eventos de uso`} />
      <Metric span="3" title="Prediccion mes" value={money(data?.totals.projectedMonthUsd)} note={`${money(data?.totals.avgDailyMonthUsd)} media diaria`} />
      <SpendChart data={data?.timeseries ?? []} />
      <BudgetCard budget={topBudget} />
      <ProvidersCard data={data?.providerSplit ?? []} />
      <UsageRhythm barDays={barDays} />
      <ModelsCard rows={filteredModels.slice(0, 5)} />
      <ProjectsCard rows={filteredProjects.slice(0, 5)} />
      <SessionsCard rows={data?.sessions.slice(0, 5) ?? []} />
      <HeatmapCard data={data?.heatmap ?? []} />
      <CalendarCard data={data?.calendar ?? []} />
      <PlansCard plans={data?.plans ?? []} />
      <TokenBreakdown data={data} />
    </div>
  );
}

function TimelineView({ data, barDays }: { data: DashboardSummary | null; barDays: Array<{ label: string; height: number; active: boolean }> }) {
  return (
    <div className="grid">
      <SpendChart data={data?.timeseries ?? []} wide />
      <UsageRhythm barDays={barDays} wide />
      <HeatmapCard data={data?.heatmap ?? []} wide />
    </div>
  );
}

function ModelsView({ rows, query }: { rows: DashboardSummary["byModel"]; query: string }) {
  return (
    <div className="grid">
      <section className="card panel span-12">
        <h2>Modelos desde logs sincronizados</h2>
        <DataRows
          empty={`Ningun modelo coincide con "${query}".`}
          rows={rows}
          render={(row) => (
            <div className="data-row" key={row.model}>
              <div>
                <div className="row-title">{row.model}</div>
                <div className="mini">{row.provider} | {compact(row.tokens)} tokens | {row.sessions} sesiones | {row.events} eventos</div>
              </div>
              <span className="pill">{money(row.costUsd)}</span>
            </div>
          )}
        />
      </section>
    </div>
  );
}

function ProjectsView({ rows, query }: { rows: DashboardSummary["byProject"]; query: string }) {
  return (
    <div className="grid">
      <section className="card panel span-12">
        <h2>Proyectos desde rutas locales</h2>
        <DataRows
          empty={`Ningun proyecto coincide con "${query}".`}
          rows={rows}
          render={(row) => (
            <div className="data-row" key={row.project}>
              <div>
                <div className="project-title">{prettyProject(row.project)}</div>
                <div className="project-path">{row.project}</div>
                <div className="mini">{compact(row.tokens)} tokens | Anthropic {money(row.anthropic)} | OpenAI {money(row.openai)}</div>
              </div>
              <span className="pill">{money(row.costUsd)}</span>
            </div>
          )}
        />
      </section>
      <ProjectComparison rows={rows} wide />
      <ComparisonsCard rows={rows} />
    </div>
  );
}

function SessionsView({ data, query, saveReview }: { data: DashboardSummary | null; query: string; saveReview(review: SessionReview): void }) {
  const needle = query.trim().toLowerCase();
  const rows = (data?.sessions ?? []).filter(
    (row) =>
      !needle ||
      row.project.toLowerCase().includes(needle) ||
      row.model.toLowerCase().includes(needle) ||
      row.skills.some((skill) => skill.skill.toLowerCase().includes(needle)) ||
      taskLabels[row.review.task].toLowerCase().includes(needle)
  );
  return (
    <div className="grid">
      <section className="card panel span-12">
        <h2>Sesiones mas caras</h2>
        <DataRows
          empty="No hay sesiones para este filtro."
          rows={rows}
          render={(row) => (
            <details className="session-row" key={row.sessionId}>
              <summary>
                <span>
                  <strong>{prettyProject(row.project)}</strong>
                  <span className="mini"> {row.model} | {row.provider}</span>
                </span>
                <span className="pill">{money(row.costUsd)}</span>
              </summary>
              <div className="session-detail">
                <div>ID: {row.sessionId}</div>
                <div>Inicio: {formatDate(row.startTs)}</div>
                <div>Fin: {formatDate(row.endTs)}</div>
                <div>{compact(row.tokens)} tokens | {row.events} eventos</div>
                <div className="chip-row">
                  {row.skills.map((skill) => (
                    <span className={`pill confidence-${skill.confidence.replaceAll(" ", "-")}`} key={`${row.sessionId}-${skill.skill}`}>
                      {skill.skill} · {skill.confidence}
                    </span>
                  ))}
                </div>
                <SessionReviewEditor sessionId={row.sessionId} review={row.review} onSave={saveReview} />
              </div>
            </details>
          )}
        />
      </section>
    </div>
  );
}

function SkillsView({ data, query }: { data: DashboardSummary | null; query: string }) {
  const needle = query.trim().toLowerCase();
  const rows = (data?.bySkill ?? []).filter((row) => !needle || row.skill.toLowerCase().includes(needle) || row.models.some((model) => model.toLowerCase().includes(needle)));
  return (
    <div className="grid">
      <section className="card panel span-12">
        <h2>Gasto por skill</h2>
        <DataRows
          empty="No hay skills detectadas para este filtro."
          rows={rows}
          render={(row) => (
            <div className="data-row skill-row" key={row.skill}>
              <div>
                <div className="row-title">{row.skill}</div>
                <div className="mini">
                  {row.confidence} | {row.sessions} sesiones | {compact(row.tokens)} tokens | modelos: {row.models.join(", ") || "sin modelo"}
                </div>
                <div className="progress skill-progress" aria-label={`${row.skill} quality`}>
                  <span style={{ width: `${Math.max(2, ((row.avgRating ?? 0) / 5) * 100)}%` }} />
                </div>
              </div>
              <span className="pill">{money(row.costUsd)}</span>
              <span className="pill">{row.avgRating ? `${row.avgRating}/5` : "Sin valorar"}</span>
            </div>
          )}
        />
      </section>
      <section className="card panel span-6">
        <h2>Cobertura de valoraciones</h2>
        <div className="metric-value small-value">{data?.reviewCoverage.percent ?? 0}%</div>
        <p className="muted">
          {data?.reviewCoverage.reviewed ?? 0} de {data?.reviewCoverage.sessions ?? 0} sesiones valoradas.
        </p>
        <div className="progress" aria-label="Review coverage">
          <span style={{ width: `${Math.min(100, data?.reviewCoverage.percent ?? 0)}%` }} />
        </div>
      </section>
      <section className="card panel span-6">
        <h2>Lectura honesta</h2>
        <p className="muted">
          El coste por skill es estimado por sesion completa. Si una sesion no deja una skill clara en el log, queda marcada como sin skill detectada.
        </p>
      </section>
    </div>
  );
}

function SessionReviewEditor({ sessionId, review, onSave }: { sessionId: string; review: SessionReview; onSave(review: SessionReview): void }) {
  const [task, setTask] = useState<TaskCategory>(review.task);
  const [rating, setRating] = useState(review.rating);
  const [outcome, setOutcome] = useState(review.outcome);
  const [note, setNote] = useState(review.note);

  useEffect(() => {
    setTask(review.task);
    setRating(review.rating);
    setOutcome(review.outcome);
    setNote(review.note);
  }, [review]);

  return (
    <div className="review-editor">
      <div className="review-stars" aria-label="Valoracion de resultado">
        {[1, 2, 3, 4, 5].map((value) => (
          <button key={value} className={value <= rating ? "active" : ""} onClick={() => setRating(value)} aria-label={`${value} estrellas`}>
            <Star size={18} fill={value <= rating ? "currentColor" : "none"} />
          </button>
        ))}
        <button className="clear-rating" onClick={() => setRating(0)}>
          Limpiar
        </button>
      </div>
      <div className="form-grid review-grid">
        <select className="field" value={task} onChange={(event) => setTask(event.target.value as TaskCategory)} aria-label="Tarea de la sesion">
          {(Object.keys(taskLabels) as TaskCategory[]).map((item) => (
            <option value={item} key={item}>
              {taskLabels[item]}
            </option>
          ))}
        </select>
        <input className="field" value={outcome} onChange={(event) => setOutcome(event.target.value)} placeholder="Resultado real conseguido" aria-label="Resultado real" />
        <input className="field" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Nota corta" aria-label="Nota de valoracion" />
        <button className="btn" onClick={() => onSave({ sessionId, task, rating, outcome, note, updatedAt: new Date().toISOString() })}>
          <Star size={18} />
          Guardar valoracion
        </button>
      </div>
    </div>
  );
}

function PerformanceView({ data, query }: { data: DashboardSummary | null; query: string }) {
  const needle = query.trim().toLowerCase();
  const performance = (data?.taskModelPerformance ?? []).filter(
    (row) => !needle || taskLabels[row.task].toLowerCase().includes(needle) || row.model.toLowerCase().includes(needle) || row.provider.includes(needle)
  );
  const recommendations = (data?.recommendations ?? []).filter(
    (row) => !needle || taskLabels[row.task].toLowerCase().includes(needle) || row.model.toLowerCase().includes(needle) || row.provider.includes(needle)
  );
  return (
    <div className="grid">
      <section className="card panel span-12">
        <h2>Mejor modelo por tarea</h2>
        <DataRows
          empty="Faltan datos para recomendar modelos."
          rows={recommendations}
          render={(row) => (
            <div className="data-row" key={`${row.task}-${row.model}`}>
              <div>
                <div className="row-title">{taskLabels[row.task]} · {row.model}</div>
                <div className="mini">{row.reason}</div>
              </div>
              <span className="pill">{row.confidence}</span>
              <span className="pill">{row.avgRating ? `${row.avgRating}/5` : "Sin rating"}</span>
            </div>
          )}
        />
      </section>
      <section className="card panel span-12">
        <h2>Comparativa tarea/modelo</h2>
        <DataRows
          empty="No hay comparativa para este filtro."
          rows={performance}
          render={(row) => (
            <div className="data-row" key={`${row.task}-${row.model}`}>
              <div>
                <div className="row-title">{taskLabels[row.task]} · {row.model}</div>
                <div className="mini">
                  {row.provider} | {row.sessions} sesiones | {row.reviewedSessions} valoradas | media tokens {compact(row.avgTokens)}
                </div>
              </div>
              <span className="pill">{row.avgRating ? `${row.avgRating}/5` : "Faltan datos"}</span>
              <span className="pill">{money(row.avgCostUsd)} media</span>
            </div>
          )}
        />
      </section>
    </div>
  );
}

function BudgetsView({
  data,
  budgetScope,
  budgetCost,
  budgetAlert,
  setBudgetScope,
  setBudgetCost,
  setBudgetAlert,
  saveBudget,
  removeBudget
}: {
  data: DashboardSummary | null;
  budgetScope: "global" | Provider;
  budgetCost: string;
  budgetAlert: string;
  setBudgetScope(value: "global" | Provider): void;
  setBudgetCost(value: string): void;
  setBudgetAlert(value: string): void;
  saveBudget(): void;
  removeBudget(id: number): void;
}) {
  return (
    <div className="grid">
      <section className="card panel span-6">
        <h2>Anadir presupuesto real</h2>
        <div className="form-grid controls-grid">
          <select className="field" value={budgetScope} onChange={(event) => setBudgetScope(event.target.value as "global" | Provider)} aria-label="Budget scope">
            <option value="global">Global</option>
            <option value="anthropic">Anthropic</option>
            <option value="openai">OpenAI</option>
          </select>
          <input className="field" value={budgetCost} onChange={(event) => setBudgetCost(event.target.value)} placeholder="USD base mensuales" inputMode="decimal" aria-label="Presupuesto mensual" />
          <input className="field" value={budgetAlert} onChange={(event) => setBudgetAlert(event.target.value)} placeholder="Alerta %" inputMode="decimal" aria-label="Porcentaje de alerta" />
          <button className="btn" onClick={saveBudget}>
            <WalletCards size={18} />
            Guardar
          </button>
        </div>
      </section>
      <section className="card panel span-6">
        <h2>Presupuestos actuales</h2>
        {data?.budgets.length ? (
          <div className="table-list">
            {data.budgets.map((budget) => (
              <BudgetLine key={budget.id} budget={budget} onDelete={() => removeBudget(budget.id)} />
            ))}
          </div>
        ) : (
          <EmptyState title="Sin presupuestos" text="Anade tu limite mensual real; el progreso usa el gasto sincronizado del mes." />
        )}
      </section>
    </div>
  );
}

function SettingsView({
  data,
  planName,
  planProvider,
  planCost,
  usdToEur,
  setPlanName,
  setPlanProvider,
  setPlanCost,
  setUsdToEur,
  savePlan,
  removePlan,
  saveSettings
}: {
  data: DashboardSummary | null;
  planName: string;
  planProvider: Provider;
  planCost: string;
  usdToEur: string;
  setPlanName(value: string): void;
  setPlanProvider(value: Provider): void;
  setPlanCost(value: string): void;
  setUsdToEur(value: string): void;
  savePlan(): void;
  removePlan(id: number): void;
  saveSettings(): void;
}) {
  return (
    <div className="grid">
      <section className="card panel span-6">
        <h2>Anadir suscripcion real</h2>
        <div className="form-grid controls-grid">
          <input className="field" value={planName} onChange={(event) => setPlanName(event.target.value)} placeholder="Nombre del plan" aria-label="Nombre del plan" />
          <select className="field" value={planProvider} onChange={(event) => setPlanProvider(event.target.value as Provider)} aria-label="Provider">
            <option value="anthropic">Anthropic</option>
            <option value="openai">OpenAI</option>
          </select>
          <input className="field" value={planCost} onChange={(event) => setPlanCost(event.target.value)} placeholder="USD base mensuales" inputMode="decimal" aria-label="Coste mensual del plan" />
          <button className="btn" onClick={savePlan}>
            <Plus size={18} />
            Guardar
          </button>
        </div>
      </section>
      <section className="card panel span-6">
        <h2>Conversion a euros</h2>
        <div className="form-grid controls-grid">
          <input className="field" value={usdToEur} onChange={(event) => setUsdToEur(event.target.value)} placeholder="0.92" inputMode="decimal" aria-label="Tasa USD a EUR" />
          <button className="btn" onClick={saveSettings}>
            <SlidersHorizontal size={18} />
            Guardar tasa
          </button>
        </div>
        <p className="muted export-copy">Los precios base siguen en USD y el panel muestra EUR con esta tasa.</p>
      </section>
      <section className="card panel span-6">
        <h2>Planes actuales</h2>
        {data?.plans.length ? (
          <div className="table-list">
            {data.plans.map((plan) => (
              <PlanLine key={plan.id} plan={plan} onDelete={() => removePlan(plan.id)} />
            ))}
          </div>
        ) : (
          <EmptyState title="Sin planes" text="El ahorro vs suscripcion queda neutral hasta que metas precios reales." />
        )}
      </section>
      <TokenBreakdown data={data} wide />
    </div>
  );
}

function ExportView({ data, exportCsv }: { data: DashboardSummary | null; exportCsv(kind: "models" | "projects" | "timeseries" | "sessions" | "skills" | "performance"): void }) {
  return (
    <div className="grid">
      <section className="card panel span-12">
        <h2>Exportar agregados reales sincronizados</h2>
        <div className="export-actions">
          <button className="btn primary" onClick={() => exportCsv("models")}>
            <Download size={18} />
            Modelos CSV
          </button>
          <button className="btn" onClick={() => exportCsv("projects")}>
            <Download size={18} />
            Proyectos CSV
          </button>
          <button className="btn" onClick={() => exportCsv("timeseries")}>
            <Download size={18} />
            Tiempo CSV
          </button>
          <button className="btn" onClick={() => exportCsv("sessions")}>
            <Download size={18} />
            Sesiones CSV
          </button>
          <button className="btn" onClick={() => exportCsv("skills")}>
            <Download size={18} />
            Skills CSV
          </button>
          <button className="btn" onClick={() => exportCsv("performance")}>
            <Download size={18} />
            Rendimiento CSV
          </button>
        </div>
        <p className="muted export-copy">
          Filas disponibles: {data?.byModel.length ?? 0} modelos, {data?.byProject.length ?? 0} proyectos, {data?.sessions.length ?? 0} sesiones, {data?.bySkill.length ?? 0} skills.
        </p>
      </section>
    </div>
  );
}

function Sidebar({ nav, activeView, setActiveView }: { nav: NavItemDef[]; activeView: View; setActiveView(view: View): void }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <Sparkles size={25} />
        </div>
        <span>AI Spend</span>
      </div>
      <nav className="nav-section" aria-label="Dashboard navigation">
        <p className="nav-title">Menu</p>
        {nav.slice(0, 7).map((item) => (
          <NavItem key={item.id} item={item} active={activeView === item.id} onClick={() => setActiveView(item.id)} />
        ))}
      </nav>
      <nav className="nav-section" aria-label="General navigation">
        <p className="nav-title">General</p>
        {nav.slice(7).map((item) => (
          <NavItem key={item.id} item={item} active={activeView === item.id} onClick={() => setActiveView(item.id)} />
        ))}
      </nav>
      <div className="sidebar-card">
        <CircleDollarSign size={28} />
        <h2>Valor real de IA</h2>
        <p>Logs JSONL para tokens y gasto. Tus valoraciones deciden calidad.</p>
      </div>
    </aside>
  );
}

function NavItem({ item, active, onClick }: { item: NavItemDef; active: boolean; onClick(): void }) {
  return (
    <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick}>
      {item.icon}
      <span>{item.label}</span>
    </button>
  );
}

function Metric({ title, value, note, green = false, span }: { title: string; value: string; note: string; green?: boolean; span: string }) {
  return (
    <section className={`card metric ${green ? "green" : ""}`} style={{ gridColumn: `span ${span}` }}>
      <div className="metric-title">
        <span>{title}</span>
        <Zap size={22} />
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-note">{note}</div>
    </section>
  );
}

function SpendChart({ data, wide = false }: { data: DashboardSummary["timeseries"]; wide?: boolean }) {
  return (
    <section className={`card panel ${wide ? "span-12" : "span-6"}`}>
      <h2>Evolucion de gasto</h2>
      <div className="chart-box">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <defs>
              <linearGradient id="anthropic" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0f5a38" stopOpacity={0.42} />
                <stop offset="95%" stopColor="#0f5a38" stopOpacity={0.04} />
              </linearGradient>
              <linearGradient id="openai" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2da76b" stopOpacity={0.38} />
                <stop offset="95%" stopColor="#2da76b" stopOpacity={0.04} />
              </linearGradient>
            </defs>
            <XAxis dataKey="date" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={20} />
            <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={42} />
            <Tooltip formatter={(value) => money(Number(value))} />
            <Area type="monotone" dataKey="anthropic" stackId="1" stroke="#0f5a38" fill="url(#anthropic)" />
            <Area type="monotone" dataKey="openai" stackId="1" stroke="#2da76b" fill="url(#openai)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function BudgetCard({ budget }: { budget?: DashboardSummary["budgets"][number] }) {
  return (
    <section className="card panel span-3">
      <h2>Presupuesto</h2>
      <div className="metric-value small-value">{budget ? `${budget.usedPercent.toFixed(0)}%` : "None"}</div>
      <p className="muted">{budget ? `${money(budget.usedUsd)} de ${money(budget.monthlyUsd)}` : "Anade presupuesto real"}</p>
      <div className="progress" aria-label="Budget progress">
        <span style={{ width: `${Math.min(100, budget?.usedPercent ?? 0)}%` }} />
      </div>
      <div className="status">{budget ? budgetStatusText(budget.status) : "Sin alerta configurada."}</div>
    </section>
  );
}

function ProvidersCard({ data }: { data: DashboardSummary["providerSplit"] }) {
  const max = Math.max(1, ...data.map((row) => row.costUsd));
  return (
    <section className="card panel span-3">
      <h2>Proveedores</h2>
      <div className="provider-list">
        {data.map((row) => (
          <div className="provider-line" key={row.provider}>
            <div className="row">
              <div>
                <div className="row-title">{row.provider}</div>
                <div className="mini">{compact(row.tokens)} tokens</div>
              </div>
              <span className="pill">{money(row.costUsd)}</span>
            </div>
            <div className="progress" aria-label={`${row.provider} spend share`}>
              <span style={{ width: `${Math.max(2, (row.costUsd / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function UsageRhythm({ barDays, wide = false }: { barDays: Array<{ label: string; height: number; active: boolean }>; wide?: boolean }) {
  return (
    <section className={`card panel ${wide ? "span-12" : "span-6"}`}>
      <h2>Ritmo de uso</h2>
      <div className="bars">
        {barDays.map((day, index) => (
          <div className="bar-wrap" key={`${day.label}-${index}`}>
            <div className={`bar ${day.active ? "active" : ""}`} style={{ height: day.height }} />
            <span className="mini">{day.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ModelsCard({ rows }: { rows: DashboardSummary["byModel"] }) {
  return (
    <section className="card panel span-3">
      <h2>Modelos</h2>
      <DataRows
        empty="Sin datos de modelos."
        rows={rows}
        render={(row) => (
          <div className="row" key={row.model}>
            <div>
              <div className="row-title">{row.model}</div>
              <div className="mini">{compact(row.tokens)} tokens | {row.sessions} sesiones</div>
            </div>
            <span className="pill">{money(row.costUsd)}</span>
          </div>
        )}
      />
    </section>
  );
}

function ProjectsCard({ rows }: { rows: DashboardSummary["byProject"] }) {
  return (
    <section className="card panel span-3">
      <h2>Proyectos</h2>
      <DataRows
        empty="Sin datos de proyectos."
        rows={rows}
        render={(row) => (
          <div className="row" key={row.project}>
            <div>
              <div className="project-title compact-project">{prettyProject(row.project)}</div>
              <div className="mini">{compact(row.tokens)} tokens</div>
            </div>
            <span className="pill">{money(row.costUsd)}</span>
          </div>
        )}
      />
    </section>
  );
}

function SessionsCard({ rows }: { rows: DashboardSummary["sessions"] }) {
  return (
    <section className="card panel span-3">
      <h2>Sesiones caras</h2>
      <DataRows
        empty="Sin sesiones."
        rows={rows}
        render={(row) => (
          <div className="row" key={row.sessionId}>
            <div>
              <div className="project-title compact-project">{prettyProject(row.project)}</div>
              <div className="mini">{row.model} | {compact(row.tokens)} tokens</div>
            </div>
            <span className="pill">{money(row.costUsd)}</span>
          </div>
        )}
      />
    </section>
  );
}

function HeatmapCard({ data, wide = false }: { data: DashboardSummary["heatmap"]; wide?: boolean }) {
  return (
    <section className={`card panel ${wide ? "span-12" : "span-6"}`}>
      <h2>Mapa horario</h2>
      <Heatmap data={data} />
    </section>
  );
}

function CalendarCard({ data }: { data: DashboardSummary["calendar"] }) {
  return (
    <section className="card panel span-6">
      <h2>Calendario de uso</h2>
      <div className="calendar-grid">
        {data.map((row) => (
          <span className={`calendar-cell level-${row.level}`} key={row.date} title={`${row.date}: ${money(row.costUsd)} | ${compact(row.tokens)} tokens`} />
        ))}
      </div>
    </section>
  );
}

function ComparisonsCard({ rows }: { rows: DashboardSummary["byProject"] }) {
  return (
    <section className="card panel span-12">
      <h2>Claude vs Codex por proyecto</h2>
      <div className="table-list">
        {rows.slice(0, 10).map((row) => {
          const winner = row.anthropic >= row.openai ? "Claude" : "Codex";
          return (
            <div className="data-row" key={`cmp-${row.project}`}>
              <div>
                <div className="project-title">{prettyProject(row.project)}</div>
                <div className="mini">Claude {money(row.anthropic)} | Codex {money(row.openai)}</div>
              </div>
              <span className="pill">{winner}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PlansCard({ plans }: { plans: Plan[] }) {
  return (
    <section className="card panel span-3">
      <h2>Planes</h2>
      {plans.length ? (
        <div className="table-list">
          {plans.map((plan) => (
            <div className="row" key={plan.id}>
              <div>
                <div className="row-title">{plan.name}</div>
                <div className="mini">{plan.provider}</div>
              </div>
              <span className="pill">{money(plan.monthlyUsd)}/mes</span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState title="Sin planes" text="Anade costes reales en Ajustes." />
      )}
    </section>
  );
}

function TokenBreakdown({ data, wide = false }: { data: DashboardSummary | null; wide?: boolean }) {
  return (
    <section className={`card panel ${wide ? "span-12" : "span-3"}`}>
      <h2>Desglose tokens</h2>
      <div className="table-list">
        <TokenLine label="Entrada" value={data?.totals.inputTokens ?? 0} />
        <TokenLine label="Salida" value={data?.totals.outputTokens ?? 0} />
        <TokenLine label="Cache" value={data?.totals.cacheTokens ?? 0} />
        <TokenLine label="Razonamiento" value={data?.totals.reasoningTokens ?? 0} />
      </div>
    </section>
  );
}

function ProjectComparison({ rows, wide = false }: { rows: DashboardSummary["byProject"]; wide?: boolean }) {
  return (
    <section className={`card panel ${wide ? "span-12" : "span-6"}`}>
      <h2>Comparacion de proyectos</h2>
      <div className="chart-box">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows.slice(0, 8)}>
            <XAxis dataKey="project" tick={false} tickLine={false} axisLine={false} height={12} />
            <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
            <Tooltip formatter={(value) => money(Number(value))} />
            <Bar dataKey="anthropic" stackId="a" fill="#0f5a38" radius={[8, 8, 0, 0]} />
            <Bar dataKey="openai" stackId="a" fill="#6fc593" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Heatmap({ data }: { data: DashboardSummary["heatmap"] }) {
  const max = Math.max(1, ...data.map((row) => row.tokens));
  const map = new Map(data.map((row) => [`${row.day}-${row.hour}`, row.tokens]));
  return (
    <div className="heatmap">
      <span />
      {Array.from({ length: 24 }, (_, hour) => (
        <span className={`mini ${hour % 2 ? "hide-mobile" : ""}`} key={hour}>
          {hour}
        </span>
      ))}
      {dayLabels.map((label, day) => (
        <HeatmapRow key={label} label={label} day={day} max={max} map={map} />
      ))}
    </div>
  );
}

function HeatmapRow({ label, day, max, map }: { label: string; day: number; max: number; map: Map<string, number> }) {
  return (
    <>
      <span className="mini">{label}</span>
      {Array.from({ length: 24 }, (_, hour) => {
        const value = map.get(`${day}-${hour}`) ?? 0;
        const level = value === 0 ? 0 : Math.min(4, Math.ceil((value / max) * 4));
        return <span className={`heat-cell level-${level} ${hour % 2 ? "hide-mobile" : ""}`} title={`${label} ${hour}:00 - ${compact(value)} tokens`} key={hour} />;
      })}
    </>
  );
}

function PlanLine({ plan, onDelete }: { plan: Plan; onDelete(): void }) {
  return (
    <div className="data-row">
      <div>
        <div className="row-title">{plan.name}</div>
        <div className="mini">{plan.provider} | activo desde {plan.activeSince}</div>
      </div>
      <span className="pill">{money(plan.monthlyUsd)}/mes</span>
      <button className="icon-button danger" onClick={onDelete} aria-label={`Eliminar ${plan.name}`}>
        <Trash2 size={18} />
      </button>
    </div>
  );
}

function BudgetLine({ budget, onDelete }: { budget: Budget & { usedUsd: number; usedPercent: number; status: "ok" | "near" | "over" }; onDelete(): void }) {
  return (
    <div className="budget-line">
      <div className="row">
        <div>
          <div className="row-title">{budget.scope}</div>
          <div className="mini">{money(budget.usedUsd)} usado de {money(budget.monthlyUsd)} | alerta al {budget.alertAtPercent}%</div>
        </div>
        <button className="icon-button danger" onClick={onDelete} aria-label={`Eliminar presupuesto ${budget.scope}`}>
          <Trash2 size={18} />
        </button>
      </div>
      <div className="progress" aria-label={`${budget.scope} budget progress`}>
        <span style={{ width: `${Math.min(100, budget.usedPercent)}%` }} />
      </div>
      <div className="status">{budgetStatusText(budget.status)}</div>
    </div>
  );
}

function TokenLine({ label, value }: { label: string; value: number }) {
  return (
    <div className="row">
      <span className="row-title">{label}</span>
      <span className="pill">{compact(value)}</span>
    </div>
  );
}

function DataRows<T>({ rows, render, empty }: { rows: T[]; render(row: T): React.ReactNode; empty: string }) {
  if (rows.length === 0) return <EmptyState title="Sin filas" text={empty} />;
  return <div className="table-list">{rows.map(render)}</div>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <div className="row-title">{title}</div>
      <p>{text}</p>
    </div>
  );
}

function viewTitle(view: View) {
  const titles: Record<View, string> = {
    dashboard: "Panel",
    timeline: "Tiempo",
    models: "Modelos",
    projects: "Proyectos",
    sessions: "Sesiones",
    skills: "Skills",
    performance: "Rendimiento",
    budgets: "Presupuestos",
    settings: "Ajustes",
    export: "Exportar"
  };
  return titles[view];
}

function viewSubtitle(view: View) {
  const subtitles: Record<View, string> = {
    dashboard: "Gasto API-equivalente, cache, modelos, proyectos y prediccion.",
    timeline: "Gasto diario, ritmo reciente y franjas desde logs reales.",
    models: "Compara modelos por tokens, sesiones, eventos y coste.",
    projects: "Rutas locales que consumen mas trabajo de IA.",
    sessions: "Sesiones mas caras con valoracion, tarea y skills detectadas.",
    skills: "Coste estimado por skill usando sesiones reales sincronizadas.",
    performance: "Que modelo funciona mejor segun tarea, coste y tus valoraciones.",
    budgets: "Limites mensuales reales y umbrales de alerta.",
    settings: "Precios reales de suscripciones y ajustes.",
    export: "Descarga CSV generados desde logs locales sincronizados."
  };
  return subtitles[view];
}

function budgetStatusText(status: "ok" | "near" | "over") {
  if (status === "over") return "Presupuesto superado.";
  if (status === "near") return "Cerca del umbral.";
  return "Presupuesto sano.";
}

function rangeLabel(range: Range) {
  if (range === "today") return "Hoy";
  if (range === "week") return "Semana";
  if (range === "month") return "Mes";
  return "Total";
}

function prettyProject(project: string) {
  return project
    .replace(/^C--Users-34608-Desktop-/, "")
    .replace(/^C--Users-34608-/, "")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function money(value = 0) {
  const eur = value * activeUsdToEur;
  return `${eur.toLocaleString("es-ES", { maximumFractionDigits: 2, minimumFractionDigits: eur < 10 ? 2 : 0 })} €`;
}

function compact(value = 0) {
  return Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}
