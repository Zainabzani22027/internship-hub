import test from "node:test";
import assert from "node:assert/strict";
import { validateNewPassword } from "../src/utils/passwordPolicy.js";

test("accepts a strong password", () => {
  assert.equal(validateNewPassword("Audit#Pass123xyz"), null);
});

test("rejects empty, short, spaced and over-72-byte passwords", () => {
  assert.ok(validateNewPassword(""));
  assert.ok(validateNewPassword("short"));
  assert.ok(validateNewPassword("has space 12345"));
  assert.ok(validateNewPassword("a".repeat(73)));
  assert.ok(validateNewPassword(undefined));
});
