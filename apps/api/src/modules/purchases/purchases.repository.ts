import type { LicenceKind } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";

export interface LicenceRow {
  kind: LicenceKind;
  resource_key: string;
  tx_hash: string;
  granted_at: number;
}

export function licencesOf(db: Db, deploymentId: string, wallet: string): Promise<LicenceRow[]> {
  return many<LicenceRow>(
    db,
    `SELECT kind, resource_key, tx_hash, granted_at FROM licences
     WHERE deployment_id = $1 AND licensee_wallet = $2 ORDER BY granted_at DESC, resource_key`,
    [deploymentId, wallet],
  );
}

export async function purchasePrice(
  db: Db,
  deploymentId: string,
  productKey: string,
  wallet: string,
): Promise<string | null> {
  const row = await one<{ price_wei: string }>(
    db,
    "SELECT price_wei FROM purchases WHERE deployment_id = $1 AND product_key = $2 AND purchaser_wallet = $3",
    [deploymentId, productKey, wallet],
  );
  return row?.price_wei ?? null;
}

export async function creditTotals(
  db: Db,
  deploymentId: string,
  wallet: string,
): Promise<{ credited: string; withdrawn: string }> {
  const row = await one<{ credited_wei: string; withdrawn_wei: string }>(
    db,
    "SELECT credited_wei, withdrawn_wei FROM credits WHERE deployment_id = $1 AND wallet = $2",
    [deploymentId, wallet],
  );
  return { credited: row?.credited_wei ?? "0", withdrawn: row?.withdrawn_wei ?? "0" };
}
