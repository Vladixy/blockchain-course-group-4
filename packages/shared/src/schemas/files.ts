import type { CheckCode, FilePurpose } from "../enums/index.ts";

export interface CheckResultDto {
  code: CheckCode;
  message: string;
}

export interface FileRefDto {
  id: string;
  purpose: FilePurpose;
  name: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
}
