import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek, subMonths } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { taskTypeColor } from "@/components/tasks/TaskTypeIcon";
import { dateLocale, getLocale, useT } from "@/i18n";
import { capitalize, todayISO } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { Task } from "@/types";

// Monday first, as getDay() numbers. Names come from the date locale ("Mo" / "Po") at render time.
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

const LEGEND = [
  { key: "homework", task: { type: "homework", examKind: null } },
  { key: "quiz", task: { type: "exam", examKind: "quiz" } },
  { key: "major", task: { type: "exam", examKind: "major" } },
  { key: "oral", task: { type: "exam", examKind: "oral" } },
] as const;

interface TaskCalendarProps {
  tasks: Task[];
}

// A compact month overview - not interactive beyond paging months.
// Each day shows up to three small dots colored by task/exam type, so density of
// upcoming work is visible at a glance without opening the list.
export function TaskCalendar({ tasks }: TaskCalendarProps) {
  const t = useT().planner.calendar;
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const today = todayISO();

  const gridStart = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const gridEnd = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const byDate = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.dueDate || task.completed) continue;
    const list = byDate.get(task.dueDate) || [];
    list.push(task);
    byDate.set(task.dueDate, list);
  }

  return (
    <div>
      <div className="flex min-h-9 items-end justify-between border-b border-rule pb-2">
        <p className="section-title">{getLocale() === "sk" ? capitalize(format(month, "LLLL yyyy", { locale: dateLocale() })) : format(month, "MMMM yyyy", { locale: dateLocale() })}</p>
        <div className="-mr-1.5 flex">
          <button
            type="button"
            onClick={() => setMonth((m) => subMonths(m, 1))}
            className="flex size-7 items-center justify-center rounded-sm text-fg-faint transition-colors hover:bg-tint hover:text-fg"
            aria-label={t.previousMonth}
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="flex size-7 items-center justify-center rounded-sm text-fg-faint transition-colors hover:bg-tint hover:text-fg"
            aria-label={t.nextMonth}
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-y-1 text-center">
        {WEEKDAYS.map((d) => (
          <span key={d} className="pb-1 text-meta text-fg-faint">
            {capitalize(dateLocale().localize.day(d, { width: "short" }))}
          </span>
        ))}
        {days.map((day) => {
          const iso = format(day, "yyyy-MM-dd");
          const inMonth = isSameMonth(day, month);
          const items = byDate.get(iso) || [];
          const isToday = iso === today;
          return (
            <div
              key={iso}
              className="flex flex-col items-center gap-0.5 py-0.5"
              title={items.length > 0 ? items.map((t) => t.title).join(", ") : undefined}
            >
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-sm text-[0.8125rem] tabular",
                  isToday ? "bg-accent/15 font-semibold text-accent" : inMonth ? "text-fg" : "text-fg-faint/50"
                )}
              >
                {format(day, "d")}
              </span>
              <div className="flex h-1.5 gap-[3px]">
                {items.slice(0, 3).map((task) => (
                  <span key={task.id} className="size-1.5 rounded-xs" style={{ backgroundColor: taskTypeColor(task) }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-rule pt-3 text-meta text-fg-muted">
        {LEGEND.map((item) => (
          <span key={item.key} className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-xs" style={{ backgroundColor: taskTypeColor(item.task) }} />
            {t.legend[item.key]}
          </span>
        ))}
      </div>
    </div>
  );
}
