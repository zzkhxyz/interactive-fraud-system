import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  probability,
  anomalyScore,
  explain,
  score,
  evaluate,
  generate,
  createSession,
  defaultRules,
  defaultConfig,
  profiles,
  type Model,
  type Transaction,
} from "../src/lib/engine";
const model: Model = JSON.parse(readFileSync("public/model.json", "utf8"));
const fixtures: { features: number[]; probability: number; anomaly: number }[] =
  JSON.parse(readFileSync("tests/parity.json", "utf8"));
test("exported XGBoost and Isolation Forest reproduce Python predictions", () => {
  for (const f of fixtures) {
    assert.ok(Math.abs(probability(model, f.features) - f.probability) < 1e-6);
    assert.ok(Math.abs(anomalyScore(model, f.features) - f.anomaly) < 1e-8);
  }
});
test("Shapley contributions sum to the difference from the baseline", () => {
  for (const f of fixtures.slice(0, 6)) {
    const contributions = explain(model, f.features);
    const delta =
      probability(model, f.features) - probability(model, model.baseline);
    assert.ok(
      Math.abs(contributions.reduce((a, b) => a + b, 0) - delta) < 1e-10,
    );
  }
});
test("evaluation uses actual positive/negative denominators and never analyst decisions", () => {
  const list = [
    {
      truth: true,
      probability: 0.8,
      decision: "block",
      amount: 50,
      analyst: "legitimate",
    },
    { truth: true, probability: 0.1, decision: "allow", amount: 10 },
    { truth: false, probability: 0.8, decision: "review", amount: 20 },
    { truth: false, probability: 0.1, decision: "allow", amount: 10 },
  ] as Transaction[];
  const m = evaluate(list, 0.5);
  assert.equal(m.recall, 0.5);
  assert.equal(m.fpr, 0.5);
  assert.equal(m.precision, 0.5);
  assert.equal(m.blocked, 70);
  assert.equal(evaluate([]).recall, null);
});
test("rule edits change only new scores and records retain thresholds", () => {
  const f = [8, 15, 0, 1, 0, 0];
  const first = score(model, f, defaultRules, 123);
  const second = score(model, f, [], 124);
  assert.ok(first.risk >= second.risk);
  assert.equal(first.rules[0].threshold, 5);
  assert.equal(first.rules[0].time, 123);
  assert.equal(second.rules.length, 0);
});
test("generator derives amount from profile, velocity from past events, and IDs are unique", () => {
  const s = createSession({ ...defaultConfig, fraud: 0 });
  let seed = 11;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 200; i++) {
    const now = 1700000000000 + i * 1000;
    const t = generate(model, s, defaultRules, now, random);
    const p = profiles.find((p) => p.id === t.userId)!;
    const prior = s.transactions.filter(
      (x) => x.userId === t.userId && x.time > now - 300000 && x.time < now,
    );
    assert.equal(t.features[1], prior.length);
    assert.ok(Math.abs(t.amount - p.typical * t.features[0]) < 0.006);
    assert.equal(t.truth, false);
    assert.notEqual(t.account, t.recipient);
    s.transactions.push(t);
  }
  assert.equal(new Set(s.transactions.map((t) => t.id)).size, 200);
});
test("detection has no label input: output depends on features and rules only", () => {
  const a = score(model, [1, 2, 0, 0, 0, 0], defaultRules, 10);
  const b = score(model, [1, 2, 0, 0, 0, 0], defaultRules, 10);
  assert.deepEqual(a, b);
  assert.ok(a.probability < 0.5);
  assert.ok(
    score(model, [18, 25, 1, 1, 1, 1], defaultRules, 10).probability > 0.9,
  );
});
