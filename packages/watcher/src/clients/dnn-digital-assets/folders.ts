import {
  requireArrayOf,
  requireBoolean,
  requireNumber,
  requireString,
} from "@councilalerts/shared";
import { requireRecord } from "@councilalerts/shared";

export interface DnnItem {

  readonly id: number;

  readonly name: string;

  readonly isFolder: boolean;
}

export function decodeDnnFolderContent(raw: unknown, folderId: number): readonly DnnItem[] {
  const field = `folder ${String(folderId)}`;
  const record = requireRecord(raw, field);
  const items = requireArrayOf(record["Items"], `${field}.Items`, (item, itemField) => {
    const r = requireRecord(item, itemField);
    return {
      id: requireNumber(r["ItemID"], `${itemField}.ItemID`),
      name: requireString(r["ItemName"], `${itemField}.ItemName`),
      isFolder: requireBoolean(r["IsFolder"], `${itemField}.IsFolder`),
    };
  });
  const total = requireNumber(record["TotalCount"], `${field}.TotalCount`);
  if (items.length !== total) {
    throw new Error(`DNN_FOLDER_TRUNCATED: ${field} answered ${String(items.length)} of ${String(total)} items`);
  }
  return Object.freeze(items);
}

export function decodeDnnFileUrl(raw: unknown, fileId: number): string {
  const url = requireString(raw, `file ${String(fileId)} URL`);
  if (!url.startsWith("/")) {
    throw new Error(`DNN_FILE_URL_MALFORMED: file ${String(fileId)}'s URL ${JSON.stringify(url)} is not site-relative`);
  }
  return url;
}
