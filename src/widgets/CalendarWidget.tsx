import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { WidgetInstance } from "../types";
import { cn } from "../lib/utils";

const WEEKS_SUN = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKS_MON = ["M", "T", "W", "T", "F", "S", "S"];

export function CalendarWidget({ instance, compact }: { instance: WidgetInstance; compact?: boolean }) {
  const s = instance.settings;
  const monday = s.weekStartsMonday !== false;
  const today = new Date();
  const [offset, setOffset] = useState(0);

  const view = useMemo(() => {
    const anchor = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstDay = anchor.getDay();
    const startOffset = monday ? (firstDay + 6) % 7 : firstDay;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevDays = new Date(year, month, 0).getDate();
    const cells: { day: number; inMonth: boolean; date: Date }[] = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      const day = prevDays - i;
      cells.push({ day, inMonth: false, date: new Date(year, month - 1, day) });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, inMonth: true, date: new Date(year, month, day) });
    }
    let next = 1;
    while (cells.length < 42) {
      cells.push({ day: next, inMonth: false, date: new Date(year, month + 1, next) });
      next++;
    }
    return { year, month, cells };
  }, [offset, monday, today]);

  const isToday = (date: Date) =>
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear();

  const isCurrentMonth = offset === 0;

  return (
    <div className={cn("flex h-full w-full flex-col", compact ? "p-4" : "p-[4.4cqw]")}>
      <div className="mb-[2.6cqw] flex items-center justify-between">
        <div>
          <p className="font-medium tracking-[-0.02em] text-white/85" style={{ fontSize: "4.8cqw" }}>
            {view.year}
          </p>
          <p className="uppercase tracking-[0.18em] text-accent/80" style={{ fontSize: "2.7cqw" }}>
            {new Date(view.year, view.month).toLocaleDateString(undefined, { month: "long" })}
          </p>
        </div>
        <div className="flex items-center gap-1" data-no-drag>
          <button
            onClick={() => setOffset((o) => o - 1)}
            aria-label="Previous month"
            className="flex h-6 w-6 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-white/[0.07] hover:text-white/80"
          >
            <ChevronLeft size={13} />
          </button>
          <button
            onClick={() => setOffset(0)}
            className={cn(
              "rounded-md px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] transition-colors",
              isCurrentMonth ? "text-white/25" : "text-accent/80 hover:bg-white/[0.06]",
            )}
          >
            today
          </button>
          <button
            onClick={() => setOffset((o) => o + 1)}
            aria-label="Next month"
            className="flex h-6 w-6 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-white/[0.07] hover:text-white/80"
          >
            <ChevronRight size={13} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-[0.8cqw]">
        {(monday ? WEEKS_MON : WEEKS_SUN).map((label, i) => (
          <span
            key={`${label}-${i}`}
            className="text-center font-medium uppercase text-white/25"
            style={{ fontSize: "2.4cqw" }}
          >
            {label}
          </span>
        ))}
      </div>

      <div className="mt-[1.4cqw] grid flex-1 grid-cols-7 content-between gap-y-[0.4cqw]" data-no-drag>
        {view.cells.map((cell, index) => {
          const active = isToday(cell.date);
          return (
            <div key={index} className="flex items-center justify-center">
              <span
                className={cn(
                  "flex items-center justify-center rounded-full tabular transition-colors",
                  active
                    ? "bg-accent font-semibold text-[#0b0e08]"
                    : cell.inMonth
                      ? "text-white/70"
                      : "text-white/15",
                )}
                style={{
                  width: "max(1.8em, 5.4cqw)",
                  height: "max(1.8em, 5.4cqw)",
                  fontSize: "3.1cqw",
                }}
              >
                {cell.day}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-[1.8cqw] flex items-center justify-between border-t border-white/[0.07] pt-[1.8cqw] text-white/25" style={{ fontSize: "2.5cqw" }}>
        <span>Week {getWeekNumber(today)}</span>
        <span className="text-white/20">No events connected</span>
      </div>
    </div>
  );
}

function getWeekNumber(date: Date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}
