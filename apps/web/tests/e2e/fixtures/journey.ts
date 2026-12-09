import type { Actor, DemoKey } from "./actor.ts";
import type { Stack } from "./stack.ts";

/** What one journey leaves for the next: ids and hashes of what it created. */
export type Notes = Map<string, string>;

export interface JourneyContext {
  stack: Stack;
  /** The actor for a demo account, opened on first use and kept for the journey. */
  as: (key: DemoKey) => Promise<Actor>;
  /** Close every actor: the next `as` opens fresh browser profiles (used around a reset). */
  closeActors: () => Promise<void>;
  notes: Notes;
  log: (message: string) => void;
}

export interface Journey {
  /** The demonstration step of the runbook this journey covers. */
  name: string;
  run: (context: JourneyContext) => Promise<void>;
}

export function note(notes: Notes, key: string): string {
  const value = notes.get(key);
  if (value === undefined) throw new Error(`An earlier journey did not record "${key}"`);
  return value;
}
