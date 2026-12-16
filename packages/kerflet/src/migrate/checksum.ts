import { createHash } from "node:crypto";

export function normalizeLf(text: string): string {
	return text.replaceAll("\r\n", "\n");
}

export function checksumSql(sql: string): string {
	return createHash("sha256").update(normalizeLf(sql), "utf8").digest("hex");
}
