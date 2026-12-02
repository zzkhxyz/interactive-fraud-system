"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  AudioLines,
  Bell,
  ChartNoAxesCombined,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Command,
  FileClock,
  FlaskConical,
  GitBranch,
  Globe2,
  LayoutDashboard,
  Menu,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Sun,
  Timer,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import dynamic from "next/dynamic";
import {
  createSession,
  defaultConfig,
  defaultRules,
  evaluate,
  explain,
  featureNames,
  generate,
  profiles,
  scenarios,
  type Config,
  type Model,
  type Rule,
  type Session,
  type Transaction,
} from "@/lib/engine";
import { loadSessions, saveSession } from "@/lib/storage";
import { apiURL, request, fromServer } from "@/lib/api";
const Chart = dynamic(() => import("./Chart"), {
  ssr: false,
  loading: () => <div className="chart-skeleton" />,
});
const Network = dynamic(() => import("./Network"), {
  ssr: false,
  loading: () => <div className="chart-skeleton" />,
});
type Page =
  | "overview"
  | "transactions"
  | "investigations"
  | "network"
  | "analytics"
  | "simulator"
  | "rules"
  | "history";
const navigation: { id: Page; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Обзор", icon: LayoutDashboard },
  { id: "transactions", label: "Транзакции", icon: Activity },
  { id: "investigations", label: "Расследования", icon: ShieldCheck },
  { id: "network", label: "Граф связей", icon: GitBranch },
  { id: "analytics", label: "Аналитика моделей", icon: ChartNoAxesCombined },
  { id: "simulator", label: "Симулятор", icon: FlaskConical },
  { id: "rules", label: "Правила обнаружения", icon: SlidersHorizontal },
  { id: "history", label: "История сессий", icon: FileClock },
];
const money = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
const num = (n: number) => new Intl.NumberFormat("ru-RU").format(n);
const pct = (n: number | null) =>
  n === null ? "—" : (n * 100).toFixed(1) + "%";
