import type { SerializedFinding } from "../errors.ts";

export interface Envelope {
	readonly ok: boolean;
	readonly command: string;
	readonly findings: SerializedFinding[];
	readonly info: Record<string, unknown>;
}

export interface CommandOutput {
	readonly envelope: Envelope;
	readonly okLine: string;
	readonly lines?: string[];
}

export function toInfo<T extends object>(value: T): Record<string, unknown> {
	return value as unknown as Record<string, unknown>;
}

export function printJson(envelope: Envelope): void {
	process.stdout.write(`${JSON.stringify(envelope, null, 2)}\n`);
}

export function printHuman(output: CommandOutput): void {
	for (const finding of output.envelope.findings) {
		process.stdout.write(`error  ${finding.code}  ${finding.message}\n`);
		if (finding.file !== undefined) {
			process.stdout.write(
				`  ${finding.file}${finding.line !== undefined ? `:${finding.line}` : ""}\n`,
			);
		}
		for (const line of finding.detail) {
			process.stdout.write(`  ${line}\n`);
		}
		if (finding.hint !== "") process.stdout.write(`  fix: ${finding.hint}\n`);
		process.stdout.write(`  docs: ${finding.docs}\n`);
	}
	if (output.envelope.ok) {
		for (const line of output.lines ?? []) process.stdout.write(`${line}\n`);
		if (output.okLine !== "") process.stdout.write(`ok  ${output.okLine}\n`);
	}
}
