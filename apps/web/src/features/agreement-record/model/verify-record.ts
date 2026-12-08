import {
  combinePartyDetailsHashes,
  hashCanonicalText,
  hashOrderTerms,
  recoverOrderTermsSigner,
  ZERO_HASH,
} from "@group4/shared";
import type { AgreementRecordDto, ConfigDto } from "@group4/shared";
import type { ChainRecordView } from "../chain/read-chain-record";

export type CheckStatus = "match" | "mismatch" | "absent";

export interface VerificationRow {
  label: string;
  printed: string;
  found: string;
  status: CheckStatus;
  source: "contract" | "browser";
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function row(
  label: string,
  printed: string | null,
  found: string,
  source: VerificationRow["source"],
): VerificationRow {
  if (printed === null) {
    const empty = found === "" || found === ZERO_HASH;
    return {
      label,
      printed: "-",
      found: empty ? "-" : found,
      status: empty ? "absent" : "mismatch",
      source,
    };
  }
  return { label, printed, found, status: same(printed, found) ? "match" : "mismatch", source };
}

function recovered(record: AgreementRecordDto, signature: string): string {
  try {
    return recoverOrderTermsSigner(
      record.typedData.domain,
      record.typedData.message,
      signature,
    ).toLowerCase();
  } catch {
    return "not recoverable";
  }
}

export function verifyRecord(
  record: AgreementRecordDto,
  chain: ChainRecordView,
  config: ConfigDto | null,
): VerificationRow[] {
  const terms = record.typedData.message;
  const order = chain.order;
  const funded = order.state !== "NONE";
  const templateOnChain =
    record.licence.mode === "EXCLUSIVE"
      ? chain.templateHashes.exclusive
      : chain.templateHashes.nonExclusive;

  const rows: VerificationRow[] = [
    row(
      "Contract address",
      record.deployment.contractAddress,
      config?.contractAddress ?? "",
      "browser",
    ),
    row("Deployment ID", record.deployment.deploymentId, chain.deploymentId, "contract"),
    row("Signed terms digest", record.typedData.digest, chain.digest, "contract"),
    row(
      "Terms digest recomputed",
      record.typedData.digest,
      hashOrderTerms(record.typedData.domain, terms),
      "browser",
    ),
    row(
      "Buyer signature signer",
      record.buyer.wallet,
      recovered(record, record.signatures.buyer),
      "browser",
    ),
    row(
      "Seller signature signer",
      record.seller.wallet,
      recovered(record, record.signatures.seller),
      "browser",
    ),
    row("Brief hash", record.brief.hash, hashCanonicalText(record.brief.canonical), "browser"),
    row("Brief hash in the signed terms", record.brief.hash, terms.briefHash, "browser"),
    row(
      "Party details hash",
      record.partyDetailsHash,
      combinePartyDetailsHashes(record.buyer.detailsHash, record.seller.detailsHash),
      "browser",
    ),
    row(
      "Party details hash in the signed terms",
      record.partyDetailsHash,
      terms.partyDetailsHash,
      "browser",
    ),
    row("Licence template hash", record.licence.templateHash, templateOnChain, "contract"),
  ];
  for (const [name, party] of [
    ["Buyer", record.buyer],
    ["Seller", record.seller],
  ] as const) {
    if (party.detailsCanonical !== null)
      rows.push(
        row(
          `${name} details hash`,
          party.detailsHash,
          hashCanonicalText(party.detailsCanonical),
          "browser",
        ),
      );
  }

  rows.push(row("Order state", record.chain.state, order.state, "contract"));
  if (funded) {
    rows.push(
      row("Buyer on-chain", record.buyer.wallet, order.buyer, "contract"),
      row("Seller on-chain", record.seller.wallet, order.seller, "contract"),
      row("Arbitrator on-chain", record.arbitrator.wallet, order.arbitrator, "contract"),
      row("Price on-chain (wei)", record.price.priceWei, order.priceWei, "contract"),
    );
  } else {
    rows.push(row("Offer cancelled on-chain", "no", chain.invalidated ? "yes" : "no", "contract"));
  }
  rows.push(
    row("Delivered content hash", record.chain.contentHash, order.contentHash, "contract"),
    row("Delivered manifest hash", record.chain.manifestHash, order.manifestHash, "contract"),
    row("Dispute reason hash", record.chain.reasonHash, order.reasonHash, "contract"),
    row("Resolution hash", record.chain.resolutionHash, order.resolutionHash, "contract"),
  );
  if (record.chain.outcome !== null) {
    rows.push(
      row("Settlement outcome", record.chain.outcome, order.outcome, "contract"),
      row("Buyer refund (wei)", record.chain.buyerRefundWei, order.buyerRefundWei, "contract"),
    );
  }
  rows.push(
    row(
      "Licence granted",
      record.chain.licenceGranted ? "yes" : "no",
      order.licenceGranted ? "yes" : "no",
      "contract",
    ),
  );

  for (const tx of record.transactions) {
    const receipt = chain.receipts[tx.txHash];
    const found =
      receipt === undefined || receipt === null
        ? "not found"
        : receipt.ok
          ? `succeeded in block ${receipt.blockNumber}`
          : "reverted";
    rows.push({
      label: `${tx.event} transaction`,
      printed: `${tx.txHash} · block ${tx.blockNumber}`,
      found,
      status: receipt?.ok === true && receipt.blockNumber === tx.blockNumber ? "match" : "mismatch",
      source: "contract",
    });
  }
  return rows;
}
