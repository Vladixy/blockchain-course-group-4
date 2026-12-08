import { APP_NAME, LICENCE_MODE_LABELS, OUTCOME_LABELS } from "@group4/shared";
import type { AgreementRecordDto, PartyRecordDto } from "@group4/shared";
import { formatEther } from "ethers";

// escape every value, no script
function esc(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const eth = (wei: string) => `${formatEther(wei)} ETH (${wei} wei)`;
const time = (seconds: number | null) =>
  seconds === null
    ? "-"
    : `${new Date(seconds * 1000).toISOString().replace(".000Z", "Z")} (${seconds})`;
const duration = (seconds: number) => {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts = [
    days > 0 ? `${days} d` : "",
    hours > 0 ? `${hours} h` : "",
    minutes > 0 ? `${minutes} min` : "",
  ].filter(Boolean);
  return `${parts.join(" ") || "0 min"} (${seconds} s)`;
};

function rows(pairs: [string, string][]): string {
  return `<table>${pairs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join("")}</table>`;
}

const code = (value: unknown) => `<code>${esc(value ?? "-")}</code>`;

function partySection(title: string, p: PartyRecordDto): string {
  const details =
    p.details === null
      ? [
          [
            "Legal details",
            "Sealed. Released to the other party only if a dispute is opened on this order.",
          ] as [string, string],
        ]
      : ([
          ["Legal name", esc(p.details.legalName)],
          ["Country", esc(p.details.country)],
          ["Contact email", esc(p.details.contactEmail)],
          ["Details document", `<pre>${esc(p.detailsCanonical)}</pre>`],
        ] as [string, string][]);
  return `<h2>${esc(title)}</h2>${rows([["Wallet", code(p.wallet)], ["Details hash", code(p.detailsHash)], ...details])}`;
}

const STYLE = `
  body { font-family: Montserrat, sans-serif; color: #000; background: #fff; margin: 2rem auto; max-width: 52rem; padding: 0 1rem; line-height: 1.45; font-size: 14px; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 28px 0 8px; border-bottom: 1px solid #000; padding-bottom: 2px; }
  table { border-collapse: collapse; width: 100%; } th, td { text-align: left; vertical-align: top; padding: 4px 8px 4px 0; border-bottom: 1px solid #ccc; }
  th { width: 13rem; font-weight: 500; } code, pre { font-family: inherit; font-size: 12px; word-break: break-all; white-space: pre-wrap; margin: 0; }
  .note { color: #333; font-size: 12px; } ol { padding-left: 1.2rem; } li { margin-bottom: 6px; }
  .print { margin: 12px 0; } @media print { .print { display: none; } body { margin: 0; max-width: none; } h2 { break-after: avoid; } tr { break-inside: avoid; } }
`;

export function renderRecord(r: AgreementRecordDto): string {
  const c = r.chain;
  const body = [
    `<h1>Agreement record</h1>`,
    `<p class="note">${esc(APP_NAME)} · generated ${esc(r.generatedAt)} for the ${r.reader === "BUYER" ? "buyer" : "seller"} · reflects block ${r.reflectsBlock.number} (${esc(r.reflectsBlock.hash)}), block time ${esc(time(r.reflectsBlock.timestamp))}</p>`,
    `<p class="print note">Use your browser's print function to print this record or save it as PDF.</p>`,
    `<h2>Deployment and order</h2>`,
    rows([
      ["Deployment ID", code(r.deployment.deploymentId)],
      ["Chain ID", esc(r.deployment.chainId)],
      ["Contract address", code(r.deployment.contractAddress)],
      ["Order key", code(r.orderKey)],
      ["Request ID", code(r.requestId)],
    ]),
    partySection("Buyer", r.buyer),
    partySection("Seller", r.seller),
    `<p class="note">Combined party details hash in the signed terms: ${code(r.partyDetailsHash)}. ${
      r.detailsReleased
        ? "A dispute was opened on this order, so both parties' details are released to each other."
        : `No dispute was opened on this order, so each party sees only their own details. A party to a settled order who needs the other party's details for a claim writes to ${esc(r.contactEmail)} with the order key and the reason.`
    }</p>`,
    `<h2>Brief</h2>`,
    `<pre>${esc(r.brief.text)}</pre>`,
    rows([
      ["Brief hash", code(r.brief.hash)],
      ["Brief document", `<pre>${esc(r.brief.canonical)}</pre>`],
    ]),
    `<h2>Price and terms</h2>`,
    rows([
      ["Price", esc(eth(r.price.priceWei))],
      [
        "Platform fee",
        `${esc(eth(r.price.feeWei))} (${r.price.feeBps / 100}% of the price, taken from the seller's share)`,
      ],
      [
        "Dispute deposit",
        `${esc(eth(r.price.disputeDepositWei))} (${r.price.disputeDepositBps / 100}% of the price, paid by the buyer when opening a dispute)`,
      ],
      ["Delivery time", esc(duration(r.durations.deliverySeconds))],
      ["Review time", esc(duration(r.durations.reviewSeconds))],
      ["Arbitration time", esc(duration(r.durations.arbitrationSeconds))],
      ["Offer created", esc(time(r.offer.createdAt))],
      ["Funding expiry", esc(time(r.offer.fundingExpiry))],
      ["Arbitrator", `${esc(r.arbitrator.displayName)} ${code(r.arbitrator.wallet)}`],
      ["Timeout fallback", esc(r.timeoutFallback)],
    ]),
    `<h2>Licence</h2>`,
    rows([
      ["Mode", esc(LICENCE_MODE_LABELS[r.licence.mode])],
      [
        "Template",
        `version ${esc(r.licence.templateVersion)}, hash ${code(r.licence.templateHash)}`,
      ],
    ]),
    `<pre>${esc(r.licence.templateText)}</pre>`,
    `<h2>Signed typed data (EIP-712)</h2>`,
    rows([
      ["Digest", code(r.typedData.digest)],
      ["Buyer signature", code(r.signatures.buyer)],
      ["Seller signature", code(r.signatures.seller)],
      ["Domain", `<pre>${esc(JSON.stringify(r.typedData.domain, null, 2))}</pre>`],
      [
        "Types",
        `<pre>${esc(r.typedData.types["OrderTerms"]?.map((f) => `${f.type} ${f.name}`).join("\n") ?? "")}</pre>`,
      ],
      ["Message", `<pre>${esc(JSON.stringify(r.typedData.message, null, 2))}</pre>`],
    ]),
    `<h2>Chain state at block ${r.reflectsBlock.number}</h2>`,
    rows([
      ["State", esc(c.state === "NONE" ? "Not funded" : c.state)],
      ["Funded at", esc(time(c.fundedAt))],
      ["Delivery deadline", esc(time(c.deliveryDeadline))],
      ["Review deadline", esc(time(c.reviewDeadline))],
      ["Arbitration deadline", esc(time(c.arbitrationDeadline))],
      ["Delivered content hash", code(c.contentHash)],
      ["Delivery manifest hash", code(c.manifestHash)],
      ["Dispute reason hash", code(c.reasonHash)],
      ["Resolution hash", code(c.resolutionHash)],
      ["Settlement outcome", esc(c.outcome === null ? "-" : OUTCOME_LABELS[c.outcome])],
      ["Buyer refund", esc(c.buyerRefundWei === null ? "-" : eth(c.buyerRefundWei))],
      ["Licence granted to buyer", c.licenceGranted ? "Yes" : "No"],
    ]),
    `<h2>Transactions</h2>`,
    r.transactions.length === 0
      ? `<p>No transaction has been recorded for this order yet.</p>`
      : `<table><tr><th>Event</th><td><b>Transaction hash · block · block time</b></td></tr>${r.transactions
          .map(
            (t) =>
              `<tr><th>${esc(t.event)}</th><td>${code(t.txHash)} · block ${t.blockNumber} · ${esc(time(t.blockTime))}</td></tr>`,
          )
          .join("")}</table>`,
    `<h2>How to check this record</h2>`,
    `<ol>${r.verification.map((line) => `<li>${esc(line)}</li>`).join("")}</ol>`,
    `<p class="note">This record contains no file content and no key. Platform contact: ${esc(r.contactEmail)}.</p>`,
  ].join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Agreement record ${esc(r.orderKey.slice(0, 10))}</title><style>${STYLE}</style></head><body>${body}</body></html>`;
}
