// Generate the value for CMS_DEVELOPER_ADMIN_PASSWORD_HASH.
//
//   node scripts/hash-developer-password.mjs '<password>'
//
// Output format is the same salt:hex pair the User table stores (`hashPin` in
// src/services/accountMasterService.ts): 32 hex salt characters, then the
// 64-byte scrypt hash as 128 hex characters. Put the output in the deployment
// environment (deploy/deploy.env or the host .env) and sign in with DEV-ADMIN
// and the original password — the plaintext never has to live in git.
import { randomBytes, scryptSync } from "node:crypto";

const pin = process.argv[2];
if (!pin) {
  console.error("Usage: node scripts/hash-developer-password.mjs '<password>'");
  process.exit(1);
}

const salt = randomBytes(16).toString("hex");
console.log(`${salt}:${scryptSync(pin, salt, 64).toString("hex")}`);
