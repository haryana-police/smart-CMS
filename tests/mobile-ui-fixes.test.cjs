const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (...segments) => fs.readFileSync(path.join(ROOT, ...segments), 'utf8');

test('MobileHeader and TopBarModuleSwitcher have zero UTF-8 mojibake and expose all modules including InvestiQ', () => {
  const mojibakePattern = /(?:\u00c3[\u0080-\u00bf]|\u00e0\u00a4|\u00e0\u00a5|\u00e2[\u0080-\u00ff])/;
  const mobileHeader = read('src', 'components', 'layout', 'MobileHeader.tsx');
  const topSwitcher = read('src', 'components', 'layout', 'TopBarModuleSwitcher.tsx');

  assert.equal(mojibakePattern.test(mobileHeader), false, 'MobileHeader must not contain UTF-8 mojibake');
  assert.equal(mojibakePattern.test(topSwitcher), false, 'TopBarModuleSwitcher must not contain UTF-8 mojibake');

  assert.match(mobileHeader, /<a[\s\S]*?href=["']\/ai-investigation["'][\s\S]*?target=["']_blank["']/, 'MobileHeader drawer must expose AI Investigation link');
  assert.match(mobileHeader, /href=["']\/grievances["']/, 'MobileHeader drawer must link Helpdesk');
  assert.match(mobileHeader, /href=["']\/station-profile["']/, 'MobileHeader drawer must link Station Profile');
  assert.match(mobileHeader, /href=["']\/users["']/, 'MobileHeader drawer must link Users directory');
  assert.match(mobileHeader, /href=["']\/settings["']/, 'MobileHeader drawer must link Settings');
  assert.match(mobileHeader, /href=["']\/admin\/accounts["']/, 'MobileHeader drawer must link Account Management for developer');
  assert.match(mobileHeader, /href=["']\/admin\/locations["']/, 'MobileHeader drawer must link Location Management for developer');
  assert.match(mobileHeader, /href=["']\/admin\/backups["']/, 'MobileHeader drawer must link DB Backups for developer');
  assert.doesNotMatch(mobileHeader, /cms-open-role-switcher/, 'MobileHeader must not dispatch removed role-switcher modal event');
});

test('Settings, Users, CrimeGPT, and Accounts pages avoid mobile clipping and horizontal tab cutoffs', () => {
  const settingsPage = read('src', 'app', 'settings', 'page.tsx');
  assert.match(
    settingsPage,
    /Primary Navigation Tabs[\s\S]{0,160}flex-wrap/,
    'Settings primary tabs must wrap cleanly on mobile viewports'
  );

  const usersPage = read('src', 'app', 'users', 'page.tsx');
  assert.match(
    usersPage,
    /flex-col sm:flex-row/,
    'Users directory cards must stack actions below officer metadata on narrow phones'
  );

  const crimeGptPage = read('src', 'app', 'admin', 'crimegpt', 'page.tsx');
  assert.match(crimeGptPage, /100dvh/, 'CrimeGPT workspace must fit mobile dynamic viewport height cleanly');
  assert.match(crimeGptPage, /sm:mr-16/, 'CrimeGPT composer must keep desktop mr-16 while giving mobile full width');

  const accountsPage = read('src', 'app', 'admin', 'accounts', 'page.tsx');
  assert.match(accountsPage, /flex-wrap[\s\S]{0,400}Role Guide/, 'Admin accounts tabs must wrap cleanly on mobile');
  assert.match(accountsPage, /md:hidden/, 'Admin accounts directory must render mobile cards below md');
});

test('Acts & Sections and FIR Register default to card/list view on mobile and fix duplicate keys', () => {
  const actsPage = read('src', 'app', 'acts-sections', 'page.tsx');
  assert.match(actsPage, /window\.innerWidth\s*<\s*768[\s\S]{0,80}setViewMode\(["']CARDS["']\)/, 'Acts & Sections must default to CARDS on mobile');
  assert.doesNotMatch(actsPage, /key=\{sec\.sectionNumber\}/, 'Acts & Sections must use unique composite keys for section items');

  const firPage = read('src', 'app', 'fir', 'page.tsx');
  assert.match(firPage, /window\.innerWidth\s*<\s*768[\s\S]{0,80}setViewMode\(["']list["']\)/, 'FIR Register must default to list view on mobile');
});

test('TADA, Complaint Register, and NCR Register wrap headers and tabs cleanly on mobile', () => {
  const tadaPage = read('src', 'app', 'tada', 'page.tsx');
  assert.match(
    tadaPage,
    /FORM 1[\s\S]{0,400}flex-col sm:flex-row/,
    'TA/DA Form 1 header must stack vertically on mobile so Print Form 1 does not collide with subtitle'
  );
  assert.doesNotMatch(tadaPage, /grid-cols-3 sm:flex/, 'TA/DA action bar should wrap rather than squeeze 3 buttons onto 390px');

  const complaintReg = read('src', 'app', 'complaints', 'register', 'page.tsx');
  assert.match(
    complaintReg,
    /flex-wrap items-center justify-between[\s\S]{0,700}Register Citizen Complaint/,
    'Complaint registration header must wrap cleanly on mobile instead of truncating title'
  );

  const ncrPage = read('src', 'app', 'registrations', 'ncr', 'new', 'page.tsx');
  assert.match(ncrPage, /tab\.shortTitle/, 'NCR step tabs must use shortTitle on narrow screens or wrap cleanly');
});
