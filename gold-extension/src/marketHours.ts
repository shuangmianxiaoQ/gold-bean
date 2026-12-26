const newYork = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

function newYorkClock(time: number) {
  const parts = newYork.formatToParts(time);
  return {
    day: parts.find((part) => part.type === "weekday")!.value,
    hour: Number(parts.find((part) => part.type === "hour")!.value),
  };
}

// Spot gold: Friday 17:00 inclusive through Sunday 18:00 exclusive, New York time.
export function weekendClosed(time = Date.now()) {
  const { day, hour } = newYorkClock(time);
  return (day === "Fri" && hour >= 17) || day === "Sat" || (day === "Sun" && hour < 18);
}

export function weekendReopenAt(time = Date.now()) {
  if (!weekendClosed(time)) return null;
  const sunday = new Date(time);
  sunday.setUTCDate(sunday.getUTCDate() + ((7 - sunday.getUTCDay()) % 7));
  // Use Sunday's offset: DST can change between the Friday close and Sunday open.
  const candidate = sunday.setUTCHours(22, 0, 0, 0);
  return candidate + (18 - newYorkClock(candidate).hour) * 3_600_000;
}
