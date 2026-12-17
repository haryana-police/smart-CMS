// DEV-ADMIN can sign in with either the plaintext password or its scrypt hash.
// The hash form lets a deployment keep the plaintext out of git while still
// signing in with the original password on the VM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');

function loadServerSession() {
  const modules = new Map();
  function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute);
    const exports = {};
    modules.set(absolute, exports);
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText,
      {
        exports, console, process, Buffer, URL, Request, Response, Date, Intl, Map, Set, globalThis,
        require(name) {
          if (name === '@/lib/prisma') return { prisma: { user: { findUnique: async () => null } } };
          if (name.startsWith('@/')) {
            const base = 'src/' + name.slice(2);
            return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '/index.ts');
          }
          if (name.startsWith('.')) {
            const base = path.resolve(path.dirname(absolute), name);
            return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '.js');
          }
          return require(name);
        },
      },
    );
    return exports;
  }
  return load('src/lib/serverSession.ts');
}

function hashFor(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

test('DEV-ADMIN signs in with the hashed password and refuses a wrong pin', async () => {
  const session = loadServerSession();
  const pin = 'Vm#Admin123';
  const saved = {
    hash: process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH,
    plain: process.env.CMS_DEVELOPER_ADMIN_PASSWORD,
  };
  try {
    delete process.env.CMS_DEVELOPER_ADMIN_PASSWORD;
    process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH = hashFor(pin);

    const signedIn = await session.validLogin('DEV-ADMIN', pin);
    assert.equal(signedIn?.id, 'cms_developer_admin');
    assert.equal(signedIn?.role, 'SUPER_ADMIN');
    assert.equal(await session.validLogin('DEV-ADMIN', 'wrong-pin'), null);
    assert.equal(await session.validLogin('DEV-ADMIN', ''), null);

    // A malformed hash fails closed even when a plaintext password is configured.
    process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH = 'not-a-valid-hash';
    process.env.CMS_DEVELOPER_ADMIN_PASSWORD = pin;
    assert.equal(await session.validLogin('DEV-ADMIN', pin), null);

    // Without a hash the plaintext env still works (local development).
    delete process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH;
    assert.equal((await session.validLogin('DEV-ADMIN', pin))?.id, 'cms_developer_admin');
    assert.equal(await session.validLogin('DEV-ADMIN', 'wrong-pin'), null);

    // No configured credential at all keeps DEV-ADMIN closed.
    delete process.env.CMS_DEVELOPER_ADMIN_PASSWORD;
    assert.equal(await session.validLogin('DEV-ADMIN', pin), null);
  } finally {
    if (saved.hash === undefined) delete process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH;
    else process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH = saved.hash;
    if (saved.plain === undefined) delete process.env.CMS_DEVELOPER_ADMIN_PASSWORD;
    else process.env.CMS_DEVELOPER_ADMIN_PASSWORD = saved.plain;
  }
});
