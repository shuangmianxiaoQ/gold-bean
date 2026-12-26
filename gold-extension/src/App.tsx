import { useSyncExternalStore } from "react";
import { IconBell, IconChartLine, IconStack2, IconScale } from "@tabler/icons-react";
import { useGold, type Model } from "./useGold";
import { Home, Detail, Spread } from "./Market";
import { HoldingsView, Trades, TradeEditor } from "./HoldingsView";
import { TradeImportView } from "./TradeImportView";
import { Alerts, AlertEditor } from "./AlertsView";
import { ConverterView } from "./ConverterView";
import { SettingsView, Watchlist } from "./SettingsView";

const systemTheme = matchMedia("(prefers-color-scheme: dark)");
function subscribeTheme(notify: () => void) {
  systemTheme.addEventListener("change", notify);
  return () => systemTheme.removeEventListener("change", notify);
}
const navigation = [
  ["home", "行情", IconChartLine],
  ["portfolio", "持仓", IconStack2],
  ["spread", "价差", IconScale],
  ["alerts", "提醒", IconBell],
] as const;
function Screen({ model }: { model: Model }) {
  switch (model.route.page) {
    case "home":
      return <Home model={model} />;
    case "detail":
      return <Detail model={model} />;
    case "spread":
      return <Spread model={model} />;
    case "portfolio":
      return <HoldingsView model={model} />;
    case "trades":
      return <Trades model={model} />;
    case "trade":
      return <TradeEditor model={model} />;
    case "importTrades":
      return <TradeImportView model={model} />;
    case "alerts":
    case "history":
      return <Alerts model={model} />;
    case "alert":
      return <AlertEditor model={model} />;
    case "settings":
      return <SettingsView model={model} />;
    case "watch":
      return <Watchlist model={model} />;
    case "converter":
      return <ConverterView model={model} />;
  }
}
export function App() {
  const model = useGold();
  const dark = useSyncExternalStore(subscribeTheme, () => systemTheme.matches);
  const preference = model.settings.theme ?? "system";
  const active = model.route.page === "history" ? "alerts" : model.route.page;
  const isTab = navigation.some(([id]) => active === id);
  return (
    <main data-theme={preference === "system" ? (dark ? "dark" : "light") : preference}>
      {model.loaded ? (
        <section className="page" key={model.route.page}>
          <Screen model={model} />
        </section>
      ) : (
        <div className="empty">{model.error || "正在载入…"}</div>
      )}
      {isTab && (
        <nav>
          {navigation.map(([id, title, Icon]) => (
            <button key={id} aria-current={active === id ? "page" : undefined} onClick={() => model.tab(id)}>
              <Icon size={25} />
              {title}
            </button>
          ))}
        </nav>
      )}
      {model.notice && (
        <button className="toast" role="status" onClick={() => model.setNotice("")}>
          {model.notice}
        </button>
      )}
    </main>
  );
}
