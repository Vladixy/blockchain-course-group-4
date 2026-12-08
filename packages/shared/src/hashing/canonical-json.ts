export type CanonicalValue =
  | string
  | number
  | boolean
  | null
  | readonly CanonicalValue[]
  | { readonly [key: string]: CanonicalValue };

// RFC 8785 subset, amounts as decimal strings
export function canonicalize(value: CanonicalValue): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Canonical JSON accepts safe integers only");
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item: CanonicalValue) => canonicalize(item)).join(",")}]`;
  }
  const record = value as { readonly [key: string]: CanonicalValue };
  // UTF-16 code unit order, the default sort
  const keys = Object.keys(record).sort();
  const parts = keys.map((key) => {
    const item = record[key];
    if (item === undefined) throw new Error(`Canonical JSON has no undefined (key ${key})`);
    return `${JSON.stringify(key)}:${canonicalize(item)}`;
  });
  return `{${parts.join(",")}}`;
}
