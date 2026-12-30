const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTsModule(relPath) {
  const fullPath = path.join(process.cwd(), relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = { exports: {} };
  const fn = new Function("require", "module", "exports", outputText);
  fn(require, mod, mod.exports);
  return mod.exports;
}

const sitRoles = loadTsModule("src/lib/sitRoles.ts");

test("canCreateSit and isSitSeniorOfficer allow senior officers only, deny SHO/IO/MHC", () => {
  assert.equal(sitRoles.canCreateSit({ role: "ASP" }), true);
  assert.equal(sitRoles.canCreateSit({ role: "DSP_SUBDIV" }), true);
  assert.equal(sitRoles.canCreateSit({ role: "SP_DISTRICT" }), true);
  assert.equal(sitRoles.canCreateSit({ role: "SUPER_ADMIN" }), true);
  assert.equal(sitRoles.canCreateSit({ role: "SHO" }), false);
  assert.equal(sitRoles.canCreateSit({ role: "ENQUIRY_OFFICER" }), false);
  assert.equal(sitRoles.canCreateSit({ role: "MHC" }), false);
  assert.equal(sitRoles.canCreateSit(null), false);
  assert.equal(sitRoles.isSitSeniorOfficer({ role: "SHO" }), false);
  assert.equal(sitRoles.isSitSeniorOfficer({ role: "ASP" }), true);
});

test("canManageSit restricts edit/close/delete to creator and SUPER_ADMIN", () => {
  const sit = { createdById: "usr_asp_1" };
  assert.equal(sitRoles.canManageSit({ id: "usr_asp_1", role: "ASP" }, sit), true);
  assert.equal(sitRoles.canManageSit({ id: "other", role: "SUPER_ADMIN" }, sit), true);
  assert.equal(sitRoles.canManageSit({ id: "usr_sp_1", role: "SP_DISTRICT" }, sit), false);
  assert.equal(sitRoles.canManageSit({ id: "usr_io_1", role: "ENQUIRY_OFFICER" }, sit), false);
});

test("isSitHeadUser strictly checks designated SIT Head userId", () => {
  const members = [
    { userId: "usr_io_1", isHead: true },
    { userId: "usr_io_2", isHead: false },
    { userId: null, isHead: true },
  ];
  assert.equal(sitRoles.isSitHeadUser({ id: "usr_io_1" }, members), true);
  assert.equal(sitRoles.isSitHeadUser({ id: "usr_io_2" }, members), false);
  assert.equal(sitRoles.isSitHeadUser({ id: "usr_asp_1" }, members), false);
  assert.equal(sitRoles.isSitHeadUser({ id: null }, members), false);
});

test("canAddSitNote allows members/creator/admin on active SIT only", () => {
  const activeSit = {
    createdById: "usr_asp_1",
    status: "ACTIVE",
    members: [{ userId: "usr_io_1", isHead: false }],
  };
  const closedSit = { ...activeSit, status: "CLOSED" };

  assert.equal(sitRoles.canAddSitNote({ id: "usr_io_1", role: "ENQUIRY_OFFICER" }, activeSit), true);
  assert.equal(sitRoles.canAddSitNote({ id: "usr_asp_1", role: "ASP" }, activeSit), true);
  assert.equal(sitRoles.canAddSitNote({ id: "usr_stranger", role: "ENQUIRY_OFFICER" }, activeSit), false);
  assert.equal(sitRoles.canAddSitNote({ id: "usr_io_1", role: "ENQUIRY_OFFICER" }, closedSit), false);
});

test("buildSitPeriodKey and formatSitNumber generate district + role based numbers", () => {
  assert.equal(sitRoles.getSitDistrictCode("Panipat"), "PNP");
  assert.equal(sitRoles.getSitDistrictCode("Karnal"), "KNL");
  assert.equal(sitRoles.getSitDistrictCode("All Districts"), "HQ");
  assert.equal(sitRoles.getSitRoleCode("SP_DISTRICT"), "SP");
  assert.equal(sitRoles.getSitRoleCode("ASP"), "ASP");
  assert.equal(sitRoles.getSitRoleCode("DSP_SUBDIV"), "DSP");
  assert.equal(sitRoles.getSitRoleCode("SUPER_ADMIN"), "ADM");

  assert.equal(sitRoles.buildSitPeriodKey("Panipat", "ASP", "12", "2026"), "PNP:ASP:12/2026");
  assert.equal(sitRoles.formatSitNumber(1, "12", "2026", "Panipat", "ASP"), "SIT/PNP/ASP/001/12/2026");
  assert.equal(sitRoles.formatSitNumber(12, "12", "2026", "Panipat", "SP_DISTRICT"), "SIT/PNP/SP/012/12/2026");
  assert.equal(sitRoles.formatSitNumber(3, "01", "2027", "All Districts", "SUPER_ADMIN"), "SIT/HQ/ADM/003/01/2027");
});

test("detectMentionedFirIds matches full and short FIR numbers in free text", () => {
  const candidates = [
    { id: "f1", firNumber: "FIR/0574/2026" },
    { id: "f2", firNumber: "FIR/0170/2026" },
    { id: "f3", firNumber: "FIR/0497/2026" },
  ];
  assert.deepEqual(
    sitRoles.detectMentionedFirIds("Joint raid conducted in connection with FIR/0574/2026 and 170/2026.", candidates),
    ["f1", "f2"],
  );
  assert.deepEqual(
    sitRoles.detectMentionedFirIds("No other case mentioned.", candidates),
    [],
  );
});

test("buildSitChangeDiff computes exact FIR, member, and Head changes", () => {
  const diff = sitRoles.buildSitChangeDiff(
    [
      { firId: "f1", firNumber: "FIR/001/2026" },
      { firId: "f2", firNumber: "FIR/002/2026" },
    ],
    [
      { firId: "f2", firNumber: "FIR/002/2026" },
      { firId: "f3", firNumber: "FIR/003/2026" },
    ],
    [
      { userId: "u1", name: "Senu Rani", rank: "ASSISTANT_SUB_INSPECTOR", pno: "P1", policeStation: "PS Chandni Bagh Panipat", isHead: true },
      { userId: "u2", name: "Narendra", rank: "HEAD_CONSTABLE", pno: "P2", policeStation: "PS Sector 29 Panipat", isHead: false },
    ],
    [
      { userId: "u2", name: "Narendra", rank: "HEAD_CONSTABLE", pno: "P2", policeStation: "PS Sector 29 Panipat", isHead: true },
      { userId: "u3", name: "Vikas", rank: "SUB_INSPECTOR", pno: "P3", policeStation: "PS Cyber Crime Panipat", isHead: false },
    ],
  );

  assert.deepEqual(diff.addedFirs, ["FIR/003/2026"]);
  assert.deepEqual(diff.removedFirs, ["FIR/001/2026"]);
  assert.deepEqual(diff.addedMembers, [
    { userId: "u3", name: "Vikas", rank: "SUB_INSPECTOR", policeStation: "PS Cyber Crime Panipat", isHead: false },
  ]);
  assert.deepEqual(diff.removedMembers, [
    { userId: "u1", name: "Senu Rani", rank: "ASSISTANT_SUB_INSPECTOR", policeStation: "PS Chandni Bagh Panipat" },
  ]);
  assert.equal(diff.headChanged, true);
  assert.equal(diff.previousHeadName, "Senu Rani");
  assert.equal(diff.nextHeadName, "Narendra");
  assert.equal(diff.nextHeadUserId, "u2");
});
