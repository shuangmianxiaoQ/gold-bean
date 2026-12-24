import { QUOTE_ORDER, type ExtensionSettings, type Quote } from "./types.ts";

export const ZS = "jd_zs_accumulation";
export const MS = "jd_ms_accumulation";
export const AU = "au9999";
export const LONDON = "london_gold";
export const ALIPAY = "alipay_accumulation";
export const PRODUCTS = [ZS, MS, ALIPAY];
export const DOMESTIC = [AU, ZS, MS];
export const MARKETS = QUOTE_ORDER.slice(0, 5);
export const PHYSICAL = QUOTE_ORDER.slice(5);
export const OUNCE = 31.1034768;
export const labels: Record<string, string> = {
  [ZS]: "浙商积存金",
  [MS]: "民生积存金",
  [AU]: "Au99.99",
  [LONDON]: "伦敦现货",
  [ALIPAY]: "支付宝积存金",
  new_york_gold: "纽约黄金",
  shuibei_gold: "水贝黄金",
  retail_store_gold: "门店黄金",
  bank_investment_bar: "银行投资金条",
  gold_recycle: "黄金回收",
};
export function valuationId(id: string) {
  return id === ALIPAY ? AU : id;
}
export function visibleIds(settings: ExtensionSettings) {
  const order = new Set([...(settings.watchOrder ?? []), ...QUOTE_ORDER]);
  return [...order].filter((id) => QUOTE_ORDER.includes(id) && !settings.hiddenQuoteIds.includes(id));
}
export function currency(quote: Quote) {
  return quote.unit.startsWith("美元") ? "$" : "¥";
}
