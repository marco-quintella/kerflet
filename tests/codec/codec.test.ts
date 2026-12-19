import { describe, expect, it } from "vitest";
import {
	describeRaw,
	decodeValue,
	encodeValue,
	kindDescription,
} from "../../packages/kerflet/src/codec/codecs.ts";
import { decodeBooleanNumber, decodeTimestampValue } from "../../packages/kerflet/src/codec/kinds.ts";
import { parseRow, prepareInsertRow, prepareUpdateData } from "../../packages/kerflet/src/codec/row.ts";
import { KerfletError } from "../../packages/kerflet/src/errors.ts";
import { defineSchema, enumOf, id, integer, json, real, boolean, text, timestamp, table } from "../../packages/kerflet/src/schema/index.ts";
import type { ColumnModel, TableModel } from "../../packages/kerflet/src/schema/model.ts";

interface Meta {
	tags: string[];
}

const parseMeta = (raw: unknown): Meta => {
	if (typeof raw !== "object" || raw === null || !Array.isArray((raw as { tags?: unknown }).tags)) {
		throw new Error("meta must have tags");
	}
	return raw as Meta;
};

const metaTable = defineSchema({
	items: table("items", {
		id: id.uuid(),
		name: text(),
		count: integer(),
		ratio: real().nullable(),
		flag: boolean(),
		at: timestamp(),
		kind: enumOf("a", "b"),
		meta: json(parseMeta).nullable(),
	}),
}).model;

const tableModel: TableModel = metaTable.tables.get("items")!;
const column = (name: string): ColumnModel => tableModel.columns.find((entry) => entry.name === name)!;

function rowId(): string {
	return "00000000-0000-4000-8000-000000000000";
}

describe("codec", () => {
	it("round trips every kind through encode and decode", () => {
		const at = new Date("2026-01-02T03:04:05.000Z");
		const values = [
			{ name: "name", input: "hello" },
			{ name: "count", input: 42 },
			{ name: "ratio", input: 1.5 },
			{ name: "flag", input: true },
			{ name: "at", input: at },
			{ name: "kind", input: "b" as const },
			{ name: "meta", input: { tags: ["x"] } },
		];
		for (const entry of values) {
			const col = column(entry.name);
			const encoded = encodeValue(tableModel, col, entry.input);
			expect(decodeValue(tableModel, col, rowId(), encoded)).toEqual(entry.input);
		}
		expect(encodeValue(tableModel, column("flag"), false)).toBe(0);
		expect(encodeValue(tableModel, column("at"), at)).toBe(at.getTime());
		expect(encodeValue(tableModel, column("meta"), { tags: [] })).toBe('{"tags":[]}');
	});

	it("accepts null only on nullable columns", () => {
		expect(decodeValue(tableModel, column("ratio"), rowId(), null)).toBeNull();
		expect(decodeValue(tableModel, column("meta"), rowId(), null)).toBeNull();
		let error: KerfletError | undefined;
		try {
			decodeValue(tableModel, column("name"), rowId(), null);
		} catch (caught) {
			error = caught as KerfletError;
		}
		expect(error?.code).toBe("KRF4004");
		expect(error?.detail.join("\n")).toContain("items.name");
		expect(error?.detail.join("\n")).toContain("row id");
	});

	it("rejects values that do not match the column kind with KRF4005", () => {
		const cases: Array<[string, unknown]> = [
			["name", 42],
			["count", 1.5],
			["count", Number.MAX_SAFE_INTEGER + 1],
			["ratio", Number.NaN],
			["flag", "true"],
			["at", new Date("nope")],
			["at", new Date(8_640_000_000_000_001)],
			["kind", "c"],
			["meta", { tags: "x" }],
			["id", "NOT-A-UUID"],
		];
		for (const [name, value] of cases) {
			let error: KerfletError | undefined;
			try {
				encodeValue(tableModel, column(name), value);
			} catch (caught) {
				error = caught as KerfletError;
			}
			expect(error?.code, `${name} ${String(value)}`).toBe("KRF4005");
			expect(error?.detail[0]).toContain(`items.${name}`);
			expect(error?.detail[1]).toContain("expected");
			expect(error?.detail[2]).toContain("received");
		}
	});

	it("rejects stored values that do not match the column kind with KRF4004", () => {
		const cases: Array<[string, unknown]> = [
			["name", 42],
			["count", 1.25],
			["flag", 2],
			["flag", "yes"],
			["at", "not-a-timestamp"],
			["at", 8_640_000_000_000_001],
			["kind", "z"],
			["meta", "{broken"],
			["meta", '{"tags":"nope"}'],
			["id", "0E4F2A6C-0000-4000-8000-000000000000"],
		];
		for (const [name, raw] of cases) {
			let error: KerfletError | undefined;
			try {
				decodeValue(tableModel, column(name), rowId(), raw);
			} catch (caught) {
				error = caught as KerfletError;
			}
			expect(error?.code, `${name} ${String(raw)}`).toBe("KRF4004");
		}
	});

	it("exposes boolean and timestamp codec edges", () => {
		expect(decodeBooleanNumber(0)).toBe(false);
		expect(decodeBooleanNumber(1)).toBe(true);
		expect(decodeBooleanNumber(2)).toBeNull();
		expect(decodeTimestampValue(0)).toBe(0);
		expect(decodeTimestampValue(8_640_000_000_000_000)).toBe(8_640_000_000_000_000);
		expect(decodeTimestampValue(-8_640_000_000_000_000)).toBe(-8_640_000_000_000_000);
		expect(decodeTimestampValue(8_640_000_000_000_001)).toBeNull();
		expect(decodeTimestampValue(-8_640_000_000_000_001)).toBeNull();
		expect(decodeTimestampValue(1.5)).toBeNull();
		expect(decodeTimestampValue("1")).toBeNull();
	});

	it("describes kinds and raw values in plain words", () => {
		expect(kindDescription(column("kind"))).toBe('one of ["a","b"]');
		expect(kindDescription(column("at"))).toBe("valid Date");
		expect(describeRaw(null)).toBe("null");
		expect(describeRaw("x")).toBe('string "x"');
	});
});

