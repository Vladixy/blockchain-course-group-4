import type { AppContext } from "../context.ts";
import type { Db } from "../db/client.ts";

// ints as base-10 strings, hex lowercase
export interface IndexedEvent {
  name: string;
  args: Record<string, string | boolean>;
  txHash: string;
  logIndex: number;
  blockNumber: number;
  blockHash: string;
  blockTime: number;
}

export type EventHandler = (ctx: AppContext, tx: Db, event: IndexedEvent) => Promise<void>;

export function text(event: IndexedEvent, name: string): string {
  const value = event.args[name];
  if (typeof value !== "string")
    throw new Error(`Event ${event.name} has no text argument ${name}`);
  return value;
}

export function flag(event: IndexedEvent, name: string): boolean {
  const value = event.args[name];
  if (typeof value !== "boolean")
    throw new Error(`Event ${event.name} has no boolean argument ${name}`);
  return value;
}

export function integer(event: IndexedEvent, name: string): number {
  return Number(text(event, name));
}
