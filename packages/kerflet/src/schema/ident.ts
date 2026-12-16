export const IDENTIFIER_PATTERN = /^[a-z_][a-zA-Z0-9_]*$/;

export function isValidIdentifier(value: string): boolean {
	return IDENTIFIER_PATTERN.test(value);
}

export const DATE_MAX_MS = 8_640_000_000_000_000;
export const DATE_MIN_MS = -8_640_000_000_000_000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isValidUuid(value: string): boolean {
	return UUID_PATTERN.test(value);
}

export function isDateInRange(ms: number): boolean {
	return Number.isFinite(ms) && ms >= DATE_MIN_MS && ms <= DATE_MAX_MS;
}
