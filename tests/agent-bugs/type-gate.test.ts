import { describe, expect, it } from "vitest";
import { runTypeFixtureCheck, type FixtureCheckResult } from "../../scripts/verify-type-fixtures.ts";

let result: FixtureCheckResult;

function tagOk(tag: string): boolean {
	const markers = result.markers.filter((marker) => marker.tag === tag);
	return result.baselineErrors.length === 0 && markers.length > 0 && markers.every((marker) => marker.failedOnRemoval);
}

describe("type gate", () => {
	it("baseline fixtures compile and every marker fails when removed", () => {
		result = runTypeFixtureCheck();
		expect(result.baselineErrors).toEqual([]);
		expect(result.ok).toBe(true);
		expect(result.markers.length).toBeGreaterThanOrEqual(20);
	}, 180000);

	it("F01 hand-written row types drift from the schema", () => {
		expect(tagOk("F01")).toBe(true);
	});

	it("F02 columns that do not exist are compile errors", () => {
		expect(tagOk("F02")).toBe(true);
	});

	it("F03 nullable columns are typed as possibly null", () => {
		expect(tagOk("F03")).toBe(true);
	});

	it("F04 branded ids reject the wrong table's id", () => {
		expect(tagOk("F04")).toBe(true);
	});

	it("F05 insert types reject missing and extra columns", () => {
		expect(tagOk("F05")).toBe(true);
	});

	it("F06 enum columns are literal unions", () => {
		expect(tagOk("F06")).toBe(true);
	});

	it("F07 schema edits break call sites with no generate step", () => {
		expect(tagOk("F07")).toBe(true);
	});

	it("F10 paged queries require orderBy and offset requires limit", () => {
		expect(tagOk("F10")).toBe(true);
	});

	it("F11 third-level nested with is a compile error", () => {
		expect(tagOk("F11")).toBe(true);
	});

	it("F14 timestamp filters take Date values", () => {
		expect(tagOk("F14")).toBe(true);
	});

	it("F15 empty where is rejected on update, delete and findOne", () => {
		expect(tagOk("F15")).toBe(true);
	});

	it("F24 empty update data is rejected", () => {
		expect(tagOk("F24")).toBe(true);
	});

	it("F37 an invented API from another ORM is a compile error", () => {
		expect(tagOk("F37")).toBe(true);
	});

	it("contract guards hold (C tags)", () => {
		expect(tagOk("C01")).toBe(true);
		expect(tagOk("C02")).toBe(true);
		expect(tagOk("C03")).toBe(true);
		expect(tagOk("C04")).toBe(true);
		expect(tagOk("C05")).toBe(true);
	});
});
