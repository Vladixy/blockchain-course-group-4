import { hashCanonicalText } from "../hashing/hashes.ts";
import type { LicenceMode } from "../enums/index.ts";
import { PLATFORM_CONTACT_EMAIL } from "../constants/index.ts";

// any edit changes the hash, needs redeploy
const COMMON_CLAUSES = `
4. Copyright. Copyright in the work stays with the creator. This licence grants permission to use the work; it does not transfer copyright.

5. Electronic signatures. The parties sign the order terms with their wallets (EIP-712 typed data). Each party agrees that this wallet signature is their electronic signature and that it expresses their consent to these terms. It is a simple electronic signature, not a qualified one.

6. Platform arbitration. If the buyer opens a dispute, the arbitrator named in the signed terms decides only two things: how the escrowed price is divided between buyer and seller, and whether the platform records a licence for the buyer. If the arbitrator does not decide before the arbitration deadline, the buyer is refunded in full and no licence is recorded. The dispute deposit paid by the buyer goes to the arbitrator for any timely decision and back to the buyer on timeout. Platform arbitration does not limit either party's right to go to court.

7. Governing law and courts. This agreement is governed by the law of the Republic of Latvia. The courts of the Republic of Latvia have jurisdiction over disputes arising from it. Where the buyer is a consumer, this choice does not remove the protection given by mandatory consumer law of the buyer's own country of residence.

8. Identity. Each party has declared a legal name, country, and contact email to the platform. These are self-declared and not verified. They are sealed and are released to the other party only if a dispute is opened on this order, or by the platform on a reasoned request sent to ${PLATFORM_CONTACT_EMAIL}.

9. Records. The platform keeps the signed terms, the brief, and the hashes of delivered files, and anchors payments and decisions on its blockchain. A hash proves that particular bytes existed; it does not prove authorship or quality. Code does not prevent copying: this licence states what is permitted.

10. Prototype notice. This is a university course prototype. Payments use test ETH with no monetary value, and this wording is a course draft.
`.trim();

const EXCLUSIVE_TEXT = `
EXCLUSIVE COMMISSION LICENCE - version 1

1. Grant. When this order settles with a licence granted, the creator grants the buyer an exclusive licence to use the delivered work for personal and commercial purposes, including display and modification, worldwide and without time limit.

2. Exclusivity. The creator will not license the delivered work to anyone else and will not offer it for sale on this platform or elsewhere. The creator may show the work in a portfolio unless the brief says otherwise.

3. Buyer limits. The licence is personal to the buyer and is not transferable. The buyer may not resell or redistribute the source file as a stock asset.

${COMMON_CLAUSES}
`.trim();

const NON_EXCLUSIVE_TEXT = `
NON-EXCLUSIVE LICENCE - version 1

1. Grant. When this order settles with a licence granted, or when a product purchase is confirmed, the creator grants the licensee a non-exclusive licence to use the work for personal and commercial purposes, including display and modification, worldwide and without time limit.

2. Resale by the creator. The creator keeps the right to license and sell the same work to other people, including through this platform's marketplace. For a commission, this is the "resale permitted" mode the parties chose.

3. Licensee limits. The licence is personal to the licensee and is not transferable. The licensee may not redistribute or resell the source file. Product purchases settle at once and have no refund or dispute workflow on this platform.

${COMMON_CLAUSES}
`.trim();

export interface LicenceTemplate {
  key: "EXCLUSIVE" | "NON_EXCLUSIVE";
  version: number;
  text: string;
  hash: string;
}

export const EXCLUSIVE_TEMPLATE: LicenceTemplate = {
  key: "EXCLUSIVE",
  version: 1,
  text: EXCLUSIVE_TEXT,
  hash: hashCanonicalText(EXCLUSIVE_TEXT),
};

export const NON_EXCLUSIVE_TEMPLATE: LicenceTemplate = {
  key: "NON_EXCLUSIVE",
  version: 1,
  text: NON_EXCLUSIVE_TEXT,
  hash: hashCanonicalText(NON_EXCLUSIVE_TEXT),
};

export function templateForMode(mode: LicenceMode): LicenceTemplate {
  return mode === "EXCLUSIVE" ? EXCLUSIVE_TEMPLATE : NON_EXCLUSIVE_TEMPLATE;
}
