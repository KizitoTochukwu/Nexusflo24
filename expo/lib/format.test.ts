import { expect, test } from "bun:test";

import { parseAmount } from "./format";

test("reads amounts the way people type them", () => {
  expect(parseAmount("1,250")).toBe(1250);
  expect(parseAmount("£400")).toBe(400);
  expect(parseAmount("1 250.50")).toBe(1250.5);
  expect(parseAmount("12,5")).toBe(12.5);
  expect(parseAmount("")).toBe(0);
  expect(parseAmount("1.2.3")).toBeNull();
});
