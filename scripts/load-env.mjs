// Minimal .env loader for standalone Node scripts.
// Next.js loads .env.local automatically; plain `node` scripts do not, so
// Prisma reports "Environment variable not found: POSTGRES_DATABASE_URL".
// Loads .env then .env.local (later wins), without touching already-set vars.
import fs from 'node:fs';
import path from 'node:path';

export function loadEnv(rootDir) {
  for (const file of ['.env', '.env.local']) {
    const full = path.join(rootDir, file);
    if (!fs.existsSync(full)) continue;
    for (const rawLine of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}
