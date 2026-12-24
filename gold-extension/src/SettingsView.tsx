import { useRef, useState } from "react";
import {
  IconCircleCheckFilled,
  IconChevronRight,
  IconCloudCheck,
  IconDeviceDesktop,
  IconFileText,
  IconGripHorizontal,
  IconList,
  IconMoon,
  IconRefresh,
  IconSun,
  IconTag,
} from "@tabler/icons-react";
import { createBackupDocument, parseBackupDocument } from "./backup";
import { MARKETS, labels, visibleIds, ZS } from "./catalog";
import { message, shortDate, shortTime } from "./format";
import { getPersonalData, reconcilePersonalSync, restorePersonalData } from "./storage";
import { QUOTE_ORDER, type BackupDocument, type ExtensionSettings } from "./types";
import type { ViewProps } from "./useGold";
import { Header, LinkRow, Segments } from "./ui";
import { TrendChart } from "./TrendChart";
import "./settings.css";

const themes = [
  ["system", "跟随系统", IconDeviceDesktop],
  ["light", "浅色", IconSun],
  ["dark", "深色", IconMoon],
] as const;

function Appearance({ model }: ViewProps) {
  const id = visibleIds(model.settings).find((key) => MARKETS.includes(key)) ?? ZS;
  const samples = (model.history[id] ?? []).slice(-60);
  return (
    <div className="themes">
      {themes.map(([key, label, Icon]) => (
        <button
          key={key}
          aria-pressed={(model.settings.theme ?? "system") === key}
          onClick={() => void model.update({ theme: key })}
        >
          {(model.settings.theme ?? "system") === key && (
            <IconCircleCheckFilled className="theme-check" size={26} />
          )}
          <div className={"mini-theme " + key}>
            <div>
              <Icon size={15} />
              <b>金豆行情</b>
              {model.settings.privacy ? "••••" : (model.quote(id)?.price.toFixed(2) ?? "—")}
            </div>
            <div>{samples.length ? <TrendChart points={samples} mini /> : <Icon size={25} />}</div>
          </div>
          {label}
        </button>
      ))}
    </div>
  );
}

