import { fail, type KerfletError } from "../errors.ts";

export function nodeIsSupported(version: string): boolean {
	const match = /^v?(\d+)\.(\d+)/.exec(version);
	if (match === null) return false;
	const major = Number(match[1]);
	const minor = Number(match[2]);
	return (major === 22 && minor >= 18) || major >= 24;
}

export function nodeUnsupportedFinding(version: string): KerfletError | null {
	if (nodeIsSupported(version)) return null;
	return fail("KRF5005", {
		detail: [version, "supported: Node 22.18+ on the 22 line, or Node 24+"],
	});
}
