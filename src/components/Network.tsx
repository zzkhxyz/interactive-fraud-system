"use client";
import { useEffect, useRef, useState } from "react";
import cytoscape, { Core } from "cytoscape";
import { profiles, type Transaction } from "@/lib/engine";
export default function Network({
  transactions,
  onSelect,
}: {
  transactions: Transaction[];
  onSelect: (t: Transaction) => void;
}) {
  const el = useRef<HTMLDivElement>(null),
    cy = useRef<Core | null>(null);
  const [query, setQuery] = useState("");
  const [onlyRisk, setOnlyRisk] = useState(false);
  const [range, setRange] = useState(0);
  const [account, setAccount] = useState("");
  const filtered = transactions.filter(
    (t) =>
      t.type === "Перевод" &&
      (!onlyRisk || t.risk >= 30) &&
      (!range || t.time > Date.now() - range * 60000),
  );
  useEffect(() => {
    if (!el.current) return;
    const accounts = [
      ...new Set(filtered.flatMap((t) => [t.account, t.recipient])),
    ];
    const elements: cytoscape.ElementDefinition[] = accounts.map((id) => {
      const ts = filtered.filter((t) => t.account === id || t.recipient === id);
      const risk = Math.max(...ts.map((t) => t.risk));
      return {
        data: {
          id,
          label: id,
          risk,
          size: Math.min(46, 20 + ts.length * 1.5),
          color: risk >= 80 ? "#e96868" : risk >= 30 ? "#e6ad43" : "#6b9fe9",
        },
      };
    });
    const pairs = new Map<string, Transaction[]>();
    filtered.forEach((t) => {
      const key = t.account + "_" + t.recipient;
      pairs.set(key, [...(pairs.get(key) || []), t]);
    });
    pairs.forEach((ts, id) =>
      elements.push({
        data: {
          id,
          source: ts[0].account,
          target: ts[0].recipient,
          width: Math.min(5, 1 + ts.length / 3),
          tx: ts[0].id,
        },
      }),
    );
    cy.current = cytoscape({
      container: el.current,
      elements,
      style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            "background-color": "data(color)",
            width: "data(size)",
            height: "data(size)",
            "font-size": 10,
            color: "#667085",
            "text-valign": "bottom",
            "text-margin-y": 8,
            "border-width": 5,
            "border-color": "#ffffff",
            "border-opacity": 0.8,
          },
        },
        {
          selector: "edge",
          style: {
            width: "data(width)",
            "line-color": "#cbd5e1",
            "curve-style": "bezier",
            opacity: 0.55,
            "target-arrow-shape": "triangle",
            "target-arrow-color": "#cbd5e1",
          },
        },
        {
          selector: ":selected",
          style: {
            "border-color": "#007aff",
            "line-color": "#007aff",
            "border-width": 5,
          },
        },
      ],
      layout: { name: "cose", animate: false, padding: 60 },
      minZoom: 0.3,
      maxZoom: 3,
      wheelSensitivity: 0.2,
    });
    cy.current.on("tap", "node", (e) => setAccount(e.target.id()));
    cy.current.on("tap", "edge", (e) => {
      const t = transactions.find((t) => t.id === e.target.data("tx"));
      if (t) onSelect(t);
    });
    const obs = new ResizeObserver(() => cy.current?.resize());
    obs.observe(el.current);
    return () => {
      obs.disconnect();
      cy.current?.destroy();
    };
  }, [transactions, onlyRisk, range]);
  useEffect(() => {
    if (query) {
      const nodes = cy.current
        ?.nodes()
        .filter((n) => n.id().toLowerCase().includes(query.toLowerCase()));
      nodes?.select();
      if (nodes?.length)
        cy.current?.animate({
          fit: { eles: nodes, padding: 150 },
          duration: 200,
        });
    } else cy.current?.elements().unselect();
  }, [query]);
  const profile = profiles.find((p) => p.account === account);
  return (
    <>
      <div className="toolbar">
        <input
          aria-label="Найти аккаунт"
          placeholder="Поиск аккаунта, например ACC-2001"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Временной диапазон графа"
          value={range}
          onChange={(e) => setRange(+e.target.value)}
        >
          <option value="0">Вся сессия</option>
          <option value="5">Последние 5 минут</option>
          <option value="60">Последний час</option>
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={onlyRisk}
            onChange={(e) => setOnlyRisk(e.target.checked)}
          />{" "}
          Только рискованные
        </label>
      </div>
      <div className="network-wrap">
        <div
          ref={el}
          className="network"
          aria-label="Интерактивный граф финансовых переводов"
        />
        {!transactions.length && (
          <div className="network-empty">
            Запустите симуляцию, чтобы увидеть связи
          </div>
        )}
        <div className="zoom">
          <button
            aria-label="Увеличить граф"
            onClick={() => cy.current?.zoom((cy.current.zoom() || 1) * 1.2)}
          >
            +
          </button>
          <button
            aria-label="Уменьшить граф"
            onClick={() => cy.current?.zoom((cy.current.zoom() || 1) / 1.2)}
          >
            −
          </button>
          <button onClick={() => cy.current?.fit(undefined, 50)}>Сброс</button>
        </div>
        {profile && (
          <div className="account-card">
            <button
              className="close-small"
              aria-label="Закрыть профиль"
              onClick={() => setAccount("")}
            >
              ×
            </button>
            <span className="eyebrow">ПРОФИЛЬ АККАУНТА</span>
            <h3>{profile.account}</h3>
            <p>
              {profile.name} · {profile.city}
            </p>
            <p>
              {profile.kind} · {profile.age}
            </p>
            <p>Обычная сумма: ${profile.typical}</p>
            <p>Регистрация: {profile.registered}</p>
            <p>
              {
                filtered.filter(
                  (t) => t.account === account || t.recipient === account,
                ).length
              }{" "}
              связанных операций
            </p>
          </div>
        )}
      </div>
      <div className="legend graph-legend">
        <span>
          <i className="dot blue" />
          Низкий риск
        </span>
        <span>
          <i className="dot amber" />
          Требует проверки
        </span>
        <span>
          <i className="dot red" />
          Высокий риск
        </span>
        <span>
          Нажмите на узел или перевод. Перетащите граф для перемещения.
        </span>
      </div>
    </>
  );
}
