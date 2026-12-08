import type { AppContext } from "../context.ts";
import type { ChainHead } from "../chain/reader.ts";
import type { Cursor } from "./cursor.ts";

// reason, or null when the chain is ours
export async function detectReset(
  ctx: AppContext,
  cursor: Cursor,
  head: ChainHead,
  fullCheck: boolean,
): Promise<string | null> {
  if (head.number < cursor.number) {
    return `The chain height (${head.number}) is below the indexed block (${cursor.number}): the node was restarted`;
  }
  const indexed = await ctx.chain.blockAt(cursor.number);
  if (indexed === null || indexed.hash !== cursor.hash) {
    return `Block ${cursor.number} on the node differs from the indexed block: the node was restarted`;
  }
  return fullCheck ? ctx.chain.identityProblem() : null;
}
