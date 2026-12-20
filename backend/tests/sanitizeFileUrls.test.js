import test from "node:test";
import assert from "node:assert/strict";
import {
  stripCloudinarySignature,
  sanitizeJsonResponses,
} from "../src/utils/sanitizeFileUrls.js";

const SIGNED =
  "https://res.cloudinary.com/demo/raw/authenticated/s--AbC123_-x--/v1700000000/cv/abc.pdf";
const UNSIGNED =
  "https://res.cloudinary.com/demo/raw/authenticated/v1700000000/cv/abc.pdf";

test("removes the permanent signature from authenticated URLs", () => {
  assert.equal(stripCloudinarySignature(SIGNED), UNSIGNED);
});

test("leaves public profile images and local paths untouched", () => {
  const image = "https://res.cloudinary.com/demo/image/upload/v1/profile-images/a.jpg";
  assert.equal(stripCloudinarySignature(image), image);
  assert.equal(stripCloudinarySignature("/uploads/cv/a.pdf"), "/uploads/cv/a.pdf");
  assert.equal(stripCloudinarySignature(null), null);
  assert.equal(stripCloudinarySignature(42), 42);
});

test("sanitizes nested JSON responses", () => {
  let sent;
  const res = { json: (body) => { sent = body; return res; } };
  sanitizeJsonResponses({}, res, () => {});
  res.json({ success: true, student: { cv_url: SIGNED, name: "A" }, list: [{ cvUrl: SIGNED }] });
  assert.equal(sent.student.cv_url, UNSIGNED);
  assert.equal(sent.list[0].cvUrl, UNSIGNED);
  assert.equal(sent.student.name, "A");
});
