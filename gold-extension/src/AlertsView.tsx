import { useState } from "react";
import {
  IconBell,
  IconArrowDownRight,
  IconArrowUpRight,
  IconActivityHeartbeat,
  IconChevronRight,
  IconMoon,
  IconPlus,
} from "@tabler/icons-react";
import { alertTitle, conditionText } from "./alerts";
import { LONDON, MARKETS, ZS, labels } from "./catalog";
import { amount, message, shortDate, shortTime } from "./format";
import { chinaDayStart, DAY_MS } from "./quoteMetrics";
import { saveAlerts } from "./storage";
import type { AlertDirection, AlertIntent, AlertKind, AlertNotifyMode, PriceAlert } from "./types";
import type { Model, ViewProps } from "./useGold";
import { Empty, Header, Segments, Toggle } from "./ui";
import "./alerts.css";

function SymbolIcon({ kind, direction }: { kind?: AlertKind; direction: AlertDirection }) {
  const Icon =
    kind === "movement"
      ? IconActivityHeartbeat
      : direction === "above"
        ? IconArrowUpRight
        : IconArrowDownRight;
  return (
    <span className="alert-icon">
      <Icon size={24} />
    </span>
  );
}

function distance(model: Model, alert: PriceAlert) {
  if (alert.completed) return "已完成";
  if (!alert.enabled) return "已暂停";
  if (alert.kind === "movement") return "按最近 5 分钟连续采样计算";
  const q = model.live(alert.quoteId);
  if (!q) return "等待有效报价";
  let target = alert.threshold;
  if (alert.kind === "costPercent") {
    const position = model.book.positions.find((p) => p.quoteId === q.id);
    if (!position) return "等待持仓";
    target = position.averageCost * (1 + alert.threshold / 100);
  }
  const above = alert.direction === "above";
  const remain = above ? target - q.price : q.price - target;
  if (remain <= 0) return alert.conditionMet ? "已触发，等待重新穿越" : "已达到条件，等待后台检查";
  return (above ? "还需上涨 " : "还需下跌 ") + amount(remain) + " " + q.unit;
}

function Quiet({ model }: ViewProps) {
  const current = model.settings.quiet ?? { enabled: false, start: "23:00", end: "07:00" };
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(current);
  return (
    <div className="quiet tinted">
      <button className="between" aria-expanded={open} onClick={() => setOpen(!open)}>
        <IconMoon />
        <strong>免打扰</strong>
        {current.enabled ? current.start + " – " + current.end : "未开启"}
        <IconChevronRight className="disclosure-arrow" size={17} />
      </button>
      {open && (
        <div>
          <label className="line">
            北京时间
            <Toggle
              label="开启免打扰"
              checked={draft.enabled}
              onChange={() => setDraft({ ...draft, enabled: !draft.enabled })}
            />
          </label>
          <div className="between">
            <input
              type="time"
              aria-label="开始"
              value={draft.start}
              onChange={(e) => setDraft({ ...draft, start: e.target.value })}
            />
            至
            <input
              aria-label="结束"
              type="time"
              value={draft.end}
              onChange={(e) => setDraft({ ...draft, end: e.target.value })}
            />
          </div>
          <p>静默期间只记入触发记录。单次提醒触发后即完成。</p>
          <button
            className="outline"
            disabled={!draft.start || !draft.end || draft.start === draft.end}
            onClick={async () => {
              if (await model.update({ quiet: draft })) setOpen(false);
            }}
          >
            保存时段
          </button>
        </div>
      )}
    </div>
  );
}

