export interface CatalogEntry {
	code: string;
	slug: string;
	message: string;
	meaning: string;
	fix: string;
	family: string;
	familyLabel: string;
}

const FAMILY_BY_PREFIX: Record<string, { family: string; label: string }> = {
	KRF1: { family: "schema", label: "Schema" },
	KRF3: { family: "migrations", label: "Migrations" },
	KRF4: { family: "runtime", label: "Runtime" },
	KRF5: { family: "config", label: "CLI & config" },
};

function splitRow(line: string): string[] {
	let body = line.trim();
	if (body.startsWith("|")) body = body.slice(1);
	if (body.endsWith("|")) body = body.slice(0, -1);
	return body.split("|").map((cell) => cell.trim());
}

export function parseErrors(markdown: string): CatalogEntry[] {
	const entries: CatalogEntry[] = [];
	const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
	for (const line of lines) {
		if (!line.trim().startsWith("|")) continue;
		const cells = splitRow(line);
		if (cells.length < 4) continue;
		const codeCell = cells[0] as string;
		const codeMatch = /(KRF\d{4})/.exec(codeCell);
		if (codeMatch === null) continue;
		const code = codeMatch[1] as string;
		const mapping = FAMILY_BY_PREFIX[code.slice(0, 4)];
		if (mapping === undefined) throw new Error(`unknown error family for ${code}`);
		entries.push({
			code,
			slug: code.toLowerCase(),
			message: cells[1] as string,
			meaning: cells[2] as string,
			fix: cells[3] as string,
			family: mapping.family,
			familyLabel: mapping.label,
		});
	}
	if (entries.length === 0) throw new Error("no KRF entries parsed from docs/errors.md");
	return entries;
}
