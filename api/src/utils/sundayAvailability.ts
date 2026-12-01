import { prisma } from "../lib/prisma.js";
import type { BusinessRule } from "../prisma/index.js";
import { formatTime } from "./formatTime.js";
import { holidayName } from "./holidays.js";

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
function parts(value: Date) {
  const p = Object.fromEntries(
    formatter.formatToParts(value).map((x) => [x.type, x.value]),
  );
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}:${p.second}.${String(value.getUTCMilliseconds()).padStart(3, "0")}`,
  };
}
export async function sundayAvailable(
  start: Date,
  end: Date,
  db: Pick<typeof prisma, "businessRule"> = prisma,
): Promise<boolean> {
  const s = parts(start),
    e = parts(end);
  if (holidayName(s.date) || holidayName(e.date) || s.date !== e.date)
    return false;
  if (new Date(`${s.date}T12:00:00Z`).getUTCDay() !== 0) return true;
  if (s.date !== e.date) return false;
  const rules = await db.businessRule.findMany({
    where: { dayOfWeek: 0, exceptionDate: s.date },
  });
  return rules.some((r: BusinessRule) => {
    const open = formatTime(r.openTime),
      close = formatTime(r.closeTime),
      bs = formatTime(r.breakStart),
      be = formatTime(r.breakEnd);
    if (!open || !close) return false;
    return (
      s.time >= `${open}:00.000` &&
      e.time <= `${close}:00.000` &&
      (!bs || !be || e.time <= `${bs}:00.000` || s.time >= `${be}:00.000`)
    );
  });
}
