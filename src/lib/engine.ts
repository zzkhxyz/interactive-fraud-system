export const featureNames = [
  "Отклонение суммы",
  "Частота операций",
  "Новая география",
  "Новое устройство",
  "Необычное время",
  "Новая категория",
];
export const scenarios = [
  "Всплеск активности",
  "Аномальная сумма",
  "Географическая аномалия",
  "Смена поведения",
  "Захват аккаунта",
  "Сеть переводов",
];
export type Tree = {
  nodeid: number;
  leaf?: number;
  split?: string;
  split_condition?: number;
  yes?: number;
  no?: number;
  children?: Tree[];
};
export type Model = {
  version: string;
  features: string[];
  baseline: number[];
  threshold: number;
  trees: Tree[];
  isolation: {
    feature: number[];
    threshold: number[];
    left: number[];
    right: number[];
    samples: number[];
  }[];
  isolation_samples: number;
  test: {
    precision: number;
    recall: number;
    f1: number;
    roc_auc: number;
    pr_auc: number;
    fpr: number;
    confusion: number[];
    samples: number;
  };
  shap_importance: number[];
  split: { train: number; validation: number; test: number };
};
export type Profile = {
  id: string;
  name: string;
  account: string;
  city: string;
  typical: number;
  kind: string;
  device: string;
  registered: string;
  age: string;
  frequency: number;
};
export type Rule = {
  id: string;
  name: string;
  feature: number;
  threshold: number;
  severity: string;
  enabled: boolean;
};
export const defaultRules: Rule[] = [
  {
    id: "R-01",
    name: "Сумма выше привычной",
    feature: 0,
    threshold: 5,
    severity: "HIGH",
    enabled: true,
  },
  {
    id: "R-02",
    name: "Высокая частота операций",
    feature: 1,
    threshold: 10,
    severity: "HIGH",
    enabled: true,
  },
  {
    id: "R-03",
    name: "Новая география",
    feature: 2,
    threshold: 0.5,
    severity: "WARNING",
    enabled: true,
  },
  {
    id: "R-04",
    name: "Неизвестное устройство",
    feature: 3,
    threshold: 0.5,
    severity: "WARNING",
    enabled: true,
  },
];
export type Transaction = {
  id: string;
  simulationId: string;
  userId: string;
  account: string;
  recipient: string;
  amount: number;
  currency: string;
  time: number;
  merchant: string;
  category: string;
  type: string;
  city: string;
  device: string;
  channel: string;
  features: number[];
  truth: boolean;
  scenario: string;
  probability: number;
  anomaly: number;
  risk: number;
  decision: "block" | "review" | "allow";
  rules: {
    id: string;
    name: string;
    value: number;
    threshold: number;
    severity: string;
    time: number;
  }[];
  analyst?: "fraud" | "legitimate" | "escalated";
  notes: { text: string; time: number }[];
};
export type Config = {
  mode: string;
  speed: number;
  duration: number;
  fraud: number;
  drift: boolean;
  weights: number[];
};
export const defaultConfig: Config = {
  mode: "mixed",
  speed: 5,
  duration: 0,
  fraud: 18,
  drift: false,
  weights: [1, 1, 1, 1, 1, 1],
};
export type Audit = {
  id: string;
  tx: string;
  action: string;
  time: number;
  details: string;
};
export type Session = {
  id: string;
  started: number;
  elapsed: number;
  status: "ready" | "running" | "paused" | "stopped";
  config: Config;
  transactions: Transaction[];
  audit: Audit[];
  example?: boolean;
  server?: boolean;
};
export function createSession(config: Config = defaultConfig): Session {
  return {
    id: "SIM-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
    started: Date.now(),
    elapsed: 0,
    status: "ready",
    config: { ...config, weights: [...config.weights] },
    transactions: [],
    audit: [],
  };
}
const cities = ["Алматы", "Астана", "Лондон", "Берлин", "Сингапур", "Торонто"];
const names = [
  "Александр К.",
  "Мария С.",
  "Даниил В.",
  "Алина М.",
  "Михаил П.",
  "София А.",
  "Артём Н.",
  "Елена Р.",
];
export const profiles: Profile[] = Array.from({ length: 48 }, (_, i) => ({
  id: `USR-${String(1000 + i)}`,
  name: names[i % 8],
  account: `ACC-${2000 + i}`,
  city: cities[i % 6],
  typical: [65, 180, 42, 390, 95, 28][i % 6],
  kind: [
    "Обычный",
    "Крупные покупки",
    "Редкая активность",
    "Частые операции",
    "Новый клиент",
    "Неактивный",
  ][i % 6],
  device: `DEV-${300 + i}`,
  registered: `202${3 + (i % 3)}-0${(i % 8) + 1}-12`,
  age: ["18–24", "25–34", "35–44", "45–54"][i % 4],
  frequency: [2, 3, 1, 8, 2, 1][i % 6],
}));
export function treeValue(tree: Tree, features: number[]): number {
  if (tree.leaf !== undefined) return tree.leaf;
  const idx = Number(tree.split!.replace("f", ""));
  const child = features[idx] < tree.split_condition! ? tree.yes : tree.no;
  return treeValue(
    tree.children!.find((x) => x.nodeid === child)!,
    features,
  );
}
export function probability(model: Model, features: number[]): number {
  const margin = model.trees.reduce((s, t) => s + treeValue(t, features), 0);
  return 1 / (1 + Math.exp(-margin));
}
function c(n: number): number {
  return n <= 1
    ? 0
    : n === 2
      ? 1
      : 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
}
export function anomalyScore(model: Model, f: number[]): number {
  let depth = 0;
  for (const t of model.isolation) {
    let n = 0,
      d = 0;
    while (t.left[n] !== -1) {
      n = f[t.feature[n]] <= t.threshold[n] ? t.left[n] : t.right[n];
      d++;
    }
    depth += d + c(t.samples[n]);
  }
  return Math.pow(
    2,
    -depth / model.isolation.length / c(model.isolation_samples),
  );
}
export function score(
  model: Model,
  features: number[],
  rules: Rule[],
  time: number,
) {
  const p = probability(model, features),
    anomaly = anomalyScore(model, features);
  const hits = rules
    .filter((r) => r.enabled && features[r.feature] > r.threshold)
    .map((r) => ({
      id: r.id,
      name: r.name,
      value: features[r.feature],
      threshold: r.threshold,
      severity: r.severity,
      time,
    }));
  const ruleScore = Math.min(
    1,
    hits.reduce((s, r) => s + (r.severity === "HIGH" ? 0.4 : 0.2), 0),
  );
  const risk = Math.round(
    Math.min(
      100,
      (p * 0.78 +
        ruleScore * 0.16 +
        Math.max(0, (anomaly - 0.4) / 0.4) * 0.06) *
        100,
    ),
  );
  return {
    probability: p,
    anomaly,
    risk,
    decision: (risk >= 80
      ? "block"
      : risk >= 30
        ? "review"
        : "allow") as Transaction["decision"],
    rules: hits,
  };
}
export function generate(
  model: Model,
  session: Session,
  rules: Rule[],
  now = Date.now(),
  random = Math.random,
): Transaction {
  const fraud = random() < session.config.fraud / 100;
  let s = -1;
  if (fraud) {
    const weights =
      session.config.mode === "custom"
        ? session.config.weights
        : [1, 1, 1, 1, 1, 1];
    let pick = random() * weights.reduce((a, b) => a + b, 0);
    s = weights.findIndex((w) => (pick -= w) < 0);
    if (s < 0) s = 0;
  }
  // Velocity attacks concentrate real events on the same account. No fabricated counts.
  const pool =
    s === 0 ? profiles.slice(0, 2) : s === 5 ? profiles.slice(2, 8) : profiles;
  const profile = pool[Math.floor(random() * pool.length)];
  const history = session.transactions.filter(
    (t) => t.userId === profile.id && t.time < now,
  );
  const recent = history.filter((t) => t.time > now - 300000).length;
  const gaussian =
    Math.sqrt(-2 * Math.log(Math.max(0.00001, random()))) *
    Math.cos(2 * Math.PI * random());
  let ratio = Math.exp(gaussian * 0.5);
  const velocity = recent;
  let geo = random() < 0.07 ? 1 : 0,
    device = random() < 0.08 ? 1 : 0,
    merchant = random() < 0.1 ? 1 : 0;
  const eventHour = new Date(now).getUTCHours();
  const preferredStart = Number(profile.id.slice(4)) % 12;
  const hour = (eventHour - preferredStart + 24) % 24 > 19 ? 1 : 0;
  if (s === 1) ratio *= 4 + random() * 14;
  if (s === 2) {
    geo = 1;
    ratio *= 1 + random() * 2;
  }
  if (s === 3) {
    device = 1;
    merchant = 1;
    ratio *= 2 + random() * 5;
  }
  if (s === 4) {
    geo = 1;
    device = 1;
    ratio *= 2 + random() * 7;
  }
  if (s === 5) {
    merchant = 1;
    ratio *= 1 + random() * 3;
  }
  if (!fraud && random() < 0.035) {
    ratio *= 3 + random() * 6;
    device = random() < 0.4 ? 1 : device;
  }
  if (session.config.drift && !fraud)
    ratio *= 1 + Math.min(session.elapsed / 300, 2);
  const amount = Math.round(profile.typical * ratio * 100) / 100;
  const f = [ratio, velocity, geo, device, hour, merchant];
  const output = score(model, f, rules, now);
  return {
    id: "TX-" + crypto.randomUUID(),
    simulationId: session.id,
    userId: profile.id,
    account: profile.account,
    recipient:
      s === 5
        ? profiles[2 + ((Number(profile.id.slice(4)) + 1) % 6)].account
        : profiles[
            (Number(profile.id.slice(4)) + 1 + Math.floor(random() * 7)) %
              profiles.length
          ].account,
    amount,
    currency: "USD",
    time: now,
    merchant: "MRC-" + (100 + Math.floor(random() * 80)),
    category: merchant
      ? "Digital services"
      : ["Retail", "Travel", "Groceries", "Dining"][Math.floor(random() * 4)],
    type:
      s === 5
        ? "Перевод"
        : ["Покупка", "Перевод", "Онлайн-оплата"][Math.floor(random() * 3)],
    city: geo
      ? cities[
          (cities.indexOf(profile.city) + 1 + Math.floor(random() * 5)) % 6
        ]
      : profile.city,
    device: device ? "DEV-NEW-" + Math.floor(random() * 1000) : profile.device,
    channel: device ? "Web" : "Mobile",
    features: f,
    truth: fraud,
    scenario: s < 0 ? "Обычная операция" : scenarios[s],
    ...output,
    notes: [],
  };
}
export function evaluate(transactions: Transaction[], threshold = 0.5) {
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0,
    blocked = 0;
  for (const t of transactions) {
    const pred = t.probability >= threshold;
    if (pred && t.truth) tp++;
    if (pred && !t.truth) fp++;
    if (!pred && !t.truth) tn++;
    if (!pred && t.truth) fn++;
    if (t.decision !== "allow") blocked += t.amount;
  }
  return {
    tp,
    fp,
    tn,
    fn,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    fpr: fp + tn ? fp / (fp + tn) : null,
    blocked,
  };
}
// Exact interventional Shapley values relative to the training median (6 features).
export function explain(model: Model, features: number[]): number[] {
  const n = features.length;
  const fact = (v: number): number => (v <= 1 ? 1 : v * fact(v - 1));
  const values = Array.from({ length: 1 << n }, (_, mask) =>
    probability(
      model,
      features.map((v, i) => (mask & (1 << i) ? v : model.baseline[i])),
    ),
  );
  return features.map((_, i) => {
    let sum = 0;
    for (let mask = 0; mask < 1 << n; mask++) {
      if (mask & (1 << i)) continue;
      const k = mask.toString(2).replace(/0/g, "").length;
      sum +=
        ((fact(k) * fact(n - k - 1)) / fact(n)) *
        (values[mask | (1 << i)] - values[mask]);
    }
    return sum;
  });
}
