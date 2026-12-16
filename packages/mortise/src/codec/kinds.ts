import { DATE_MAX_MS, DATE_MIN_MS } from "../schema/ident.ts";

export function encodeBoolean(value: boolean): 0 | 1 {
	return value ? 1 : 0;
}

export function decodeBooleanNumber(raw: unknown): boolean | null {
	if (raw === 0) return false;
	if (raw === 1) return true;
	return null;
}

export function decodeTimestampValue(raw: unknown): number | null {
	if (typeof raw !== "number" || !Number.isSafeInteger(raw)) return null;
	if (raw < DATE_MIN_MS || raw > DATE_MAX_MS) return null;
	return raw;
}

export const BOOLEAN_ENCODED_TRUE = encodeBoolean(true);
export const TIMESTAMP_MAX_MS = DATE_MAX_MS;
export const TIMESTAMP_MIN_MS = DATE_MIN_MS;
