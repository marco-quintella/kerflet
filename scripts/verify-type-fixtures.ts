import ts from "typescript";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TYPES_DIR = resolve(HERE, "..", "tests", "types");

export interface FixtureMarkerResult {
	readonly tag: string;
	readonly file: string;
	readonly line: number;
	readonly failedOnRemoval: boolean;
}

export interface FixtureCheckResult {
	readonly ok: boolean;
	readonly baselineErrors: string[];
	readonly markers: FixtureMarkerResult[];
	readonly failures: string[];
}

function formatDiagnostic(diagnostic: ts.Diagnostic): string {
	const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
	if (diagnostic.file !== undefined && diagnostic.start !== undefined) {
		const position = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
		return `${diagnostic.file.fileName}:${position.line + 1}:${position.character + 1} ${message}`;
	}
	return message;
}

function errorDiagnostics(program: ts.Program): ts.Diagnostic[] {
	return ts
		.getPreEmitDiagnostics(program)
		.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
}

function compile(files: readonly string[], options: ts.CompilerOptions): ts.Diagnostic[] {
	const program = ts.createProgram(files, options);
	return errorDiagnostics(program);
}

export function runTypeFixtureCheck(): FixtureCheckResult {
	const failures: string[] = [];
	const markers: FixtureMarkerResult[] = [];
	const copyDir = mkdtempSync(join(dirname(TYPES_DIR), ".tmp-types-"));
	try {
		cpSync(TYPES_DIR, copyDir, { recursive: true });
		const configPath = join(TYPES_DIR, "tsconfig.json");
		const read = ts.readConfigFile(configPath, ts.sys.readFile);
		if (read.error !== undefined) {
			return {
				ok: false,
				baselineErrors: [formatDiagnostic(read.error)],
				markers,
				failures: ["could not read tests/types/tsconfig.json"],
			};
		}
		const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, TYPES_DIR);
		if (parsed.errors.length > 0) {
			failures.push(...parsed.errors.map(formatDiagnostic));
		}
		const baselineErrors = compile(parsed.fileNames, parsed.options).map(formatDiagnostic);

		const filesToScan = parsed.fileNames.filter((fileName) =>
			/[/\\]tests[/\\]types[/\\][^/\\]+\.ts$/.test(fileName),
		);
		for (const fileName of filesToScan) {
			const relativeName = fileName.slice(TYPES_DIR.length + 1).replaceAll("\\", "/");
			const originalText = readFileSync(fileName, "utf8");
			const lines = originalText.split("\n");
			for (let index = 0; index < lines.length; index += 1) {
				const line = lines[index] as string;
				if (!line.includes("@ts-expect-error")) continue;
				const previous = index > 0 ? (lines[index - 1] as string) : "";
				const tagMatch = /\/\/\s*((?:F|C)\d\d)\b/.exec(previous);
				const tag = tagMatch?.[1] ?? "";
				if (tag === "") {
					failures.push(`marker without F tag at ${relativeName}:${index + 1}`);
				}
				const modifiedLines = [...lines];
				modifiedLines[index] = line.replace("@ts-expect-error", "ts-expect-error-disabled");
				const copyPath = join(copyDir, relativeName);
				writeFileSync(copyPath, modifiedLines.join("\n"), "utf8");
				const copyFiles = parsed.fileNames.map((name) =>
					join(copyDir, name.slice(TYPES_DIR.length + 1)),
				);
				const copyOptions: ts.CompilerOptions = { ...parsed.options, noEmit: true };
				const errors = compile(copyFiles, copyOptions);
				writeFileSync(copyPath, originalText, "utf8");
				const failedOnRemoval = errors.some(
					(diagnostic) =>
						diagnostic.file !== undefined &&
						diagnostic.file.fileName.replaceAll("\\", "/").endsWith(`/${relativeName}`),
				);
				markers.push({ tag, file: relativeName, line: index + 1, failedOnRemoval });
			}
		}

		if (baselineErrors.length > 0) {
			failures.push(`baseline typecheck has ${baselineErrors.length} errors`);
		}
		for (const marker of markers) {
			if (!marker.failedOnRemoval) {
				failures.push(
					`${marker.tag || "untagged"} marker at ${marker.file}:${marker.line} did not fail when removed`,
				);
			}
		}
		if (markers.length === 0) failures.push("no @ts-expect-error markers found");

		return {
			ok: failures.length === 0 && baselineErrors.length === 0,
			baselineErrors,
			markers,
			failures,
		};
	} finally {
		rmSync(copyDir, { recursive: true, force: true });
	}
}

const invokedDirectly =
	process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
	const result = runTypeFixtureCheck();
	if (result.ok) {
		process.stdout.write(
			`ok  type fixtures: ${result.markers.length} markers across ${
				new Set(result.markers.map((marker) => marker.tag)).size
			} F tags fail when removed\n`,
		);
	} else {
		for (const failure of result.failures) process.stdout.write(`error  ${failure}\n`);
		for (const error of result.baselineErrors) process.stdout.write(`  ${error}\n`);
		process.stdout.write(`error  type fixtures failed\n`);
	}
	process.exitCode = result.ok ? 0 : 1;
}
