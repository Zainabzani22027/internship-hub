import test from "node:test";
import assert from "node:assert/strict";
import { isValidId, validateIdParam } from "../src/middleware/validateIdParam.js";

test("accepts positive integers that fit a PostgreSQL INTEGER", () => {
  for (const id of ["1", "42", "2147483647"]) assert.equal(isValidId(id), true);
});

test("rejects anything else", () => {
  for (const id of ["0", "-1", "abc", "1.5", "99999999999999999999", "2147483648", "1 OR 1=1", "", undefined])
    assert.equal(isValidId(id), false, String(id));
});

test("middleware answers 400 instead of reaching the database", () => {
  let status, body, called = false;
  const res = { status: (s) => { status = s; return res; }, json: (b) => { body = b; return res; } };
  validateIdParam("id")({ params: { id: "abc" } }, res, () => { called = true; });
  assert.equal(status, 400);
  assert.equal(body.success, false);
  assert.equal(called, false);
  validateIdParam("id")({ params: { id: "7" } }, res, () => { called = true; });
  assert.equal(called, true);
});
