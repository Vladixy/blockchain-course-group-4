import type { OrderDto } from "@group4/shared";
import {
  effectiveTime,
  isTerminal,
  liveActionStates,
  liveDisplayState,
  nextDeadline,
  nextStep,
  turnOf,
} from "./order-actions";
import type { NextDeadline } from "./order-actions";

export interface OrderRow {
  order: OrderDto;
  displayState: string;
  // null when waiting on someone else
  step: string | null;
  // who it waits on instead, null if nobody
  waiting: string | null;
  deadline: NextDeadline | null;
  terminal: boolean;
}

function stepOf(order: OrderDto, time: number): string | null {
  return nextStep(order, liveActionStates(order, time))?.label ?? null;
}

export function needsAction(order: OrderDto, clockTime: number): boolean {
  return stepOf(order, effectiveTime(order, clockTime)) !== null;
}

export function toRow(order: OrderDto, clockTime: number): OrderRow {
  const time = effectiveTime(order, clockTime);
  const turn = turnOf(order, time);
  return {
    order,
    displayState: liveDisplayState(order, time),
    step: turn?.mine === true ? turn.text : null,
    waiting: turn?.mine === false ? turn.text : null,
    deadline: nextDeadline(order, time),
    terminal: isTerminal(order, time),
  };
}

const rank = (row: OrderRow) => (row.step !== null ? 0 : row.terminal ? 2 : 1);

// actionable, then by deadline, then finished
export function sortRows(rows: OrderRow[]): OrderRow[] {
  return [...rows].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    if (rank(a) < 2) {
      const da = a.deadline?.at ?? Number.MAX_SAFE_INTEGER;
      const db = b.deadline?.at ?? Number.MAX_SAFE_INTEGER;
      if (da !== db) return da - db;
    }
    return b.order.createdAt.localeCompare(a.order.createdAt);
  });
}