function Backup({ model }: ViewProps) {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupDocument>();
  async function download() {
    const documentData = createBackupDocument(await getPersonalData(), chrome.runtime.getManifest().version);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(documentData, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "gold-bean-" + new Date().toISOString().slice(0, 10) + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  async function read(selected?: File) {
    if (!selected) return;
    setPending(undefined);
    try {
      setPending(parseBackupDocument(await selected.text()));
    } catch (e) {
      model.setNotice(message(e));
    } finally {
      if (file.current) file.current.value = "";
    }
  }
  async function restore(mode: "merge" | "replace") {
    if (!pending) return;
    if (mode === "replace" && !confirm("将替换全部持仓、提醒和设置，确认覆盖？")) return;
    try {
      await restorePersonalData(pending.data, mode);
      setPending(undefined);
      model.setNotice("已恢复到本机");
    } catch (e) {
      model.setNotice(message(e));
    }
  }
  return (
    <>
      <div className="line">
        <IconFileText />
        数据备份
        <button className="accent push" onClick={() => file.current?.click()}>
          导入
        </button>
        <button className="accent" onClick={() => void download().catch((e) => model.setNotice(message(e)))}>
          导出
        </button>
        <input
          hidden
          type="file"
          ref={file}
          accept=".json,application/json"
          onChange={(e) => void read(e.target.files?.[0])}
        />
      </div>
      {pending && (
        <div className="restore tinted">
          <strong>
            {pending.data.transactions.length} 笔交易 · {pending.data.alerts.length} 个提醒
          </strong>
          <p>合并时保留本机设置和相同 ID 的记录，覆盖会替换本机数据。</p>
          <div className="between">
            <button onClick={() => setPending(undefined)}>取消</button>
            <button className="accent" onClick={() => void restore("merge")}>
              合并导入
            </button>
            <button className="danger" onClick={() => void restore("replace")}>
              覆盖恢复
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function SettingsView({ model }: ViewProps) {
  const [badge, setBadge] = useState(false);
  const [sync, setSync] = useState(false);
  const { settings: s } = model;
  const status = { idle: "尚未同步", syncing: "同步中", error: "同步异常", synced: "已写入同步区" }[
    model.sync.state
  ];
  const mode = s.badgeMode ?? "price";
  return (
    <>
      <Header title="设置" back={model.back} />
      <div className="scroll settings">
        <h3>外观主题</h3>
        <Appearance model={model} />
        <div className="line">
          <IconRefresh />
          刷新间隔
          <Segments
            items={[
              ["10", "10 秒"],
              ["30", "30 秒"],
              ["60", "1 分钟"],
            ]}
            value={String(s.refreshInterval)}
            onChange={(v) =>
              void model.update({ refreshInterval: Number(v) as ExtensionSettings["refreshInterval"] })
            }
          />
        </div>
        <button className="line" aria-expanded={badge} onClick={() => setBadge(!badge)}>
          <IconTag />
          工具栏角标<span className="push">{mode === "return" ? "持仓收益率" : labels[s.badgeQuoteId]}</span>
          <IconChevronRight className="disclosure-arrow" size={17} />
        </button>
        {badge && (
          <div className="extra">
            <Segments<NonNullable<ExtensionSettings["badgeMode"]>>
              items={[
                ["price", "价格"],
                ["change", "日涨跌幅"],
                ["return", "持仓收益率"],
              ]}
              value={mode}
              onChange={(v) => void model.update({ badgeMode: v })}
            />
            {mode !== "return" && (
              <select
                aria-label="角标品种"
                value={s.badgeQuoteId}
                onChange={(e) => void model.update({ badgeQuoteId: e.target.value })}
              >
                {MARKETS.map((id) => (
                  <option key={id} value={id}>
                    {labels[id]}
                  </option>
                ))}
              </select>
            )}
            {mode === "change" && <small>没有昨价时显示 --</small>}
          </div>
        )}
        <LinkRow onClick={() => model.go("watch")}>
          <label>
            <IconList />
            自选与排序
          </label>
          <span>{visibleIds(s).length} 项</span>
        </LinkRow>
        <h3>数据管理</h3>
        <button className="line" aria-expanded={sync} onClick={() => setSync(!sync)}>
          <IconCloudCheck />
          Chrome 同步
          <span className={"push " + (model.sync.state === "error" ? "danger" : "")}>{status}</span>
          <IconChevronRight className="disclosure-arrow" size={17} />
        </button>
        {sync && (
          <div className="extra">
            <small>
              {model.sync.error ||
                (model.sync.lastSyncedAt
                  ? "最近写入 " +
                    shortDate(model.sync.lastSyncedAt) +
                    " " +
                    shortTime(model.sync.lastSyncedAt)
                  : "等待首次同步")}
            </small>
            <p>跨设备需要相同的扩展 ID 和开启同步的 Chrome 账号。行情走势与触发记录仅保存在本机。</p>
            <button
              className="outline"
              disabled={model.sync.state === "syncing"}
              onClick={() => void reconcilePersonalSync()}
            >
              立即同步
            </button>
          </div>
        )}
        <Backup model={model} />
        <p className="version">金豆行情 v{chrome.runtime.getManifest().version}</p>
      </div>
    </>
  );
}

export function Watchlist({ model }: ViewProps) {
  const [ids, setIds] = useState(() => visibleIds(model.settings));
  const dragging = useRef("");
  const rest = QUOTE_ORDER.filter((id) => !ids.includes(id));
  function move(id: string, target: number) {
    if (!ids.includes(id) || target < 0 || target >= ids.length) return;
    const next = ids.filter((i) => i !== id);
    next.splice(target, 0, id);
    setIds(next);
  }
  async function done() {
    if (await model.update({ watchOrder: ids, hiddenQuoteIds: rest })) model.back();
  }
  const top = ids.find((id) => MARKETS.includes(id));
  return (
    <>
      <Header
        title="自选与排序"
        back={model.back}
        action={
          <button className="accent" onClick={() => void done()}>
            完成
          </button>
        }
      />
      <div className="scroll watch">
        <div className="between">
          <h3>已选行情 · {ids.length}</h3>
          <small>拖动调整顺序</small>
        </div>
        {ids.map((id, i) => (
          <div
            className="line"
            key={id}
            draggable
            onDragStart={(e) => {
              dragging.current = id;
              e.dataTransfer.setData("text/plain", id);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              move(dragging.current, i);
            }}
            onDragEnd={() => {
              dragging.current = "";
            }}
          >
            <label>
              <input type="checkbox" checked onChange={() => setIds(ids.filter((key) => id !== key))} />
              {labels[id]}
            </label>
            {id === top && <small className="tinted accent">置顶</small>}
            <button
              title="拖动排序，点击置顶"
              aria-label={"置顶" + labels[id]}
              onClick={() => move(id, 0)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(id, i + (e.key === "ArrowUp" ? -1 : 1));
                }
              }}
            >
              <IconGripHorizontal />
            </button>
          </div>
        ))}
        {!!rest.length && <h3>更多行情</h3>}
        {rest.map((id) => (
          <label key={id} className="line">
            <input type="checkbox" checked={false} onChange={() => setIds([...ids, id])} />
            {labels[id]}
          </label>
        ))}
        <p>隐藏行情不影响已设提醒</p>
      </div>
    </>
  );
}
