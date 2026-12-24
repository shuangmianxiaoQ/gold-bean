import { useState } from "react";
import { IconPencil } from "@tabler/icons-react";
import { AU, DOMESTIC, LONDON, OUNCE, labels } from "./catalog";
import { amount, shortDate, shortTime } from "./format";
import type { ViewProps } from "./useGold";
import { Empty, Header, Segments } from "./ui";

export function ConverterView({ model }: ViewProps) {
  const [mode, setMode] = useState("forward");
  const forward = mode === "forward";
  const [product, setProduct] = useState(AU);
  const [manual, setManual] = useState<string>();
  const [value, setValue] = useState<string>();
  const rates = model.snapshot?.exchangeRates;
  const spot = model.live(LONDON)?.price;
  const source = forward ? spot : model.live(product)?.price;
  const input = value ?? source?.toFixed(2) ?? "";
  const fx = manual === undefined ? rates?.usdCny : Number(manual);
  const target = Number(input);
  // Preserve each product's current premium when estimating either direction.
  const theoretical = target > 0 && fx && fx > 0 ? (target * fx) / OUNCE : undefined;
  const baseline = spot && rates ? (spot * rates.usdCny) / OUNCE : undefined;
  const reverse =
    spot && rates && target > 0 && source && fx && fx > 0
      ? ((target / source) * spot * rates.usdCny) / fx
      : undefined;
  return (
    <>
      <Header title="金价换算" back={model.back} />
      <div className="scroll converter">
        <Segments
          items={[
            ["forward", "伦敦金 → 国内"],
            ["reverse", "国内 → 伦敦金"],
          ]}
          value={mode}
          onChange={(v) => {
            setValue(undefined);
            setMode(v);
          }}
        />
        <label className="line">
          美元兑人民币
          <input
            aria-label="美元兑人民币"
            type="number"
            step="any"
            value={manual ?? rates?.usdCny.toFixed(4) ?? ""}
            onChange={(e) => setManual(e.target.value)}
          />
          <IconPencil size={18} />
        </label>
        {manual !== undefined ? (
          <button className="accent" onClick={() => setManual(undefined)}>
            恢复实时汇率
          </button>
        ) : (
          rates && (
            <small>
              {model.snapshot?.staleSources?.includes("exchangeRate") ? "沿用汇率" : "汇率更新"}{" "}
              {shortDate(rates.sourceTime)} {shortTime(rates.sourceTime)}
            </small>
          )
        )}
        {forward ? (
          <h3>伦敦金目标价</h3>
        ) : (
          <label className="between">
            国内目标价
            <select
              value={product}
              onChange={(e) => {
                setProduct(e.target.value);
                setValue(undefined);
              }}
            >
              {DOMESTIC.map((id) => (
                <option value={id} key={id}>
                  {labels[id]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="big-input">
          {forward ? "$" : "¥"}
          <input
            aria-label="目标价格"
            type="number"
            step="any"
            value={input}
            onChange={(e) => setValue(e.target.value)}
          />
          {forward ? "美元/盎司" : "元/克"}
        </label>
        <div className="quick">
          {[-2, -1, 0, 1, 2].map((percent) => (
            <button
              key={percent}
              disabled={!source}
              onClick={() => setValue(percent === 0 ? undefined : (source! * (1 + percent / 100)).toFixed(2))}
            >
              {percent === 0 ? "当前" : (percent > 0 ? "+" : "") + percent + "%"}
            </button>
          ))}
        </div>
        <div className="tinted wave estimate">
          {forward ? "人民币理论金价" : "对应伦敦金"}
          <div>
            <b>{forward ? "¥" + amount(theoretical) : "$" + amount(reverse)}</b>{" "}
            {forward ? "元/克" : "美元/盎司"}
          </div>
        </div>
        {forward && baseline ? (
          <>
            <h3>国内估算价</h3>
            {DOMESTIC.map((id) => {
              const price = model.live(id)?.price;
              return (
                <div className="line" key={id}>
                  {labels[id]}
                  <b>¥{amount(theoretical && price ? (theoretical * price) / baseline : undefined)}</b>
                </div>
              );
            })}
          </>
        ) : !baseline ? (
          <Empty>暂无有效的伦敦金或基准汇率，无法估算价差</Empty>
        ) : (
          <div className="line">
            当前伦敦金<b>${amount(spot)}</b>
          </div>
        )}
        <p>按当前价差估算，仅供参考</p>
      </div>
    </>
  );
}
