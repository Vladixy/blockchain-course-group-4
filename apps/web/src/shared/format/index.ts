const WEI_PER_ETH = 10n ** 18n;
const ETH_DECIMALS = 18;
const SHOWN_DECIMALS = 6;

export function toWei(value: bigint | string | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  return typeof value === "bigint" ? value : BigInt(value);
}

// six decimals, tinier amounts as "< 0.000001"
export function formatEth(value: bigint | string | null | undefined, unit = true): string {
  const wei = toWei(value);
  const negative = wei < 0n;
  const absolute = negative ? -wei : wei;
  const whole = absolute / WEI_PER_ETH;
  const fraction = (absolute % WEI_PER_ETH)
    .toString()
    .padStart(ETH_DECIMALS, "0")
    .slice(0, SHOWN_DECIMALS);
  const trimmed = fraction.replace(/0+$/, "");
  let text = trimmed === "" ? whole.toString() : `${whole}.${trimmed}`;
  if (absolute > 0n && whole === 0n && trimmed === "")
    text = `< 0.${"0".repeat(SHOWN_DECIMALS - 1)}1`;
  return `${negative ? "-" : ""}${text}${unit ? " ETH" : ""}`;
}

// null when invalid
export function parseEth(text: string): bigint | null {
  const match = /^(\d{1,12})(?:[.,](\d{1,18}))?$/.exec(text.trim());
  if (match === null) return null;
  const whole = BigInt(match[1] ?? "0");
  const fraction = BigInt((match[2] ?? "").padEnd(ETH_DECIMALS, "0"));
  return whole * WEI_PER_ETH + fraction;
}

export function formatPercentBps(bps: number): string {
  return `${bps / 100}%`;
}

export function shortHash(value: string): string {
  return value.length <= 12 ? value : `${value.slice(0, 6)}…${value.slice(-4)}`;
}

const DATE_TIME = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

// unix seconds or ISO string
export function formatTime(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return "-";
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : DATE_TIME.format(date);
}

const UNITS: readonly [string, number][] = [
  ["d", 86_400],
  ["h", 3600],
  ["min", 60],
  ["s", 1],
];

// two largest non-zero units
export function formatDuration(seconds: number): string {
  let rest = Math.max(Math.floor(seconds), 0);
  const parts: string[] = [];
  for (const [label, size] of UNITS) {
    const count = Math.floor(rest / size);
    rest -= count * size;
    if (count > 0) parts.push(`${count} ${label}`);
    if (parts.length === 2) break;
  }
  return parts.length === 0 ? "0 s" : parts.join(" ");
}

const BYTE_UNITS = ["B", "KiB", "MiB", "GiB"];

export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${BYTE_UNITS[unit] ?? "B"}`;
}

// 0x hex, the on-chain content hash
export async function sha256OfFile(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return `0x${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