function TriggerLog({ model }: ViewProps) {
  const today = chinaDayStart(Date.now());
  if (!model.events.length) return <Empty>本机还没有触发记录</Empty>;
  return (
    <>
      {model.events.map((event, i) => {
        const day = chinaDayStart(event.time);
        return (
          <div key={event.id}>
            {(!i || day !== chinaDayStart(model.events[i - 1].time)) && (
              <div className="date-title">
                {day === today ? <b>今天</b> : day === today - DAY_MS ? <b>昨天</b> : null} {shortDate(day)}
              </div>
            )}
            <div className="event line">
              <SymbolIcon {...event} />
              <div>
                <div className="between">
                  <strong>{event.title}</strong>
                  <small>{shortTime(event.time)}</small>
                </div>
                <span>
                  {event.message}
                  {event.muted ? " · 静默" : ""}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

export function Alerts({ model }: ViewProps) {
  const log = model.route.page === "history";
  const active = model.alerts.filter((a) => a.enabled && !a.completed).length;
  async function toggle(alert: PriceAlert) {
    try {
      const next = { ...alert, enabled: !alert.enabled, completed: false, conditionMet: false };
      await saveAlerts(model.alerts.map((a) => (a.id === alert.id ? next : a)));
    } catch (e) {
      model.setNotice(message(e));
    }
  }
  return (
    <>
      <Header
        title="价格提醒"
        action={
          <button className="outline" onClick={() => model.go("alert", ZS)}>
            <IconPlus size={18} />
            新建
          </button>
        }
      />
      <div className="alert-tabs">
        <Segments
          underline
          items={[
            ["alerts", "进行中 " + active],
            ["history", "触发记录"],
          ]}
          value={log ? "history" : "alerts"}
          onChange={(id) => (id === "history" ? model.go("history") : model.tab("alerts"))}
        />
      </div>
      <div className="scroll alerts" key={String(log)}>
        {log ? (
          <TriggerLog model={model} />
        ) : (
          <>
            {!model.alerts.length && <Empty>点击「新建」设置你的第一个提醒</Empty>}
            {model.alerts.map((a) => {
              const unit =
                model.quote(a.quoteId)?.unit ??
                (a.quoteId === LONDON || a.quoteId === "new_york_gold" ? "美元/盎司" : "元/克");
              return (
                <div className="line alert" key={a.id}>
                  <button onClick={() => model.go("alert", a.quoteId, a.id)}>
                    <SymbolIcon {...a} />
                    <span>
                      <strong>{alertTitle(a)}</strong>
                      <span>{conditionText(a, unit)}</span>
                      <small>{distance(model, a)}</small>
                    </span>
                  </button>
                  <Toggle
                    label={alertTitle(a) + "开关"}
                    checked={a.enabled}
                    onChange={() => void toggle(a)}
                  />
                </div>
              );
            })}
            <Quiet model={model} />
          </>
        )}
      </div>
    </>
  );
}

const intents = [
  ["buy", "买入价"],
  ["takeProfit", "止盈价"],
  ["costChange", "成本涨跌"],
  ["movement", "快速波动"],
] as const;
export function AlertEditor({ model }: ViewProps) {
  const old = model.alerts.find((a) => a.id === model.route.edit);
  const [id, setId] = useState(model.route.id ?? ZS);
  const quote = model.live(id);
  const [intent, setIntent] = useState<AlertIntent>(
    old?.intent ??
      (old?.kind === "costPercent" ? "costChange" : old?.direction === "above" ? "takeProfit" : "buy"),
  );
  const [direction, setDirection] = useState<AlertDirection>(old?.direction ?? "below");
  const [input, setInput] = useState(old ? String(Math.abs(old.threshold)) : (quote?.price.toFixed(2) ?? ""));
  const [mode, setMode] = useState<AlertNotifyMode>(old ? (old.notifyMode ?? "cross") : "once");
  const [error, setError] = useState("");
  const cost = intent === "costChange",
    fast = intent === "movement";
  const kind: AlertKind = cost ? "costPercent" : fast ? "movement" : "price";
  const unit = model.quote(id)?.unit ?? (id === LONDON || id === "new_york_gold" ? "美元/盎司" : "元/克");
  const position = model.book.positions.find((p) => p.quoteId === id);
  const threshold = Number(input);
  const rule: PriceAlert = {
    id: old?.id ?? "",
    quoteId: id,
    quoteName: labels[id],
    intent,
    kind,
    direction,
    threshold: cost && direction === "below" ? -threshold : threshold,
    notifyMode: mode,
    enabled: true,
    completed: false,
    conditionMet: false,
    createdAt: old?.createdAt ?? Date.now(),
  };
  function choose(next: AlertIntent) {
    setIntent(next);
    setDirection(next === "buy" ? "below" : "above");
    setError("");
    setInput(next === "movement" ? "1" : next === "costChange" ? "5" : (quote?.price.toFixed(2) ?? ""));
  }
  async function save(remove = false) {
    try {
      if (model.route.edit && !old) throw new Error("该提醒已不存在，请返回刷新");
      if (!remove && (!(threshold > 0) || !Number.isFinite(threshold)))
        throw new Error("请输入大于零的目标值");
      if (!remove && cost && !position) throw new Error("请先添加该产品持仓");
      if (remove && !confirm("确认删除这个提醒？")) return;
      const rows = remove
        ? model.alerts.filter((a) => a.id !== old?.id)
        : old
          ? model.alerts.map((a) => (a.id === old.id ? rule : a))
          : [...model.alerts, { ...rule, id: crypto.randomUUID() }];
      await saveAlerts(rows);
      model.tab("alerts");
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <>
      <Header
        title={old ? "编辑提醒" : "新建提醒"}
        back={model.back}
        action={
          old && (
            <button className="danger" onClick={() => void save(true)}>
              删除
            </button>
          )
        }
      />
      <div className="scroll edit-alert">
        <label className="line">
          行情品种
          <select
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              if (!cost && !fast) setInput(model.live(e.target.value)?.price.toFixed(2) ?? "");
            }}
          >
            {MARKETS.map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
          </select>
        </label>
        <div className="tinted wave current">
          当前价格<b>{amount(quote?.price)}</b>
          {unit}
        </div>
        <h3>提醒条件</h3>
        <Segments<AlertIntent> items={intents} value={intent} onChange={choose} />
        {cost && (
          <Segments<AlertDirection>
            items={[
              ["above", "盈利达到"],
              ["below", "亏损达到"],
            ]}
            value={direction}
            onChange={setDirection}
          />
        )}
        <label className="big-input">
          {fast ? "5 分钟波动" : cost ? "相对成本" : direction === "above" ? "涨至" : "跌至"}
          <input
            type="number"
            step="any"
            aria-label="提醒目标"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {fast || cost ? "%" : unit}
        </label>
        <p>
          {cost && !position ? "请先添加该产品持仓" : threshold > 0 ? distance(model, rule) : "请输入目标值"}
        </p>
        <h3>提醒频率</h3>
        {(["once", "cross"] as const).map((key) => (
          <label className="line radio" key={key}>
            <input name="mode" type="radio" checked={mode === key} onChange={() => setMode(key)} />
            {key === "once" ? "仅提醒一次" : "每次重新穿越"}
          </label>
        ))}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
      </div>
      <footer>
        <button className="primary" onClick={() => void save()}>
          <IconBell size={21} />
          {old ? "保存并启用" : "保存提醒"}
        </button>
      </footer>
    </>
  );
}
