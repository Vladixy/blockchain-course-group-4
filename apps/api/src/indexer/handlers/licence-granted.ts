import { LICENCE_KINDS } from "@group4/shared";
import type { EventHandler } from "../indexed-event.ts";
import { integer, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const licenceGranted: EventHandler = async (ctx, tx, event) => {
  const kind = LICENCE_KINDS[integer(event, "kind")];
  if (kind === undefined) throw new Error("LicenceGranted carries an unknown kind");
  await projections.insertLicence(tx, ctx.manifest.deploymentId, {
    kind,
    resourceKey: text(event, "resourceKey"),
    licensee: text(event, "licensee"),
    templateHash: text(event, "licenceTemplateHash"),
    txHash: event.txHash,
    grantedAt: integer(event, "grantedAt"),
  });
};
