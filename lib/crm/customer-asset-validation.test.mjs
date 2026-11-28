import assert from "node:assert/strict";
import test from "node:test";
import { validateAvatarFile, validateCustomerDocumentFile } from "./customer-asset-validation.ts";

test("avatar validation accepts supported images and enforces the size limit", () => {
  assert.equal(validateAvatarFile({ type: "image/png", size: 1024 }), undefined);
  assert.throws(() => validateAvatarFile({ type: "image/gif", size: 1024 }), /JPG, PNG, or WEBP/);
  assert.throws(() => validateAvatarFile({ type: "image/jpeg", size: 0 }), /smaller than 5 MB/);
  assert.throws(() => validateAvatarFile({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 }), /smaller than 5 MB/);
});

test("document validation matches extension and MIME type and returns a safe content type", () => {
  assert.equal(validateCustomerDocumentFile({ name: "agreement.pdf", type: "application/pdf", size: 1200 }), "application/pdf");
  assert.equal(validateCustomerDocumentFile({ name: "book.xlsx", type: "application/octet-stream", size: 1200 }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.throws(() => validateCustomerDocumentFile({ name: "image.jpg", type: "image/png", size: 1200 }), /supported PDF/);
  assert.throws(() => validateCustomerDocumentFile({ name: "archive.exe", type: "application/octet-stream", size: 1200 }), /supported PDF/);
});

test("document validation rejects empty and oversized files", () => {
  assert.throws(() => validateCustomerDocumentFile({ name: "file.pdf", type: "application/pdf", size: 0 }), /smaller than 25 MB/);
  assert.throws(() => validateCustomerDocumentFile({ name: "file.pdf", type: "application/pdf", size: 25 * 1024 * 1024 + 1 }), /smaller than 25 MB/);
});
