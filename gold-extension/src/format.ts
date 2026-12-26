const moneyFormatter = new Intl.NumberFormat("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function amount(value?: number) {
  return value == null || !Number.isFinite(value) ? "—" : moneyFormatter.format(value);
}
export function signed(value?: number, prefix = "") {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = Math.abs(value) < 0.005 ? "" : value > 0 ? "+" : "−";
  return sign + prefix + amount(Math.abs(value));
}
export function color(value?: number) {
  return value == null || Math.abs(value) < 0.005 ? "" : value > 0 ? "up" : "down";
}
export function grams(value: number) {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 6,
    minimumFractionDigits: 2,
    useGrouping: false,
  });
}
export function dateInput(timestamp: number, seconds = false) {
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, seconds ? 19 : 16);
}
export function shortDate(timestamp: number) {
  return dateInput(timestamp).slice(5, 10).replace("-", "/");
}
export function shortTime(timestamp: number) {
  return dateInput(timestamp).slice(11);
}
export function formatTime(timestamp?: number) {
  return timestamp ? new Date(timestamp + 8 * 3600000).toISOString().slice(11, 19) : "—";
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : "操作未完成，请重试";
}
