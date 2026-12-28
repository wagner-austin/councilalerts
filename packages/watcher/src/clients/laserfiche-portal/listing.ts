import { requireRecord } from "@councilalerts/shared";
import {
  requireArrayOf,
  requireBoolean,
  requireIndex,
  requireNumber,
  requireString,
} from "@councilalerts/shared";

const FOLDER_TYPE = 0;

const DOCUMENT_TYPE = -2;

const FIELD_COLUMN_PREFIX = "f_";

interface NamedEntry {

  readonly id: number;

  readonly name: string;

  readonly fields: Readonly<Record<string, string>>;
}

interface FolderEntry extends NamedEntry {
  readonly isFolder: true;
  readonly isElectronic: false;
}

interface ScanEntry extends NamedEntry {
  readonly isFolder: false;
  readonly isElectronic: false;
}

interface FileEntry extends NamedEntry {
  readonly isFolder: false;
  readonly isElectronic: true;

  readonly extension: string;
}

export type LaserficheEntry = FolderEntry | ScanEntry | FileEntry;

export interface LaserficheListingPage {

  readonly entries: readonly LaserficheEntry[];

  readonly total: number;
}

function fieldText(value: unknown, field: string): string {
  if (value === null) {
    return "";
  }
  return typeof value === "number" ? String(value) : requireString(value, field);
}

function fileExtension(value: unknown, field: string, named: NamedEntry): string {
  const extension = value === null ? "" : requireString(value, `${field}.extension`);
  if (extension === "") {
    throw new Error(
      `LASERFICHE_FILE_WITHOUT_EXTENSION: ${field}, uploaded file ${String(named.id)} "${named.name}", names no extension`,
    );
  }
  return extension;
}

export function decodeLaserficheListing(raw: unknown, folderId: number): LaserficheListingPage {
  const field = `folder ${String(folderId)}`;
  const data = requireRecord(requireRecord(raw, field)["data"], `${field}.data`);
  if (requireBoolean(data["failed"], `${field}.failed`)) {
    throw new Error(`LASERFICHE_LISTING_FAILED: ${field}: ${fieldText(data["errMsg"], `${field}.errMsg`)}`);
  }
  const columns = requireArrayOf(data["colTypes"], `${field}.colTypes`, (column, columnField) =>
    requireString(requireRecord(column, columnField)["name"], `${columnField}.name`),
  );
  const slots = requireArrayOf(data["results"], `${field}.results`, (slot) => slot);
  let served = slots.length;
  while (served > 0 && slots[served - 1] === null) {
    served -= 1;
  }
  const filled = slots.slice(0, served);
  if (filled.includes(null)) {
    throw new Error(`LASERFICHE_LISTING_MALFORMED: ${field}.results has an empty slot before an entry`);
  }
  const entries = requireArrayOf(filled, `${field}.results`, (entry, entryField): LaserficheEntry => {
    const r = requireRecord(entry, entryField);
    const type = requireNumber(r["type"], `${entryField}.type`);
    if (type !== FOLDER_TYPE && type !== DOCUMENT_TYPE) {
      throw new Error(`LASERFICHE_ENTRY_TYPE_UNKNOWN: ${entryField} has type ${String(type)}`);
    }
    const values = requireArrayOf(r["data"], `${entryField}.data`, (value, valueField) => fieldText(value, valueField));
    if (values.length !== columns.length) {
      throw new Error(
        `LASERFICHE_LISTING_MALFORMED: ${entryField} has ${String(values.length)} values for ${String(columns.length)} columns`,
      );
    }
    const fields = Object.fromEntries(
      columns.flatMap((column, i) =>
        column.startsWith(FIELD_COLUMN_PREFIX)
          ? [[column.slice(FIELD_COLUMN_PREFIX.length), requireIndex(values, i, `${entryField}.data`)]]
          : [],
      ),
    );
    const named: NamedEntry = {
      id: requireNumber(r["entryId"], `${entryField}.entryId`),
      name: requireString(r["name"], `${entryField}.name`),
      fields: Object.freeze(fields),
    };
    const isElectronic = requireBoolean(r["isEdoc"], `${entryField}.isEdoc`);
    if (type === FOLDER_TYPE) {
      if (isElectronic) {
        throw new Error(`LASERFICHE_LISTING_MALFORMED: ${entryField} is a folder marked as an uploaded file`);
      }
      return { ...named, isFolder: true, isElectronic };
    }
    return isElectronic
      ? { ...named, isFolder: false, isElectronic, extension: fileExtension(r["extension"], entryField, named) }
      : { ...named, isFolder: false, isElectronic };
  });
  return { entries: Object.freeze(entries), total: requireNumber(data["totalEntries"], `${field}.totalEntries`) };
}