const shortId = (id: string) => id.slice(0, 11).toUpperCase();
const time = (n: number) =>
  new Date(n).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const statusNames = {
  block: "Заблокирована",
  review: "На проверке",
  allow: "Одобрена",
};
const analystNames = {
  fraud: "Мошенничество подтверждено",
  legitimate: "Признана легитимной",
  escalated: "Передано специалисту",
};
function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
function Dialog({
  children,
  title,
  onClose,
  wide = false,
}: {
  children: React.ReactNode;
  title: string;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const firstControl = ref.current?.querySelector<HTMLElement>(
      "button, input, select, textarea",
    );
    if (firstControl) firstControl.focus();
    else ref.current?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const list = ref.current?.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, [tabindex="0"]',
        );
        if (!list?.length) return;
        const first = list[0],
          last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.body.style.overflow = original;
      document.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={"dialog " + (wide ? "wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <div className="dialog-head">
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function download(name: string, data: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob(["\ufeff", data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Workspace() {
  const [model, setModel] = useState<Model | null>(null),
    [session, setSession] = useState<Session | null>(null),
    [archives, setArchives] = useState<Session[]>([]),
    [page, setPage] = useState<Page>("overview"),
    [rules, setRules] = useState<Rule[]>(defaultRules),
    [selected, setSelected] = useState<string | null>(null),
    [settings, setSettings] = useState(false),
    [info, setInfo] = useState(false),
    [mobile, setMobile] = useState(false),
    [dark, setDark] = useState(false),
    [sound, setSound] = useState(false),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [current, setCurrent] = useState(1),
    [range, setRange] = useState(300),
    [toast, setToast] = useState(""),
    [error, setError] = useState(""),
    [note, setNote] = useState("");
  const sessionRef = useRef<Session | null>(null),
    rulesRef = useRef(rules),
    soundRef = useRef(sound),
    lastNotification = useRef(0),
    persistError = useRef(false),
    preferencesLoaded = useRef(false);
  const update = useCallback((next: Session) => {
    sessionRef.current = next;
    setSession(next);
  }, []);
  useEffect(() => {
    rulesRef.current = rules;
    if (!preferencesLoaded.current) return;
    try {
      localStorage.setItem("fw-rules", JSON.stringify(rules));
    } catch {}
  }, [rules]);
  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);
  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function init() {
      try {
        const res = await fetch("/model.json", { signal: controller.signal });
        if (!res.ok) throw new Error("Не удалось загрузить модель");
        const m: Model = await res.json();
        if (!active) return;
        setModel(m);
        try {
          const r = localStorage.getItem("fw-rules");
          if (r) setRules(JSON.parse(r));
          setDark(localStorage.getItem("fw-theme") === "dark");
        } catch {}
        preferencesLoaded.current = true;
        let saved: Session[] = [];
        try {
          saved = await loadSessions();
        } catch {
          setError(
            "Хранилище браузера недоступно. Экспортируйте результаты перед закрытием страницы.",
          );
        }
        if (!active) return;
        setArchives(saved);
        if (apiURL) {
          const list = await request("/simulations");
          if (list.length) {
            const data = await request(
              "/simulations/" + list[0].id + "?limit=1000",
            );
            update(fromServer(data));
            return;
          }
        }
        if (saved.length) {
          const last = saved[0];
          update({
            ...last,
            status: last.status === "running" ? "paused" : last.status,
          });
        } else {
          const demo = createSession({ ...defaultConfig, speed: 1 });
          demo.example = true;
          demo.started = Date.now() - 240000;
          let seed = 42;
          const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
          };
          for (let i = 0; i < 240; i++) {
            demo.elapsed = i;
            demo.transactions.push(
              generate(m, demo, defaultRules, demo.started + i * 1000, rand),
            );
          }
          demo.elapsed = 240;
          demo.status = "stopped";
          update(demo);
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError")
          setError(
            "Не удалось загрузить модель. Проверьте соединение и обновите страницу.",
          );
      }
    }
    init();
    return () => {
      active = false;
      controller.abort();
    };
  }, [update]);
  const persist = useCallback(async (s: Session) => {
    try {
      await saveSession(s);
      persistError.current = false;
    } catch {
      if (!persistError.current) {
        setError(
          "Не удалось сохранить сессию. Экспортируйте данные, чтобы не потерять результаты.",
        );
        persistError.current = true;
      }
    }
  }, []);
  useEffect(() => {
    if (!apiURL || !session?.server) return;
    const sid = session.id;
    let disposed = false;
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      socket = new WebSocket(apiURL.replace(/^http/, "ws") + "/ws/" + sid);
      socket.onopen = async () => {
        setError("");
        try {
          const data = await request("/simulations/" + sid + "?limit=1000");
          if (disposed || sessionRef.current?.id !== sid) return;
          const current = sessionRef.current;
          const known = new Map(current.transactions.map((t) => [t.id, t]));
          data.transactions.forEach((t: Transaction) => known.set(t.id, t));
          update({
            ...current,
            ...data,
            server: true,
            transactions: [...known.values()].sort((a, b) => a.time - b.time),
          });
        } catch {
          setError("Не удалось восстановить серверную сессию.");
        }
      };
      socket.onmessage = (event) => {
        if (disposed) return;
        const payload = JSON.parse(event.data);
        const current = sessionRef.current;
        if (current?.id !== sid) return;
        if (payload.type === "error") {
          setError(payload.message);
          return;
        }
        if (payload.type === "batch") {
          const known = new Set(current.transactions.map((t) => t.id));
          const fresh: Transaction[] = payload.transactions.filter(
            (t: Transaction) => !known.has(t.id),
          );
          const next = {
            ...current,
            ...payload.session,
            server: true,
            transactions: [...current.transactions, ...fresh],
          };
          update(next);
          void persist(next);
          const critical = fresh.find((t) => t.risk >= 80);
          if (critical && Date.now() - lastNotification.current > 7000) {
            lastNotification.current = Date.now();
            notify("Критический риск · " + shortId(critical.id));
          }
        } else if (payload.type === "state") {
          update({ ...current, ...payload.session, server: true });
        }
      };
      socket.onclose = () => {
        if (!disposed) {
          setError("Поток отключён. Переподключаемся к серверу…");
          retry = setTimeout(connect, 2000);
        }
      };
      socket.onerror = () => socket.close();
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [session?.id, session?.server, persist, update, notify]);
  useEffect(() => {
    if (!model) return;
    const id = setInterval(() => {
      const s = sessionRef.current;
      if (!s || s.status !== "running" || s.server) return;
      const next: Session = {
        ...s,
        elapsed: s.elapsed + 1,
        transactions: [...s.transactions],
        config: { ...s.config },
      };
      for (let i = 0; i < s.config.speed; i++)
        next.transactions.push(
          generate(
            model,
            next,
            rulesRef.current,
            Date.now() + i / Math.max(s.config.speed, 1),
          ),
        );
      if (s.config.duration && next.elapsed >= s.config.duration)
        next.status = "stopped";
      update(next);
      void persist(next);
      const critical = next.transactions
        .slice(-s.config.speed)
        .find((t) => t.risk >= 80);
      if (critical && Date.now() - lastNotification.current > 7000) {
        lastNotification.current = Date.now();
        notify(`Критический риск · ${critical.id} · ${money(critical.amount)}`);
        if (soundRef.current) {
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            gain.gain.value = 0.04;
            osc.frequency.value = 660;
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.12);
            osc.onended = () => ctx.close();
          } catch {}
        }
      }
      if (next.status === "stopped")
        notify("Симуляция завершена. Результаты сохранены.");
    }, 1000);
    return () => clearInterval(id);
  }, [model, notify, persist, update]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (!preferencesLoaded.current) return;
    try {
      localStorage.setItem("fw-theme", dark ? "dark" : "light");
    } catch {}
  }, [dark]);
  useEffect(() => {
    const searchShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPage("transactions");
        setMobile(false);
        setFilter("all");
        setQuery("");
        setCurrent(1);
        requestAnimationFrame(() =>
          document.getElementById("tx-search")?.focus(),
        );
      }
    };
    document.addEventListener("keydown", searchShortcut);
    return () => document.removeEventListener("keydown", searchShortcut);
  }, []);
  const go = (p: Page) => {
    setPage(p);
    setMobile(false);
    setCurrent(1);
    setFilter("all");
    setQuery("");
  };
  const control = async (action: "start" | "pause" | "stop" | "reset") => {
    const s = sessionRef.current;
    if (!s) return;
    if (apiURL && action !== "reset") {
      try {
        let target = s;
        if (action === "start" && (!s.server || s.status !== "paused")) {
          await persist(s);
          setArchives((a) => [s, ...a.filter((x) => x.id !== s.id)]);
          target = fromServer(
            await request("/simulations", {
              ...s.config,
              rules: rulesRef.current,
            }),
          );
          update(target);
        }
        if (action === "start")
          await request("/simulations/" + target.id + "/config", {
            ...target.config,
            rules: rulesRef.current,
          });
        const result = await request("/simulations/" + target.id + "/control", {
          action:
            action === "start"
              ? target.status === "paused"
                ? "resume"
                : "start"
              : action,
        });
        const next = { ...target, ...result, server: true };
        update(next);
        await persist(next);
        notify("Серверная сессия: " + result.status);
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    if (action === "start") {
      if (s.status === "paused") {
        update({ ...s, status: "running" });
        return;
      }
      if (s.status === "running") return;
      await persist(s);
      setArchives((a) => [s, ...a.filter((x) => x.id !== s.id)]);
      const next = createSession(s.config);
      next.status = "running";
      update(next);
      void persist(next);
      notify("Симуляция запущена");
    } else if (action === "reset") {
      await persist(s);
      setArchives((a) => [s, ...a.filter((x) => x.id !== s.id)]);
      const next = createSession(s.config);
      update(next);
      void persist(next);
      notify("Новая сессия создана. Предыдущая сохранена в истории.");
    } else {
      const next = {
        ...s,
        status: action === "pause" ? ("paused" as const) : ("stopped" as const),
      };
      update(next);
      await persist(next);
      notify(
        action === "pause"
          ? "Симуляция приостановлена"
          : "Симуляция остановлена. Результаты сохранены.",
      );
    }
  };
  const configure = (patch: Partial<Config>) => {
    if (!session) return;
    const next = { ...session, config: { ...session.config, ...patch } };
    update(next);
    void persist(next);
  };
  const tx = session?.transactions || [];
  const metrics = useMemo(() => evaluate(tx, model?.threshold), [tx, model]);
  const alerts = useMemo(
    () =>
      tx
        .filter((t) => t.risk >= 30 && !t.analyst)
        .sort((a, b) => b.time - a.time),
    [tx],
  );
  const activeTx = tx.find((t) => t.id === selected);
  const explanations = useMemo(
    () => (model && activeTx ? explain(model, activeTx.features) : []),
    [model, activeTx],
  );
  const closeDetail = useCallback(() => {
    setSelected(null);
    setNote("");
  }, []);
  const closeSettings = useCallback(() => setSettings(false), []);
  const closeInfo = useCallback(() => setInfo(false), []);
  const investigate = async (
    action: NonNullable<Transaction["analyst"]> | "note",
  ) => {
    if (!session || !activeTx) return;
    if (action === "note" && !note.trim()) return;
    if (session.server) {
      try {
        await request("/transactions/" + activeTx.id + "/investigate", {
          action,
          note,
        });
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    const now = Date.now();
    const next: Session = {
      ...session,
      transactions: tx.map((t) =>
        t.id === activeTx.id
          ? {
              ...t,
              ...(action !== "note" ? { analyst: action } : {}),
              notes:
                action === "note"
                  ? [...t.notes, { text: note.trim(), time: now }]
                  : t.notes,
            }
          : t,
      ),
      audit: [
        ...session.audit,
        {
          id: crypto.randomUUID(),
          tx: activeTx.id,
          action,
          time: now,
          details: action === "note" ? note.trim() : analystNames[action!],
        },
      ],
    };
    update(next);
    void persist(next);
    setNote("");
    notify(
      action === "note"
        ? "Заметка сохранена"
        : "Решение записано в журнал аудита",
    );
  };
  const filtered = useMemo(
    () =>
      tx
        .filter(
          (t) =>
            (page !== "investigations" || t.risk >= 30) &&
            (filter === "all" || filter === "open"
              ? !(filter === "open" && t.analyst)
              : filter === "closed"
                ? !!t.analyst
                : filter === t.decision) &&
            (!query ||
              [t.id, t.userId, t.city, t.account, t.merchant].some((v) =>
                v.toLowerCase().includes(query.toLowerCase()),
              )),
        )
        .sort((a, b) => b.time - a.time),
    [tx, page, filter, query],
  );
  const exportData = () => {
    if (!session) return;
    download(
      `fraudwatch-${session.id}.json`,
      JSON.stringify(
        {
          notice: "Synthetic data only. Noncommercial research demo.",
          model: model?.version,
          session,
          metrics,
        },
        null,
        2,
      ),
    );
    notify("Отчёт экспортирован");
  };
  const exportCSV = () => {
    const header = [
      "transaction_id",
      "user_id",
      "amount_usd",
      "timestamp",
      "location",
      "risk_score",
      "probability",
      "decision",
      "ground_truth",
      "analyst_decision",
    ];
    download(
      `transactions-${session?.id}.csv`,
      [
        header.join(","),
        ...filtered.map((t) =>
          [
            t.id,
            t.userId,
            t.amount,
            new Date(t.time).toISOString(),
            t.city,
            t.risk,
            t.probability,
            t.decision,
            t.truth,
            t.analyst || "",
          ].join(","),
        ),
      ].join("\n"),
      "text/csv;charset=utf-8",
    );
  };
  const running = session?.status === "running";
  const graphOption = useMemo(() => {
    const end = tx.at(-1)?.time || Date.now();
    const bins = 12,
      step = (range * 1000) / bins;
    const buckets = Array.from({ length: bins }, (_, i) => {
      const start = end - range * 1000 + i * step;
      const items = tx.filter((t) => t.time > start && t.time <= start + step);
      return {
        time: new Date(start).toLocaleTimeString("ru-RU", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        normal: items.filter((t) => t.risk < 30).length,
        suspect: items.filter((t) => t.risk >= 30).length,
      };
    });
    const text = dark ? "#a0a6b1" : "#7c8492";
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 40, right: 10, top: 22, bottom: 28 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: buckets.map((b) => b.time),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: text, fontSize: 11, interval: 2 },
      },
      yAxis: {
        type: "value",
        splitNumber: 3,
        axisLabel: { color: text, fontSize: 11 },
        splitLine: {
          lineStyle: { color: dark ? "#2b3039" : "#f0f2f5", type: "dashed" },
        },
      },
      series: [
        {
          name: "Обычные",
          type: "line",
          smooth: 0.4,
          symbol: "none",
          lineStyle: { width: 3, color: "#448aeb" },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(68,138,235,.18)" },
                { offset: 1, color: "rgba(68,138,235,0)" },
              ],
            },
          },
          data: buckets.map((b) => b.normal),
        },
        {
          name: "Подозрительные",
          type: "line",
          smooth: 0.4,
          symbol: "none",
          lineStyle: { width: 2, color: "#e9a859" },
          areaStyle: { color: "rgba(233,168,89,.06)" },
          data: buckets.map((b) => b.suspect),
        },
      ],
    };
  }, [tx, range, dark]);
  const riskCounts = [
    tx.filter((t) => t.risk < 30).length,
    tx.filter((t) => t.risk >= 30 && t.risk < 60).length,
    tx.filter((t) => t.risk >= 60 && t.risk < 80).length,
    tx.filter((t) => t.risk >= 80).length,
  ];
  const riskOption = {
    tooltip: { trigger: "item" },
    series: [
      {
        type: "pie",
        radius: ["73%", "91%"],
        center: ["50%", "50%"],
        label: { show: false },
        padAngle: 4,
        itemStyle: { borderRadius: 7 },
        data: riskCounts.map((value, i) => ({
          value,
          name: ["Низкий", "Средний", "Высокий", "Критический"][i],
          itemStyle: { color: ["#6e9ef3", "#b4cbf6", "#ecba6b", "#e67e7e"][i] },
        })),
      },
    ],
  };
  const table = (limit = 10) => (
    <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Транзакция</th>
              <th>Сумма</th>
              <th>География</th>
              <th>Риск</th>
              <th>Решение</th>
              <th>Время</th>
              <th aria-label="Открыть" />
            </tr>
          </thead>
          <tbody>
            {filtered.slice((current - 1) * limit, current * limit).map((t) => (
              <tr key={t.id} onClick={() => setSelected(t.id)}>
                <td>
                  <button
                    className="tx-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(t.id);
                    }}
                  >
                    {shortId(t.id)}
                    <small>
                      {t.userId} · {t.type}
                    </small>
                  </button>
                </td>
                <td className="amount">
                  {money(t.amount)}
                  <small>USD</small>
                </td>
                <td>
                  <span className="location">
                    <Globe2 size={13} />
                    {t.city}
                  </span>
                </td>
                <td>
                  <span
                    className={
                      "risk-value " +
                      (t.risk >= 80
                        ? "red-text"
                        : t.risk >= 30
                          ? "amber-text"
                          : "green-text")
                    }
                  >
                    <i style={{ width: 28 }}>
                      <b style={{ width: `${Math.max(t.risk, 8)}%` }} />
                    </i>
                    {t.risk}
                  </span>
                </td>
                <td>
                  <Badge
                    tone={
                      t.analyst
                        ? "blue"
                        : t.decision === "block"
                          ? "red"
                          : t.decision === "review"
                            ? "amber"
                            : "green"
                    }
                  >
                    {t.analyst ? "Рассмотрена" : statusNames[t.decision]}
                  </Badge>
                </td>
                <td className="time-cell">{time(t.time)}</td>
                <td>
                  <ChevronRight size={14} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <div className="empty-state">
            <Activity size={28} />
            <h3>{query ? "Ничего не найдено" : "Пока нет операций"}</h3>
            <p>
              {query
                ? "Попробуйте другой запрос или фильтр."
                : "Запустите симуляцию — здесь появится поток транзакций."}
            </p>
          </div>
        )}
      </div>
      <div className="table-footer">
        <span>
          Показано {Math.min((current - 1) * limit + 1, filtered.length)}–
          {Math.min(current * limit, filtered.length)} из {num(filtered.length)}
        </span>
        <div className="pagination">
          <button
            aria-label="Предыдущая страница"
            disabled={current <= 1}
            onClick={() => setCurrent(current - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <span>
            {current} / {Math.max(1, Math.ceil(filtered.length / limit))}
          </span>
          <button
            aria-label="Следующая страница"
            disabled={current * limit >= filtered.length}
            onClick={() => setCurrent(current + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </>
  );
  const configPanel = () =>
    session && (
      <div className="config-panel">
        <div className="field">
          <label htmlFor="mode">Режим симуляции</label>
          <select
            id="mode"
            value={session.config.mode}
            disabled={running}
            onChange={(e) =>
              configure({
                mode: e.target.value,
                fraud:
                  e.target.value === "normal"
                    ? 2
                    : e.target.value === "fraud"
                      ? 65
                      : 18,
              })
            }
          >
            <option value="normal">Normal · обычные операции</option>
            <option value="mixed">Mixed · смешанный поток</option>
            <option value="fraud">Fraud · стресс-тест</option>
            <option value="custom">Custom · свои сценарии</option>
          </select>
          <p>
            Сценарии формируют признаки; модель анализирует их независимо от
            меток.
          </p>
        </div>
        <div className="field-grid">
          <div className="field">
            <label htmlFor="speed">Скорость генерации</label>
            <select
              id="speed"
              value={session.config.speed}
              disabled={running}
              onChange={(e) => configure({ speed: +e.target.value })}
            >
              {[1, 5, 10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} транзакций / сек
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="duration">Длительность</label>
            <select
              id="duration"
              value={session.config.duration}
              disabled={running}
              onChange={(e) => configure({ duration: +e.target.value })}
            >
              {[
                [30, "30 секунд"],
                [60, "1 минута"],
                [300, "5 минут"],
                [600, "10 минут"],
                [0, "Без ограничений"],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="fraud">
            Вероятность мошенничества <strong>{session.config.fraud}%</strong>
          </label>
          <input
            id="fraud"
            type="range"
            min="0"
            max="100"
            value={session.config.fraud}
            disabled={running}
            onChange={(e) => configure({ fraud: +e.target.value })}
          />
          <div className="range-labels">
            <span>0% · спокойный поток</span>
            <span>100% · стресс-тест</span>
          </div>
        </div>
        {session.config.mode === "custom" && (
          <div className="custom-weights">
            {scenarios.map((s, i) => (
              <div className="field" key={s}>
                <label htmlFor={"weight-" + i}>
                  {s}
                  <strong>{session.config.weights[i]}</strong>
                </label>
                <input
                  id={"weight-" + i}
                  type="range"
                  min="0"
                  max="10"
                  disabled={running}
                  value={session.config.weights[i]}
                  onChange={(e) => {
                    const w = [...session.config.weights];
                    w[i] = +e.target.value;
                    if (w.some((x) => x > 0)) configure({ weights: w });
                  }}
                />
              </div>
            ))}
          </div>
        )}
        <label className="toggle-row">
          <span>
            <strong>Concept drift</strong>
            <small>
              Постепенное изменение привычной суммы у обычных клиентов
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={session.config.drift}
            onChange={(e) => configure({ drift: e.target.checked })}
          />
        </label>
        <div className="simulation-state">
          <span className={"state-orb " + (running ? "active" : "")} />
          <div>
            <strong>
              {running
                ? "Симуляция работает"
                : session.status === "paused"
                  ? "Симуляция на паузе"
                  : "Готово к запуску"}
            </strong>
            <small>
              {session.id} · {Math.floor(session.elapsed / 60)} мин{" "}
              {session.elapsed % 60} сек
            </small>
          </div>
          <Badge tone="blue">{session.config.speed} TPS</Badge>
        </div>
        <div className="control-row">
          <button
            className="primary"
            onClick={() => control(running ? "pause" : "start")}
          >
            {running ? <Pause size={16} /> : <Play size={16} />}{" "}
            {running
              ? "Пауза"
              : session.status === "paused"
                ? "Продолжить"
                : "Запустить симуляцию"}
          </button>
          <button
            className="secondary"
            disabled={!running && session.status !== "paused"}
            onClick={() => control("stop")}
          >
            <Square size={15} />
            Стоп
          </button>
          <button
            className="icon-button"
            title="Новая сессия"
            aria-label="Создать новую сессию"
            disabled={running}
            onClick={() => control("reset")}
          >
            <RotateCcw size={17} />
          </button>
        </div>
        <p className="config-footnote">
          Все операции синтетические. Результаты сохраняются в этом браузере.
        </p>
      </div>
    );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Перейти к содержимому
      </a>
      {mobile && (
        <button
          className="sidebar-backdrop"
          aria-label="Закрыть меню"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={"sidebar " + (mobile ? "is-open" : "")}>
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            go("overview");
          }}
        >
          <span className="brand-mark">
            <Shield size={23} strokeWidth={1.7} />
            <span />
          </span>
          <span>
            fraudwatch<span className="brand-period">.</span>
          </span>
        </a>
        <div className="workspace-switch">
          <div className="workspace-icon">
            <FlaskConical size={17} />
          </div>
          <div>
            <strong>Research workspace</strong>
            <small>Личная лаборатория</small>
          </div>
          <ChevronDown size={13} />
        </div>
        <span className="nav-label">ПЛАТФОРМА</span>
        <nav aria-label="Основная навигация">
          {navigation.map((item, i) => (
            <div key={item.id}>
              {i === 5 && <span className="nav-label second">ЛАБОРАТОРИЯ</span>}
              <button
                className={"nav-item " + (page === item.id ? "selected" : "")}
                onClick={() => go(item.id)}
              >
                <item.icon size={18} strokeWidth={1.7} />
                <span>{item.label}</span>
                {item.id === "investigations" && alerts.length > 0 && (
                  <b className="nav-counter">{alerts.length}</b>
                )}
                {item.id === "simulator" && running && (
                  <i className="running-dot" />
                )}
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sandbox-card">
            <span className="sandbox-symbol">
              <ShieldCheck size={18} />
            </span>
            <strong>Безопасно исследовать.</strong>
            <p>
              Синтетические данные.
              <br />
              Настоящая аналитика.
            </p>
            <button onClick={() => setInfo(true)}>
              О проекте <ArrowUpRight size={13} />
            </button>
          </div>
          <div className="system-health">
            <span className="dot green" />
            {model ? "Модель готова к работе" : "Загрузка модели…"}
            <span>v1.0</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button menu-button"
              aria-label="Открыть меню"
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <span className="slash">/</span>
            <strong>{navigation.find((n) => n.id === page)?.label}</strong>
            <Badge>Sandbox</Badge>
          </div>
          <div className="topbar-actions">
            <button
              className="search-shortcut"
              onClick={() => {
                go("transactions");
                setTimeout(
                  () => document.getElementById("tx-search")?.focus(),
                  10,
                );
              }}
            >
              <Search size={15} />
              <span>Поиск транзакций</span>
              <kbd>
                <Command size={10} /> K
              </kbd>
            </button>
            <button
              className="icon-button"
              aria-label={dark ? "Светлая тема" : "Тёмная тема"}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="icon-button bell"
              aria-label={`Нерассмотренные инциденты: ${alerts.length}`}
              onClick={() => go("investigations")}
            >
              <Bell size={18} />
              {alerts.length > 0 && <i />}
            </button>
            <span className="topbar-divider" />
            <div className="avatar" title="Исследователь">
              RK
            </div>
          </div>
        </header>
        <main id="main">
          <div className="page-heading">
            <div>
              <div className="eyebrow">FRAUD INTELLIGENCE</div>
              <h1>
                {page === "overview"
                  ? "Всё под контролем."
                  : navigation.find((n) => n.id === page)?.label}
              </h1>
              <p>
                {page === "overview"
                  ? "Каждая транзакция — в фокусе. Каждый риск — на виду."
                  : page === "transactions"
                    ? "Полный поток операций и решения системы обнаружения."
                    : page === "investigations"
                      ? "От сигнала к решению. Исследуйте то, что требует внимания."
                      : page === "network"
                        ? "Посмотрите, как связаны аккаунты и куда движутся средства."
                        : page === "analytics"
                          ? "Прозрачные метрики. Проверяемые результаты."
                          : page === "simulator"
                            ? "Создайте поток событий и наблюдайте за работой антифрода."
                            : page === "rules"
                              ? "Настройте сигналы, которые помогают находить аномалии."
                              : "Каждое исследование сохраняется. Продолжите с того же места."}
              </p>
            </div>
            <div className="heading-actions">
              <button
                className="secondary"
                onClick={exportData}
                disabled={!session}
              >
                <ArrowDownToLine size={15} />
                <span>Экспорт отчёта</span>
              </button>
              {page !== "simulator" && (
                <button
                  className="primary"
                  disabled={!model || !session}
                  onClick={() =>
                    running
                      ? control("pause")
                      : session?.status === "paused"
                        ? control("start")
                        : setSettings(true)
                  }
                >
                  {running ? <Pause size={15} /> : <Play size={15} />}
                  <span>
                    {running
                      ? "Приостановить"
                      : session?.status === "paused"
                        ? "Продолжить"
                        : "Запустить симуляцию"}
                  </span>
                </button>
              )}
            </div>
          </div>
          {error && (
            <div className="error-banner" role="alert">
              {error}
              <button
                aria-label="Скрыть сообщение"
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {!model || !session ? (
            <div className="loading-grid" role="status">
              <div className="skeleton" />
              <div className="skeleton" />
              <p>
                {error
                  ? "Данные не загружены"
                  : "Загружаем модель и рабочее пространство…"}
              </p>
            </div>
          ) : (
            <>
              {(page === "overview" || page === "simulator") && (
                <div className="session-banner">
                  <div className="session-banner-icon">
                    <AudioLines size={22} />
                  </div>
                  <div className="session-description">
                    <strong>
                      {running
                        ? "Наблюдение в реальном времени"
                        : session.example
                          ? "Ваша антифрод-лаборатория. Уже готова."
                          : session.status === "paused"
                            ? "Поток на паузе. Данные на месте."
                            : "Исследуйте финансовые риски в безопасной среде."}
                    </strong>
                    <p>
                      {session.example
                        ? "Открыт пример из 240 обработанных синтетических операций. Запустите собственную симуляцию."
                        : `${session.id} · ${session.config.mode.toUpperCase()} · ${session.config.speed} транзакций / сек · Синтетические данные`}
                    </p>
                  </div>
                  <Badge tone={running ? "green" : "blue"}>
                    <span className={"dot " + (running ? "green" : "blue")} />
                    {running
                      ? "Поток активен"
                      : session.example
                        ? "Демо-сессия"
                        : session.status === "paused"
                          ? "На паузе"
                          : "Лаборатория"}
                  </Badge>
                  <button
                    className="icon-button"
                    aria-label="Настройки симуляции"
                    onClick={() => setSettings(true)}
                  >
                    <Settings2 size={18} />
                  </button>
                </div>
              )}
              {page === "overview" && (
                <>
                  <section
                    className="kpi-grid"
                    aria-label="Ключевые показатели"
                  >
                    <div className="kpi">
                      <span>
                        Всего транзакций <Activity size={14} />
                      </span>
                      <strong>{num(tx.length)}</strong>
                      <small>
                        <span className="green-text">
                          {running
                            ? `${session.config.speed} TPS`
                            : "Вся сессия"}
                        </span>
                        <span>обработано</span>
                      </small>
                    </div>
                    <div className="kpi">
                      <span>
                        Выявлено мошенничества <Shield size={14} />
                      </span>
                      <strong>{num(metrics.tp)}</strong>
                      <small>
                        <span className="red-text">True positive</span>
                        <span>по меткам</span>
                      </small>
                    </div>
                    <div className="kpi">
                      <span>
                        Требуют проверки <Search size={14} />
                      </span>
                      <strong>{num(alerts.length)}</strong>
                      <small>
                        <span className="amber-text">Открытые</span>
                        <span>инциденты</span>
                      </small>
                    </div>
                    <div className="kpi">
                      <span>
                        Detection rate <ChartNoAxesCombined size={14} />
                      </span>
                      <strong>{pct(metrics.recall)}</strong>
                      <small>
                        {metrics.tp} из {metrics.tp + metrics.fn} размеченных
                        fraud
                      </small>
                    </div>
                    <div className="kpi">
                      <span>
                        False positive rate <SlidersHorizontal size={14} />
                      </span>
                      <strong>{pct(metrics.fpr)}</strong>
                      <small>
                        {metrics.fp} из {metrics.fp + metrics.tn} обычных
                      </small>
                    </div>
                    <div className="kpi">
                      <span>
                        Остановленная сумма <ShieldCheck size={14} />
                      </span>
                      <strong>{money(metrics.blocked)}</strong>
                      <small>
                        <span className="blue-text">Blocked + review</span>
                      </small>
                    </div>
                  </section>
                  <div className="chart-grid">
                    <section className="panel activity-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Активность транзакций</h2>
                          <p>Поток операций и сигналы риска</p>
                        </div>
                        <select
                          aria-label="Период графика"
                          value={range}
                          onChange={(e) => setRange(+e.target.value)}
                        >
                          <option value="300">Последние 5 минут</option>
                          <option value="900">Последние 15 минут</option>
                          <option value="3600">Последний час</option>
                        </select>
                      </div>
                      <Chart
                        option={graphOption as never}
                        height={222}
                        label="Количество обычных и подозрительных транзакций по времени"
                      />
                      <div className="chart-bottom">
                        <div className="legend">
                          <span>
                            <i className="dot blue" />
                            Обычные
                          </span>
                          <span>
                            <i className="dot amber" />
                            Подозрительные
                          </span>
                        </div>
                        <span className="chart-caption">
                          {running
                            ? "Обновляется каждую секунду"
                            : "Данные выбранной сессии"}
                        </span>
                      </div>
                    </section>
                    <section className="panel risk-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Карта рисков</h2>
                          <p>Распределение операций</p>
                        </div>
                        <ShieldCheck size={18} className="muted" />
                      </div>
                      <div className="donut-wrap">
                        <Chart
                          option={riskOption as never}
                          height={160}
                          label={`Низкий риск ${riskCounts[0]}, средний ${riskCounts[1]}, высокий ${riskCounts[2]}, критический ${riskCounts[3]}`}
                        />
                        <div className="donut-label">
                          <strong>
                            {pct(tx.length ? riskCounts[0] / tx.length : null)}
                          </strong>
                          <span>низкий риск</span>
                        </div>
                      </div>
                      <div className="risk-legend">
                        {["Низкий", "Средний", "Высокий", "Критический"].map(
                          (name, i) => (
                            <div key={name}>
                              <span>
                                <i className={"dot risk-" + i} />
                                {name}
                              </span>
                              <strong>
                                {riskCounts[i]}
                                <small>
                                  {tx.length
                                    ? Math.round(
                                        (riskCounts[i] / tx.length) * 100,
                                      )
                                    : 0}
                                  %
                                </small>
                              </strong>
                            </div>
                          ),
                        )}
                      </div>
                    </section>
                  </div>
                  <div className="feed-grid">
                    <section className="panel transactions-panel">
                      <div className="panel-heading">
                        <div className="inline-heading">
                          <h2>Поток транзакций</h2>
                          <Badge tone={running ? "green" : "neutral"}>
                            {running ? "LIVE" : "SESSION"}
                          </Badge>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => go("transactions")}
                        >
                          Все транзакции <ChevronRight size={14} />
                        </button>
                      </div>
                      <div className="table-tabs">
                        <div className="tabs">
                          {[
                            ["all", "Все операции"],
                            ["review", "На проверке"],
                            ["block", "Заблокированы"],
                          ].map(([v, l]) => (
                            <button
                              className={filter === v ? "active" : ""}
                              key={v}
                              onClick={() => {
                                setFilter(v);
                                setCurrent(1);
                              }}
                            >
                              {l}
                              {v === "all" && <span>{tx.length}</span>}
                            </button>
                          ))}
                        </div>
                      </div>
                      {table(5)}
                    </section>
                    <section className="panel alert-panel">
                      <div className="panel-heading">
                        <div className="inline-heading">
                          <h2>Сигналы внимания</h2>
                          <span className="count-pill">{alerts.length}</span>
                        </div>
                        <button
                          className="icon-button compact"
                          aria-label={
                            sound ? "Выключить звук" : "Включить звук"
                          }
                          onClick={() => setSound(!sound)}
                        >
                          {sound ? (
                            <Volume2 size={16} />
                          ) : (
                            <VolumeX size={16} />
                          )}
                        </button>
                      </div>
                      <div className="alert-items">
                        {alerts.slice(0, 3).map((t) => (
                          <button
                            className="alert-item"
                            key={t.id}
                            onClick={() => setSelected(t.id)}
                          >
                            <div
                              className={
                                "alert-symbol " +
                                (t.risk >= 80 ? "critical" : "warning")
                              }
                            >
                              <Shield size={17} />
                            </div>
                            <div>
                              <strong>
                                {t.rules[0]?.name || "Поведенческая аномалия"}
                              </strong>
                              <p>
                                {t.userId} · {money(t.amount)}
                              </p>
                              <small>
                                {time(t.time)}
                                <span
                                  className={
                                    t.risk >= 80 ? "red-text" : "amber-text"
                                  }
                                >
                                  Риск {t.risk}
                                </span>
                              </small>
                            </div>
                            <ChevronRight size={13} />
                          </button>
                        ))}
                        {!alerts.length && (
                          <div className="empty-state">
                            <ShieldCheck size={28} />
                            <h3>Всё спокойно</h3>
                            <p>Нерассмотренных сигналов нет.</p>
                          </div>
                        )}
                      </div>
                      <button
                        className="alert-all"
                        onClick={() => go("investigations")}
                      >
                        Открыть центр расследований <ChevronRight size={14} />
                      </button>
                    </section>
                  </div>
                  <div className="bottom-note">
                    <ShieldCheck size={14} />
                    <span>
                      Некоммерческий исследовательский проект. Только
                      синтетические данные.
                    </span>
                    <span className="model-version">
                      XGBoost + Isolation Forest <span>·</span> {model.version}
                    </span>
                  </div>
                </>
              )}
              {(page === "transactions" || page === "investigations") && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>
                        {page === "transactions"
                          ? "Все операции"
                          : "Очередь расследований"}
                      </h2>
                      <p>
                        {page === "transactions"
                          ? `${num(tx.length)} обработанных событий`
                          : `${alerts.length} открытых сигналов · решения сохраняются отдельно от меток`}
                      </p>
                    </div>
                    <button className="secondary" onClick={exportCSV}>
                      <ArrowDownToLine size={15} />
                      CSV
                    </button>
                  </div>
                  <div className="toolbar">
                    <div className="search-field">
                      <Search size={17} />
                      <input
                        id="tx-search"
                        aria-label="Поиск транзакций"
                        placeholder="ID, аккаунт или география…"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setCurrent(1);
                        }}
                      />
                    </div>
                    <select
                      aria-label="Фильтр транзакций"
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        setCurrent(1);
                      }}
                    >
                      <option value="all">Все статусы</option>
                      <option value="allow">Одобрены</option>
                      <option value="review">На проверке</option>
                      <option value="block">Заблокированы</option>
                      {page === "investigations" && (
                        <>
                          <option value="open">Без решения</option>
                          <option value="closed">Рассмотрены</option>
                        </>
                      )}
                    </select>
                  </div>
                  {table(15)}
                </section>
              )}
              {page === "network" && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Следуйте за связями</h2>
                      <p>
                        Размер узла — активность. Цвет — максимальный риск.
                        Толщина связи — число переводов.
                      </p>
                    </div>
                    <Badge tone="blue">
                      {
                        new Set(tx.flatMap((t) => [t.account, t.recipient]))
                          .size
                      }{" "}
                      аккаунтов
                    </Badge>
                  </div>
                  <Network
                    transactions={tx}
                    onSelect={(t) => setSelected(t.id)}
                  />
                </section>
              )}
              {page === "simulator" && (
                <div className="simulator-grid">
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Параметры потока</h2>
                        <p>Настройте эксперимент перед запуском</p>
                      </div>
                      <FlaskConical size={21} className="blue-text" />
                    </div>
                    {configPanel()}
                  </section>
                  <div>
                    <section className="panel pipeline">
                      <div className="panel-heading">
                        <div>
                          <h2>От события к решению</h2>
                          <p>Реальный путь каждой операции</p>
                        </div>
                      </div>
                      {[
                        [
                          "Синтетический профиль",
                          "48 аккаунтов с индивидуальным базовым поведением",
                        ],
                        [
                          "Генератор событий",
                          "6 контролируемых сценариев мошенничества",
                        ],
                        [
                          "Feature engineering",
                          "Признаки, доступные в момент операции",
                        ],
                        [
                          "Гибридный детектор",
                          "Обученные XGBoost и Isolation Forest + правила",
                        ],
                        [
                          "Risk scoring",
                          "78% classifier + 16% rules + 6% anomaly",
                        ],
                        [
                          "Расследование",
                          "Объяснения, решения аналитика и журнал аудита",
                        ],
                      ].map(([title, description], i) => (
                        <div className="pipeline-step" key={title}>
                          <span>
                            {i === 5 ? <Check size={14} /> : <span />}
                          </span>
                          <div>
                            <strong>{title}</strong>
                            <p>{description}</p>
                          </div>
                        </div>
                      ))}
                    </section>
                    <div className="notice">
                      <ShieldCheck size={19} />
                      <p>
                        Версия на Vercel выполняет модель в браузере и хранит
                        сессии в IndexedDB. Серверный режим с PostgreSQL и
                        WebSocket доступен через Docker Compose.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {page === "rules" && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Rule engine</h2>
                      <p>
                        Изменения применяются к новым операциям. Предыдущие
                        решения сохраняются.
                      </p>
                    </div>
                    <button
                      className="secondary"
                      onClick={() => {
                        setRules(defaultRules);
                        notify("Правила восстановлены");
                      }}
                    >
                      <RotateCcw size={15} />
                      Восстановить
                    </button>
                  </div>
                  <div className="rule-list">
                    {rules.map((rule, i) => (
                      <div className="rule" key={rule.id}>
                        <span className="rule-icon">
                          <SlidersHorizontal size={20} />
                        </span>
                        <div className="rule-description">
                          <Badge>{rule.id}</Badge>
                          <h3>{rule.name}</h3>
                          <p>
                            {featureNames[rule.feature]} &gt; {rule.threshold} ·{" "}
                            {rule.severity}
                          </p>
                        </div>
                        <div className="field small-field">
                          <label htmlFor={rule.id}>Порог</label>
                          <input
                            id={rule.id}
                            type="number"
                            min="0"
                            max={rule.feature > 1 ? 1 : 100}
                            step={rule.feature > 1 ? 0.1 : 1}
                            value={rule.threshold}
                            onChange={(e) => {
                              if (e.target.value === "") return;
                              const value = Math.max(
                                0,
                                Math.min(
                                  rule.feature > 1 ? 1 : 100,
                                  +e.target.value,
                                ),
                              );
                              setRules((r) =>
                                r.map((x, j) =>
                                  j === i ? { ...x, threshold: value } : x,
                                ),
                              );
                            }}
                          />
                        </div>
                        <label className="switch-label">
                          <input
                            type="checkbox"
                            role="switch"
                            aria-label={`Включить правило ${rule.name}`}
                            checked={rule.enabled}
                            onChange={(e) =>
                              setRules((r) =>
                                r.map((x, j) =>
                                  j === i
                                    ? { ...x, enabled: e.target.checked }
                                    : x,
                                ),
                              )
                            }
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                  <div className="notice">
                    <CircleHelp size={18} />
                    <p>
                      Правила дополняют модель, но не меняют Ground Truth.
                      Каждое срабатывание содержит фактическое значение, порог и
                      время.
                    </p>
                  </div>
                </section>
              )}
              {page === "analytics" && (
                <>
                  <div className="evaluation-banner">
                    <div>
                      <Badge tone="blue">НЕЗАВИСИМЫЙ TEST SET</Badge>
                      <h2>Качество, которое можно проверить.</h2>
                      <p>
                        {num(model.split.train)} train /{" "}
                        {num(model.split.validation)} validation /{" "}
                        {num(model.split.test)} test. Разделение по порядку
                        событий, seed 42.
                      </p>
                    </div>
                    <span className="evaluation-icon">
                      <ChartNoAxesCombined size={46} strokeWidth={1.2} />
                    </span>
                  </div>
                  <section className="kpi-grid analytics-kpis">
                    {[
                      ["Precision", model.test.precision],
                      ["Recall", model.test.recall],
                      ["F1 score", model.test.f1],
                      ["ROC-AUC", model.test.roc_auc],
                      ["PR-AUC", model.test.pr_auc],
                      ["False positive rate", model.test.fpr],
                    ].map(([label, v]) => (
                      <div className="kpi" key={label}>
                        <span>{label}</span>
                        <strong>{pct(v as number)}</strong>
                        <small>Тестовая выборка · n = 3 600</small>
                      </div>
                    ))}
                  </section>
                  <div className="chart-grid equal">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Вклад признаков</h2>
                          <p>
                            Средний |TreeSHAP| · 256 тестовых операций · log
                            odds
                          </p>
                        </div>
                      </div>
                      <Chart
                        height={260}
                        label="Важность признаков по SHAP"
                        option={{
                          grid: { left: 160, right: 30, top: 20, bottom: 20 },
                          xAxis: {
                            type: "value",
                            splitLine: {
                              lineStyle: {
                                color: dark ? "#30343d" : "#f0f2f5",
                              },
                            },
                            axisLabel: { color: "#818998" },
                          },
                          yAxis: {
                            type: "category",
                            inverse: true,
                            data: featureNames,
                            axisLine: { show: false },
                            axisTick: { show: false },
                            axisLabel: {
                              color: dark ? "#c3c8d0" : "#626c7b",
                              fontSize: 12,
                            },
                          },
                          series: [
                            {
                              type: "bar",
                              data: model.shap_importance,
                              itemStyle: {
                                color: "#6c9fea",
                                borderRadius: [0, 5, 5, 0],
                              },
                              barWidth: 16,
                            },
                          ],
                        }}
                      />
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Матрица ошибок</h2>
                          <p>
                            Тестовая выборка · порог вероятности{" "}
                            {model.threshold.toFixed(2)}
                          </p>
                        </div>
                      </div>
                      <div className="confusion">
                        <span />
                        <span>Прогноз: норма</span>
                        <span>Прогноз: fraud</span>
                        <span>Метка: норма</span>
                        <div className="true">
                          {model.test.confusion[0]}
                          <small>True negative</small>
                        </div>
                        <div className="false">
                          {model.test.confusion[1]}
                          <small>False positive</small>
                        </div>
                        <span>Метка: fraud</span>
                        <div className="false">
                          {model.test.confusion[2]}
                          <small>False negative</small>
                        </div>
                        <div className="true">
                          {model.test.confusion[3]}
                          <small>True positive</small>
                        </div>
                      </div>
                    </section>
                  </div>
                  <div className="chart-grid equal">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Текущая сессия</h2>
                          <p>
                            Все метрики рассчитаны по синтетическим Ground Truth
                          </p>
                        </div>
                      </div>
                      <div className="session-metrics">
                        <div>
                          <span>Precision</span>
                          <strong>{pct(metrics.precision)}</strong>
                        </div>
                        <div>
                          <span>Recall</span>
                          <strong>{pct(metrics.recall)}</strong>
                        </div>
                        <div>
                          <span>False positives</span>
                          <strong>{metrics.fp}</strong>
                        </div>
                        <div>
                          <span>False negatives</span>
                          <strong>{metrics.fn}</strong>
                        </div>
                      </div>
                      <div className="notice">
                        <CircleHelp size={18} />
                        <p>
                          Обучающая выборка и текущий поток имеют разные
                          распределения. Рост частоты операций и concept drift
                          могут снижать качество.
                        </p>
                      </div>
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Типы обнаруженного мошенничества</h2>
                          <p>Только true positives текущей сессии</p>
                        </div>
                      </div>
                      <Chart
                        height={230}
                        label="Обнаружение по сценариям"
                        option={{
                          grid: { left: 175, right: 30, top: 10, bottom: 25 },
                          xAxis: {
                            type: "value",
                            minInterval: 1,
                            axisLabel: { color: "#818998" },
                          },
                          yAxis: {
                            type: "category",
                            data: scenarios,
                            axisLabel: {
                              color: dark ? "#c3c8d0" : "#626c7b",
                              fontSize: 11,
                            },
                            axisLine: { show: false },
                            axisTick: { show: false },
                          },
                          series: [
                            {
                              type: "bar",
                              barWidth: 13,
                              data: scenarios.map(
                                (s) =>
                                  tx.filter(
                                    (t) =>
                                      t.scenario === s &&
                                      t.truth &&
                                      t.probability >= model.threshold,
                                  ).length,
                              ),
                              itemStyle: {
                                color: "#8aafe9",
                                borderRadius: [0, 4, 4, 0],
                              },
                            },
                          ],
                        }}
                      />
                    </section>
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Мониторинг concept drift</h2>
                        <p>
                          Изменение суммы обычных операций относительно
                          исходного профиля
                        </p>
                      </div>
                      <Badge tone={session.config.drift ? "amber" : "neutral"}>
                        {session.config.drift
                          ? "Drift включён"
                          : "Drift выключен"}
                      </Badge>
                    </div>
                    <DriftChart transactions={tx} threshold={model.threshold} />
                    <div className="notice">
                      <CircleHelp size={18} />
                      <p>
                        Сдвиг распределения — изменение признаков. Ухудшение
                        модели — изменение precision, recall и FPR по
                        размеченным операциям; это разные сигналы.
                      </p>
                    </div>
                  </section>
                </>
              )}
              {page === "history" && (
                <>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Сохранённые исследования</h2>
                        <p>Хранятся локально в IndexedDB этого браузера</p>
                      </div>
                      <button
                        className="secondary"
                        disabled={running}
                        onClick={() => control("reset")}
                      >
                        <Plus size={16} />
                        Новая сессия
                      </button>
                    </div>
                    <div className="history-list">
                      {[
                        session,
                        ...archives.filter((s) => s.id !== session.id),
                      ].map((s) => (
                        <div className="history-item" key={s.id}>
                          <span className="history-icon">
                            <FlaskConical size={20} />
                          </span>
                          <div>
                            <h3>
                              {s.id}
                              {s.example && <Badge>Пример</Badge>}
                            </h3>
                            <p>
                              {new Date(s.started).toLocaleString("ru-RU")} ·{" "}
                              {s.config.mode.toUpperCase()} · {s.elapsed} сек
                            </p>
                          </div>
                          <strong>
                            {num(s.transactions.length)}
                            <small>операций</small>
                          </strong>
                          <button
                            className="secondary"
                            disabled={s.id === session.id || running}
                            onClick={async () => {
                              await persist(session);
                              setArchives((a) => [
                                session,
                                ...a.filter((x) => x.id !== session.id),
                              ]);
                              update({
                                ...s,
                                status:
                                  s.status === "running" ? "paused" : s.status,
                              });
                              notify("Сессия открыта");
                            }}
                          >
                            {s.id === session.id ? "Текущая" : "Открыть"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="panel audit-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Журнал аудита текущей сессии</h2>
                        <p>Решения аналитика не меняют исходную разметку</p>
                      </div>
                      <Badge>{session.audit.length} событий</Badge>
                    </div>
                    {session.audit.length ? (
                      <div className="audit-list">
                        {session.audit
                          .slice()
                          .reverse()
                          .map((a) => (
                            <div key={a.id}>
                              <CheckCheck size={17} />
                              <div>
                                <strong>{a.details}</strong>
                                <small>
                                  {a.tx} ·{" "}
                                  {new Date(a.time).toLocaleString("ru-RU")}
                                </small>
                              </div>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="empty-state">
                        <FileClock size={28} />
                        <p>Здесь появятся решения и заметки аналитика.</p>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </main>
        <footer className="site-footer">
          <span>Fraudwatch Research Lab</span>
          <span>Создано для исследования. Открыто для любопытства.</span>
          <button onClick={() => setInfo(true)}>
            <CircleHelp size={14} />О проекте
          </button>
        </footer>
      </div>
      {settings && session && (
        <Dialog title="Настроить симуляцию" onClose={closeSettings}>
          {configPanel()}
        </Dialog>
      )}
      {info && (
        <Dialog title="Технологии. С прозрачностью." onClose={closeInfo}>
          <div className="about">
            <span className="about-icon">
              <ShieldCheck size={42} strokeWidth={1.4} />
            </span>
            <h3>Fraudwatch Research Lab</h3>
            <p>
              Некоммерческая интерактивная лаборатория для изучения обнаружения
              финансового мошенничества.
            </p>
            <p>
              Все профили, аккаунты и операции синтетические. Реальные
              банковские счета не подключаются.
            </p>
            <h4>Что работает в этой версии</h4>
            <p>
              Обученные XGBoost и Isolation Forest, конфигурируемые правила,
              воспроизводимый Risk Score, объяснения Shapley, граф переводов,
              решения аналитика, экспорт и локальная история.
            </p>
            <h4>Где хранятся данные</h4>
            <p>
              На Vercel расчёты выполняются в браузере. Сессии сохраняются
              локально в IndexedDB. Очистка данных браузера удалит историю; для
              переноса используйте экспорт.
            </p>
            <p>
              Серверный режим FastAPI + PostgreSQL + WebSocket запускается
              отдельно через Docker Compose. Он не подключён к публичной
              браузерной версии.
            </p>
            <a
              className="primary"
              href="https://github.com/zzkhxyz/interactive-fraud-system"
              target="_blank"
              rel="noreferrer"
            >
              Исходный код <ArrowUpRight size={16} />
            </a>
          </div>
        </Dialog>
      )}
      {activeTx && model && (
        <Dialog title="Анализ транзакции" onClose={closeDetail} wide>
          <div className="transaction-detail">
            <div className="detail-summary">
              <div>
                <span className="eyebrow">{activeTx.id}</span>
                <h3>
                  {money(activeTx.amount)} <small>USD</small>
                </h3>
                <Badge
                  tone={
                    activeTx.decision === "block"
                      ? "red"
                      : activeTx.decision === "review"
                        ? "amber"
                        : "green"
                  }
                >
                  {statusNames[activeTx.decision]}
                </Badge>
              </div>
              <div
                className={
                  "risk-orb " +
                  (activeTx.risk >= 80
                    ? "critical"
                    : activeTx.risk >= 30
                      ? "warning"
                      : "safe")
                }
              >
                <strong>{activeTx.risk}</strong>
                <span>Risk Score / 100</span>
              </div>
            </div>
            <div className="detail-meta">
              {[
                ["Пользователь", activeTx.userId],
                ["Аккаунт", activeTx.account],
                ["География", activeTx.city],
                ["Время", new Date(activeTx.time).toLocaleString("ru-RU")],
                ["Тип операции", activeTx.type],
                ["Устройство", activeTx.device],
                ["Получатель", activeTx.recipient],
                ["Категория", activeTx.category],
                ["Продавец", activeTx.merchant],
                ["Канал", activeTx.channel],
              ].map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            <div className="detail-section">
              <h3>Почему система так решила</h3>
              <p>
                Точные вклады Shapley в вероятность относительно медианы
                train-выборки. Это не причинное объяснение.
              </p>
              <div className="explanations">
                {explanations
                  .map((value, i) => ({ value, i }))
                  .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
                  .map(({ value, i }) => (
                    <div key={i}>
                      <span>
                        {featureNames[i]}
                        <small>
                          Значение: {activeTx.features[i].toFixed(2)}
                        </small>
                      </span>
                      <div className="explanation-track">
                        <i
                          style={{
                            width: Math.min(100, Math.abs(value) * 200) + "%",
                            background: value > 0 ? "#e38b7e" : "#72a5e9",
                          }}
                        />
                      </div>
                      <strong className={value > 0 ? "red-text" : "blue-text"}>
                        {value > 0 ? "+" : ""}
                        {(value * 100).toFixed(1)} п.п.
                      </strong>
                    </div>
                  ))}
              </div>
              <div className="model-signals">
                <div>
                  <span>ML probability</span>
                  <strong>{pct(activeTx.probability)}</strong>
                </div>
                <div>
                  <span>Anomaly score</span>
                  <strong>{activeTx.anomaly.toFixed(3)}</strong>
                </div>
                <div>
                  <span>Модель</span>
                  <strong>{model.version}</strong>
                </div>
              </div>
              <p className="small-note">
                Risk = 100 × (0.78 × probability + 0.16 × rules + 0.06 ×
                normalized anomaly). Пороги: 30 review, 80 block.
              </p>
            </div>
            <div className="detail-section">
              <h3>
                Сработавшие правила <Badge>{activeTx.rules.length}</Badge>
              </h3>
              {activeTx.rules.length ? (
                activeTx.rules.map((r) => (
                  <div className="triggered-rule" key={r.id}>
                    <Badge tone={r.severity === "HIGH" ? "red" : "amber"}>
                      {r.id}
                    </Badge>
                    <strong>{r.name}</strong>
                    <span>
                      {r.value.toFixed(2)} &gt; {r.threshold} · {time(r.time)}
                    </span>
                  </div>
                ))
              ) : (
                <p>
                  Правила не сработали. Решение основано на модели и оценке
                  аномалии.
                </p>
              )}
            </div>
            <div className="detail-section">
              <h3>История пользователя</h3>
              <p>
                {profiles.find((p) => p.id === activeTx.userId)?.kind} ·
                типичная сумма{" "}
                {money(
                  profiles.find((p) => p.id === activeTx.userId)?.typical || 0,
                )}
              </p>
              <div className="user-history">
                {tx
                  .filter(
                    (t) =>
                      t.userId === activeTx.userId && t.time <= activeTx.time,
                  )
                  .slice(-6)
                  .reverse()
                  .map((t) => (
                    <button key={t.id} onClick={() => setSelected(t.id)}>
                      <span>{time(t.time)}</span>
                      <span>{t.id}</span>
                      <strong>{money(t.amount)}</strong>
                      <Badge tone={t.risk >= 30 ? "amber" : "green"}>
                        {t.risk}/100
                      </Badge>
                    </button>
                  ))}
              </div>
            </div>
            <div className="detail-section">
              <h3>Решение аналитика</h3>
              {activeTx.analyst && (
                <div className="decision-saved">
                  <CheckCheck size={18} />
                  {analystNames[activeTx.analyst]}
                </div>
              )}
              <div className="analyst-actions">
                <button
                  className="danger-button"
                  onClick={() => investigate("fraud")}
                >
                  <Shield size={15} />
                  Подтвердить fraud
                </button>
                <button
                  className="secondary"
                  onClick={() => investigate("legitimate")}
                >
                  <Check size={15} />
                  Легитимная
                </button>
                <button
                  className="secondary"
                  onClick={() => investigate("escalated")}
                >
                  <ArrowUpRight size={15} />
                  Эскалация
                </button>
              </div>
              <label className="field note-field">
                <span>Заметка расследования</span>
                <textarea
                  maxLength={2000}
                  placeholder="Что удалось выяснить…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button
                className="secondary"
                disabled={!note.trim()}
                onClick={() => investigate("note")}
              >
                <Plus size={15} />
                Добавить заметку
              </button>
              {activeTx.notes.map((n, i) => (
                <div className="note" key={i}>
                  <p>{n.text}</p>
                  <small>{new Date(n.time).toLocaleString("ru-RU")}</small>
                </div>
              ))}
            </div>
            <details className="ground-truth">
              <summary>Открыть синтетическую разметку для проверки</summary>
              <p>
                Ground Truth: {activeTx.truth ? "fraud" : "legitimate"} ·
                Сценарий: {activeTx.scenario}. Метка не передаётся детектору и
                не меняется решениями аналитика.
              </p>
            </details>
          </div>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          <span>
            <Check size={16} />
          </span>
          {toast}
          <button aria-label="Закрыть уведомление" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function DriftChart({
  transactions,
  threshold,
}: {
  transactions: Transaction[];
  threshold: number;
}) {
  const groups = Array.from({ length: 8 }, (_, i) =>
    transactions.slice(
      Math.floor((i * transactions.length) / 8),
      Math.floor(((i + 1) * transactions.length) / 8),
    ),
  );
  const labels = groups.map((_, i) => "Окно " + (i + 1));
  return (
    <Chart
      height={245}
      label="Динамика recall, false positive rate и среднего отклонения суммы"
      option={{
        tooltip: { trigger: "axis" },
        legend: {
          bottom: 0,
          data: ["Recall", "False positive rate", "Сдвиг суммы"],
          textStyle: { color: "#818998" },
        },
        grid: { left: 45, right: 45, top: 20, bottom: 60 },
        xAxis: {
          type: "category",
          data: labels,
          axisLabel: { color: "#818998", fontSize: 11 },
          axisLine: { show: false },
          axisTick: { show: false },
        },
        yAxis: [
          {
            type: "value",
            min: 0,
            max: 1,
            axisLabel: { color: "#818998" },
            splitLine: { lineStyle: { color: "#e9edf333" } },
          },
          {
            type: "value",
            axisLabel: { color: "#818998" },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: "Recall",
            type: "line",
            smooth: true,
            data: groups.map((g) => evaluate(g, threshold).recall),
            itemStyle: { color: "#6a9deb" },
          },
          {
            name: "False positive rate",
            type: "line",
            smooth: true,
            data: groups.map((g) => evaluate(g, threshold).fpr),
            itemStyle: { color: "#e58e7e" },
          },
          {
            name: "Сдвиг суммы",
            type: "line",
            yAxisIndex: 1,
            data: groups.map((g) => {
              const normal = g.filter((t) => !t.truth);
              return normal.length
                ? normal.reduce((s, t) => s + t.features[0], 0) / normal.length
                : null;
            }),
            itemStyle: { color: "#ceab66" },
          },
        ],
      }}
    />
  );
}
