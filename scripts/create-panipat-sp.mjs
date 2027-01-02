import crypto from "crypto";
import fs from "fs";
import path from "path";
import pg from "pg";

const { Client } = pg;

function loadEnvValue(key) {
  if (process.env[key]) return process.env[key].trim();
  for (const file of [".env.local", ".env"]) {
    const full = path.join(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const m = line.match(new RegExp(`^${key}=(.+)$`));
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function firstEnvValue(keys, fallback = "") {
  for (const key of keys) {
    const value = loadEnvValue(key);
    if (value) return value;
  }
  return fallback;
}

async function main() {
  const dbUrl = loadEnvValue("POSTGRES_DATABASE_URL");
  if (!dbUrl || !dbUrl.startsWith("postgres")) {
    throw new Error("POSTGRES_DATABASE_URL must be configured in .env or .env.local.");
  }

  const pno = firstEnvValue(["CMS_SP_PNO", "SP_PNO"], "SP-PANIPAT").trim().toUpperCase();
  const fullName = firstEnvValue(["CMS_SP_NAME", "SP_NAME"], "SP Panipat").trim();
  let passwordHash = firstEnvValue(["CMS_SP_PASSWORD_HASH", "SP_PASSWORD_HASH"], "").trim();
  if (!passwordHash) {
    const password = firstEnvValue(["CMS_SP_PASSWORD", "SP_PASSWORD"], "");
    if (!password || password.length < 8) {
      throw new Error(
        "Set CMS_SP_PASSWORD_HASH (preferred) or a min-8-char SP_PASSWORD before running."
      );
    }
    passwordHash = hashPassword(password);
  }
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(passwordHash)) {
    throw new Error(
      "SP password hash must be a scrypt salt:hash pair (32 hex salt + 128 hex hash)."
    );
  }

  const id = `usr_sp_${pno.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
  const client = new Client({ connectionString: dbUrl });

  await client.connect();
  try {
    const unitRes = await client.query(
      `SELECT id, name, district FROM "PoliceUnit" WHERE id = 'DST-PNP' LIMIT 1`
    );
    if (unitRes.rowCount === 0) {
      throw new Error("PoliceUnit 'DST-PNP' (Panipat District) not found.");
    }

    const res = await client.query(
      `INSERT INTO "User" (
        id, pno, "beltNumber", "fullName", rank, role, status,
        "mobileNumber", email, "passwordHash", "unitId", "authSource",
        "createdAt", "updatedAt"
      ) VALUES (
        $1, $2, NULL, $3, 'SP', 'SP_DISTRICT', 'ACTIVE',
        NULL, NULL, $4, 'DST-PNP', 'LOCAL',
        NOW(), NOW()
      )
      ON CONFLICT (pno) DO UPDATE SET
        "fullName" = EXCLUDED."fullName",
        rank = 'SP',
        role = 'SP_DISTRICT',
        status = 'ACTIVE',
        "mobileNumber" = NULL,
        "passwordHash" = EXCLUDED."passwordHash",
        "unitId" = 'DST-PNP',
        "authSource" = 'LOCAL',
        "updatedAt" = NOW()
      RETURNING id, pno, "fullName", rank, role, status, "authSource", "unitId"`,
      [id, pno, fullName, passwordHash]
    );

    console.log("Panipat SP user ready (password-only login):", res.rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
