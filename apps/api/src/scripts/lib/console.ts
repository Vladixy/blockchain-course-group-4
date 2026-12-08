import { createInterface } from "node:readline/promises";

export function step(message: string): void {
  console.log(`  - ${message}`);
}

export function heading(message: string): void {
  console.log(`\n/// ${message}`);
}

export async function confirmExact(question: string, expected: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`${question}\nType ${expected} to continue: `);
    return answer.trim() === expected;
  } catch {
    return false;
  } finally {
    rl.close();
  }
}

export function runScript(main: () => Promise<void>): void {
  main().then(
    () => {
      // let child exit hooks finish first
      process.exitCode = 0;
      setTimeout(() => process.exit(0), 3000).unref();
    },
    (error: unknown) => {
      console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    },
  );
}
