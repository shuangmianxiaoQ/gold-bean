import { IconArrowLeft, IconChevronRight, IconEye, IconEyeOff, IconRefresh } from "@tabler/icons-react";
import type { ReactNode } from "react";
import type { ViewProps } from "./useGold";
import { dateInput, formatTime } from "./format";

export function Header({
  title,
  back,
  action,
  children,
}: {
  title: string;
  back?: () => void;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className={back ? "header sub" : "header"}>
      {back ? (
        <button className="icon" aria-label="返回" onClick={back}>
          <IconArrowLeft />
        </button>
      ) : (
        children
      )}
      <h1>{title}</h1>
      <div className="actions">{action}</div>
    </header>
  );
}
export function Brand() {
  return <img className="logo" src="/icons/icon48.png" alt="" />;
}
export function Eye({ model }: ViewProps) {
  const hidden = model.settings.privacy;
  return (
    <button
      className="icon"
      aria-label={hidden ? "显示金额" : "隐藏金额"}
      onClick={() => void model.update({ privacy: !hidden })}
    >
      {hidden ? <IconEyeOff /> : <IconEye />}
    </button>
  );
}
export function Refresh({ model, stale = false }: { model: ViewProps["model"]; stale?: boolean }) {
  const closed = model.reopenAt !== null;
  const title = model.reopenAt
    ? "周末休市，北京时间 " + dateInput(model.reopenAt).replace("T", " ") + " 恢复自动刷新，点击手动刷新"
    : "手动刷新";
  return (
    <button
      className={"refresh " + (model.error || (stale && !closed) ? "warning" : "")}
      aria-label="手动刷新"
      title={model.error || title}
      disabled={model.busy}
      onClick={() => void model.refresh(true)}
    >
      <IconRefresh size={16} className={model.busy ? "spin" : ""} />
      {model.error ? "更新失败" : closed ? "周末休市" : stale ? "上次报价" : formatTime(model.snapshot?.fetchedAt)}
    </button>
  );
}
export function Segments<T extends string>({
  items,
  value,
  onChange,
  underline = false,
}: {
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  underline?: boolean;
}) {
  return (
    <div className={underline ? "tabs" : "segments"}>
      {items.map(([id, label]) => (
        <button type="button" key={id} aria-pressed={id === value} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}
export function LinkRow({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="line link" onClick={onClick}>
      {children}
      <IconChevronRight size={19} />
    </button>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Toggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <input
      aria-label={label}
      className="switch"
      type="checkbox"
      role="switch"
      checked={checked}
      onChange={onChange}
    />
  );
}
