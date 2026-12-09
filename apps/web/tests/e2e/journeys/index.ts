import type { Journey } from "../fixtures/journey.ts";
import { agreement } from "./01-agreement.ts";
import { delivery } from "./02-delivery.ts";
import { resale } from "./03-resale.ts";
import { exclusive } from "./04-exclusive.ts";
import { disputes } from "./05-disputes.ts";
import { recovery } from "./06-recovery.ts";

/** In the order of the demonstration runbook; later journeys build on earlier ones. */
export const JOURNEYS: Journey[] = [agreement, delivery, resale, exclusive, disputes, recovery];
