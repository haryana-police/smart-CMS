const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

function loadTs(relPath, deps = {}) {
  const src = read(relPath);
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', out);
  fn(mod.exports, (id) => (Object.hasOwn(deps, id) ? deps[id] : require(id)), mod, path.join(ROOT, relPath), path.dirname(path.join(ROOT, relPath)));
  return mod.exports;
}

test('Telecom Evidence Analysis is removed from smart-CMS user navigation and moved to AI Investigation', () => {
  const sidebar = read('src/components/layout/Sidebar.tsx');
  assert.doesNotMatch(sidebar, /Telecom Evidence Analysis/, 'Sidebar must not list Telecom Evidence Analysis');
  assert.doesNotMatch(sidebar, /cyber-requests\?tab=analysis/, 'Sidebar must not link to ?tab=analysis');
  assert.match(sidebar, /href:\s*"\/cyber-requests"/, 'Sidebar must still link Cyber Cell Requests');
  assert.match(sidebar, /<a[\s\S]*?href=["']\/ai-investigation["'][\s\S]*?target=["']_blank["']/, 'Sidebar AI Investigation link invariant preserved');

  const homePage = read('src/app/page.tsx');
  assert.doesNotMatch(homePage, /href="\/telecom"/, 'Home page must not have standalone Telecom card');
  assert.doesNotMatch(homePage, /<h3[^>]*>\s*Telecom Evidence\s*Analysis/, 'Home page must not render Telecom Evidence Analysis card');
  assert.match(homePage, /<a[\s\S]*?href=["']\/ai-investigation["'][\s\S]*?target=["']_blank["']/, 'Home page AI Investigation link invariant preserved');

  const topSwitcher = read('src/components/layout/TopBarModuleSwitcher.tsx');
  assert.doesNotMatch(topSwitcher, /href:\s*"\/telecom"/, 'TopBarModuleSwitcher must not list /telecom');

  const mobileHeader = read('src/components/layout/MobileHeader.tsx');
  assert.doesNotMatch(mobileHeader, /href="\/telecom"/, 'MobileHeader must not list /telecom');

  const roleWorkspace = read('src/components/dashboard/RoleAdaptiveWorkspace.tsx');
  assert.doesNotMatch(roleWorkspace, /href="\/telecom"/, 'RoleAdaptiveWorkspace must not link to /telecom');
});

test('FIR detail page routes CDR Analysis into AI Investigation telecom view', () => {
  const firDetail = read('src/app/fir/[id]/page.tsx');
  assert.doesNotMatch(firDetail, /router\.push\(`\/telecom\?firId=/, 'FIR detail CDR Analysis must not route to CMS /telecom');
  assert.match(
    firDetail,
    /openAiInvestigation\(\{\s*firId:\s*fir\.id,\s*view:\s*["']telecom["']\s*\}\)/,
    'FIR detail CDR Analysis button must open AI Investigation on view=telecom'
  );
});

test('cyber-requests page redirects legacy ?tab=analysis requests to AI Investigation telecom view', () => {
  const cyberPage = read('src/app/cyber-requests/page.tsx');
  assert.doesNotMatch(cyberPage, /TelecomEvidencePage/, 'cyber-requests page must no longer embed TelecomEvidencePage directly');
  assert.match(cyberPage, /\/ai-investigation/, 'legacy ?tab=analysis must redirect to /ai-investigation');
});

test('AppShell and /telecom page support ?embed=1 clean framing inside InvestiQ', () => {
  const appShell = read('src/components/layout/AppShell.tsx');
  assert.match(appShell, /useSearchParams/, 'AppShell must read searchParams for embed mode');
  assert.match(appShell, /embed/, 'AppShell must handle embed=1 for /telecom without CMS chrome');

  const telecomPage = read('src/app/telecom/page.tsx');
  assert.match(telecomPage, /embed/, 'telecom page must recognize embed=1');
  assert.match(telecomPage, /cms-telecom-updated/, 'telecom page must notify parent InvestiQ window on updates');
});

test('buildInvestigationSyncPayload includes FIR telecom records when supplied', () => {
  const sso = loadTs('src/lib/aiInvestigationSso.ts', {
    '@/lib/aiInvestigationProcess': { findInvestiqRoot: () => null },
  });
  const fir = {
    id: 'FIR-1',
    firNumber: 'FIR/1/2026',
    firDate: '2026-12-09',
    policeStation: 'PS Chandni Bagh Panipat',
    district: 'PANIPAT',
    status: 'UNDER_INVESTIGATION',
    actsAndSections: '3(1) GAMBLING ACT',
    complainantName: 'HC SUNIL',
    accusedList: [{ id: 'a1', name: 'SANJEEV', phone: '9812044819' }],
    documents: [],
  };
  const telecomStore = {
    files: [
      { id: 'tf1', originalFilename: 'cdr.csv', category: 'CDR', operator: 'AIRTEL', linkedFirId: 'FIR-1', linkedFirNumber: 'FIR/1/2026', uploadedAt: '2026-12-10T00:00:00Z', fileSizeBytes: 1200 },
      { id: 'tf-other', originalFilename: 'other.csv', category: 'CDR', operator: 'JIO', linkedFirId: 'FIR-OTHER', linkedFirNumber: 'FIR/99/2026' },
    ],
    callRecords: [
      { id: 'c1', fileId: 'tf1', firId: 'FIR-1', firNumber: 'FIR/1/2026', sourceNumber: '9812044819', destinationNumber: '9416012345', callType: 'OUTGOING', callDate: '2026-12-09', callTime: '08:55:00', durationSeconds: 60, firstCellId: 'CELL-1' },
      { id: 'c-other', fileId: 'tf-other', firId: 'FIR-OTHER', sourceNumber: '1111111111', destinationNumber: '2222222222', callType: 'INCOMING', callDate: '2026-12-09', callTime: '09:00:00', durationSeconds: 10 },
    ],
    ipdrRecords: [],
    towerDumpRecords: [],
    towers: [
      { cellId: 'CELL-1', siteName: 'Sector 25 Panipat', latitude: 29.39, longitude: 76.96, operator: 'AIRTEL' },
      { cellId: 'CELL-OTHER', siteName: 'Unused Tower' },
    ],
    savedFindings: [],
    contactAliases: [],
  };

  const payload = sso.buildInvestigationSyncPayload(fir, [], ROOT, telecomStore);
  assert.ok(payload.caseData.telecom, 'caseData must include scoped telecom slice');
  assert.equal(payload.caseData.telecom.files.length, 1);
  assert.equal(payload.caseData.telecom.callRecords.length, 1);
  assert.equal(payload.caseData.telecom.towers.length, 1);
  assert.equal(payload.caseData.telecom.towers[0].cellId, 'CELL-1');
});
