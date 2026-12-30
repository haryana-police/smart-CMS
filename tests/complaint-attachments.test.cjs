const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const exportsForTest = {};
const code = ts.transpileModule(
  fs.readFileSync("src/services/complaintAttachmentStore.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  },
).outputText;
vm.runInNewContext(code, {
  exports: exportsForTest,
  module: { exports: exportsForTest },
  require(name) {
    if (name === "@/lib/prisma") return { prisma: {} };
    if (name === "@/services/masterLocationReferences") return {};
    return require(name);
  },
  console,
});

const { withComplaintAttachmentUrls, stripComplaintAttachmentDataUrls } = exportsForTest;

const metadata = {
  id: "ev/1",
  name: "evidence.pdf",
  size: 1234,
  type: "application/pdf",
  category: "document",
  uploadedAt: "2026-12-29T00:00:00.000Z",
};

test("extracted attachments expose a lazy same-origin URL", () => {
  const complaint = withComplaintAttachmentUrls({ id: "cmp/1", attachments: [metadata] });
  assert.equal(complaint.attachments[0].dataUrl, "/api/complaints/cmp%2F1/attachments/ev%2F1");
  assert.equal(complaint.attachments[0].name, "evidence.pdf");
});

test("legacy inline data stays readable until it is migrated", () => {
  const attachment = { ...metadata, dataUrl: "data:application/pdf;base64,JVBERg==" };
  assert.equal(withComplaintAttachmentUrls({ id: "cmp", attachments: [attachment] }).attachments[0].dataUrl, attachment.dataUrl);
  assert.equal(withComplaintAttachmentUrls({ id: "cmp", attachments: [attachment] }, true).attachments[0].dataUrl, "/api/complaints/cmp/attachments/ev%2F1");
});

test("stored metadata never keeps the binary data field", () => {
  const complaint = stripComplaintAttachmentDataUrls({
    attachments: [{ ...metadata, dataUrl: "data:application/pdf;base64,JVBERg==" }],
  });
  assert.equal("dataUrl" in complaint.attachments[0], false);
  assert.equal(complaint.attachments[0].name, "evidence.pdf");
});