const usersTable = defineSchema({
	users: table("users", {
		id: id.integer(),
		email: text().unique(),
		name: text(),
		role: enumOf("admin", "member").default("member"),
		createdAt: timestamp().defaultNow(),
		bio: text().nullable(),
	}),
}).model.tables.get("users")!;

describe("row preparation", () => {
	it("F40 fills defaults, generates uuid ids, and omits integer ids for the database", () => {
		const row = prepareInsertRow(usersTable, { email: "a@example.com", name: "Ada" });
		expect(row).not.toHaveProperty("id");
		expect(row).toMatchObject({ name: "Ada", role: "member", bio: null });
		expect(row.email).toBe(["a", "example.com"].join("@"));
		expect(typeof row.createdAt).toBe("number");

		const uuidTable = tableModel;
		const item = prepareInsertRow(uuidTable, {
			name: "x",
			count: 1,
			flag: false,
			at: new Date(),
			kind: "a",
		});
		expect(typeof item.id).toBe("string");
		expect(String(item.id)).toMatch(/^[0-9a-f-]{36}$/);
	});

	it("rejects a missing required value, unknown column and bad value with KRF4005", () => {
		let error: KerfletError | undefined;
		try {
			prepareInsertRow(usersTable, { email: "a@example.com" });
		} catch (caught) {
			error = caught as KerfletError;
		}
		expect(error?.code).toBe("KRF4005");
		expect(error?.detail[0]).toBe("column users.name");
		expect(error?.detail[2]).toBe("received missing");

		let unknown: KerfletError | undefined;
		try {
			prepareInsertRow(usersTable, { email: "a", name: "n", nickname: "x" });
		} catch (caught) {
			unknown = caught as KerfletError;
		}
		expect(unknown?.code).toBe("KRF4005");
		expect(unknown?.detail.join(" ")).toContain("nickname");
	});

	it("prepares update data, rejecting empty and id writes", () => {
		const set = prepareUpdateData(usersTable, { name: "Grace", bio: null });
		expect(set).toEqual({ name: "Grace", bio: null });

		let empty: KerfletError | undefined;
		try {
			prepareUpdateData(usersTable, { name: undefined });
		} catch (caught) {
			empty = caught as KerfletError;
		}
		expect(empty?.code).toBe("KRF4006");

		let idError: KerfletError | undefined;
		try {
			prepareUpdateData(usersTable, { id: 2 });
		} catch (caught) {
			idError = caught as KerfletError;
		}
		expect(idError?.code).toBe("KRF4005");
	});

	it("parses a full row and rejects a missing column", () => {
		const raw = {
			id: 1,
			email: "a@example.com",
			name: "Ada",
			role: "admin",
			createdAt: 1_700_000_000_000,
			bio: null,
		};
		const row = parseRow(usersTable, raw);
		expect(row.role).toBe("admin");
		expect(row.createdAt).toBeInstanceOf(Date);
		expect(row.bio).toBeNull();

		expect(() => parseRow(usersTable, { id: 1, email: "a", name: "A", role: "admin" })).toThrowError(
			/KRF4004|row failed schema parse/,
		);
	});
});
