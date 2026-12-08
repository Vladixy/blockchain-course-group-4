import { access, constants } from "node:fs/promises";
import { CHECK_MESSAGES } from "@group4/shared";
import type { CheckCode, CheckResultDto } from "@group4/shared";
import { errors } from "../../http/errors.ts";
import { looksLikeArchiveBomb } from "./archive-bomb.ts";
import type { FileScanner } from "./malware-scan.ts";
import { detectType, isUnexpectedType } from "./unexpected-type.ts";
import type { DetectedType } from "./unexpected-type.ts";

export function check(code: CheckCode): CheckResultDto {
  return { code, message: CHECK_MESSAGES[code] };
}

export interface UploadCheckOutcome {
  detected: DetectedType | null;
  checks: CheckResultDto[];
}

async function stillReadable(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

// warnings never block; only a vanished file fails
export async function runUploadChecks(
  scanner: FileScanner,
  tempPath: string,
  originalName: string,
  sizeBytes: number,
): Promise<UploadCheckOutcome> {
  const checks: CheckResultDto[] = [];
  const detected = await detectType(tempPath);
  if (isUnexpectedType(detected, originalName)) checks.push(check("UNEXPECTED_TYPE"));
  if (detected?.kind === "zip" && (await looksLikeArchiveBomb(tempPath, sizeBytes))) {
    checks.push(check("ARCHIVE_BOMB"));
  }

  const verdict = await scanner.scan(tempPath);
  if (!(await stillReadable(tempPath))) {
    // real-time protection removed it
    throw errors.unprocessable(
      "The file was removed by this computer's malware protection during the check, so it could not be stored. " +
        "If you believe this is a mistake, try again with a different export of the file.",
      "UPLOAD_REJECTED",
    );
  }
  if (verdict === "infected") checks.push(check("MALWARE"));
  if (verdict === "not-scanned") checks.push(check("NOT_SCANNED"));
  return { detected, checks };
}
