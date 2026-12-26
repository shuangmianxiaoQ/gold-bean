import { useRef, useState } from "react";
import { IconFileUpload } from "@tabler/icons-react";
import { dateInput, message } from "./format";
import { validateTransactions } from "./holdings";
import { getTransactions, saveTransactions } from "./storage";
import { previewTrades } from "./tradeImport";
import type { HoldingTransaction } from "./types";
import { Header } from "./ui";
import type { ViewProps } from "./useGold";

const example = JSON.stringify(
  {
    platform: "浙商积存金",
    transactions: [
      {
        type: "buy",
        time: "2026-01-08 14:32:16",
        grams: 5.2368,
        price: 895.62,
        fee: 0,
      },
    ],
  },
  null,
  2,
);

interface Preview {
  existing: HoldingTransaction[];
  rows: ReturnType<typeof previewTrades>;
}

export function TradeImportView({ model }: ViewProps) {
  const file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function review(input: string, existing = model.transactions) {
    try {
      setPreview({ existing, rows: previewTrades(input, existing) });
      setError("");
    } catch (e) {
      setPreview(undefined);
      setError(message(e));
    }
  }

  async function readFile(selected?: File) {
    if (!selected) return;
    setBusy(true);
    try {
      const input = await selected.text();
      setText(input);
      review(input);
    } catch {
      setError("文件读取失败，请重新选择或粘贴 JSON");
    } finally {
      if (file.current) file.current.value = "";
      setBusy(false);
    }
  }

  const selected = preview?.rows.filter((row) => row.selected).map((row) => row.trade) ?? [];
  let problem = "";
  if (preview && selected.length) {
    try {
      validateTransactions([...preview.existing, ...selected]);
    } catch (e) {
      problem = message(e);
    }
  }

  async function save() {
    if (!preview || busy || !selected.length || problem) return;
    setBusy(true);
    try {
      const current = await getTransactions();
      if (JSON.stringify(current) !== JSON.stringify(preview.existing)) {
        review(text, current);
        setError("交易记录已变化，已重新检查重复项，请再次确认");
        return;
      }
      await saveTransactions([...current, ...selected]);
      model.back();
      model.setNotice("已导入 " + selected.length + " 笔交易");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header
        title={preview ? "确认交易" : "导入交易"}
        back={() => {
          if (busy) return;
          if (!preview) return model.back();
          setPreview(undefined);
          setError("");
        }}
      />
      {preview ? (
        <div className="scroll trade-import" key="review">
          <div className="between">
            <h3>{preview.rows[0].trade.quoteName}</h3>
            <span>
              已选 {selected.length} / {preview.rows.length} 笔
            </span>
          </div>
          <p>
            仅追加勾选的交易，保留已有记录。
            {preview.rows.some((r) => r.duplicate) && "疑似重复项默认不选，请核对。"}
          </p>
          <div>
            {preview.rows.map(({ trade, duplicate, selected }, index) => (
              <label className="import-row line" key={trade.id}>
                <input
                  type="checkbox"
                  aria-label={"选择第 " + (index + 1) + " 笔"}
                  checked={selected}
                  disabled={busy}
                  onChange={() => {
                    const rows = [...preview.rows];
                    rows[index] = { ...rows[index], selected: !selected };
                    setPreview({ ...preview, rows });
                  }}
                />
                <span>
                  <span className="between">
                    <b className={trade.type === "buy" ? "up" : "down"}>
                      {trade.type === "buy" ? "买入" : "卖出"} {trade.grams} 克
                    </b>
                    <strong>{trade.price} 元/克</strong>
                  </span>
                  <span className="between">
                    <small>{dateInput(trade.createdAt, true).replace("T", " ")}</small>
                    <small>手续费 ¥{trade.fee}</small>
                  </span>
                  {duplicate && <small className="accent">{duplicate}</small>}
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div className="scroll trade-import" key="input">
          <div className="between">
            <h3>交易记录 JSON</h3>
            <button className="outline" disabled={busy} onClick={() => file.current?.click()}>
              <IconFileUpload size={18} />
              选择文件
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => void readFile(e.target.files?.[0])}
            />
          </div>
          <textarea
            aria-label="粘贴交易记录 JSON"
            placeholder={example}
            spellCheck={false}
            disabled={busy}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
          />
          <div className="between">
            <small>可直接粘贴，每次导入一个平台。</small>
            <button
              className="accent"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(example);
                  model.setNotice("已复制 JSON 示例");
                } catch {
                  setError("无法写入剪贴板，请参照输入框示例填写");
                }
              }}
            >
              复制示例
            </button>
          </div>
          <p>买入填 buy，卖出填 sell。成交时间按北京时间填写，可精确到秒。手续费省略时按 0 元计算。</p>
        </div>
      )}
      <footer className="import-footer">
        {(error || problem) && (
          <p role="alert" className="danger">
            {error || problem}
          </p>
        )}
        {preview ? (
          <button
            className="primary"
            disabled={busy || !selected.length || !!problem}
            onClick={() => void save()}
          >
            {busy ? "正在导入…" : "确认导入 " + selected.length + " 笔"}
          </button>
        ) : (
          <button className="primary" disabled={busy || !text.trim()} onClick={() => review(text)}>
            预览交易
          </button>
        )}
      </footer>
    </>
  );
}
