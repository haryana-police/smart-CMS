import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import cron, { ScheduledTask } from 'node-cron';

const execFileAsync = promisify(execFile);

export interface BackupFileInfo {
  name: string;
  size: number;
  createdAt: string;
}

export interface BackupSchedule {
  enabled: boolean;
  time: string; // "HH:MM" 24-hour format (IST)
  timezone: string;
}

const BACKUP_DIR = path.resolve(process.cwd(), process.env.BACKUP_DIR || 'backups');
const SCHEDULE_FILE = path.join(BACKUP_DIR, '.backup-schedule.json');
const GDRIVE_REMOTE = process.env.GDRIVE_RCLONE_REMOTE || ''; // e.g. "gdrive:smart-cms-backups"
const FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.sql\.gz$/;

let activeCronTask: ScheduledTask | null = null;
let isBackupRunning = false;
let isRestoreRunning = false;

function ensureBackupDir(): void {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

function getDatabaseUrl(): string {
  const url = process.env.POSTGRES_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error('POSTGRES_DATABASE_URL is not configured in environment.');
  }
  return url;
}

function resolvePgBinary(binName: 'pg_dump' | 'psql'): string {
  const ext = process.platform === 'win32' ? '.exe' : '';
  if (process.env.PG_BIN_DIR) {
    const custom = path.join(process.env.PG_BIN_DIR, `${binName}${ext}`);
    if (fs.existsSync(custom)) return custom;
  }
  if (process.platform === 'win32') {
    const pgBase = 'C:\\Program Files\\PostgreSQL';
    if (fs.existsSync(pgBase)) {
      const versions = fs
        .readdirSync(pgBase, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort((a, b) => Number(b) - Number(a));
      for (const ver of versions) {
        const candidate = path.join(pgBase, ver, 'bin', `${binName}${ext}`);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return binName;
}

/**
 * Validates a backup filename to prevent directory traversal attacks.
 */
export function resolveSafeBackupPath(filename: string): string {
  const base = path.basename(filename);
  if (base !== filename || !FILENAME_REGEX.test(base)) {
    throw new Error('Invalid backup filename.');
  }
  ensureBackupDir();
  const resolved = path.resolve(BACKUP_DIR, base);
  if (!resolved.startsWith(BACKUP_DIR + path.sep) && resolved !== BACKUP_DIR) {
    throw new Error('Invalid backup path.');
  }
  return resolved;
}

export function listBackups(): BackupFileInfo[] {
  ensureBackupDir();
  const entries = fs.readdirSync(BACKUP_DIR, { withFileTypes: true });
  const files: BackupFileInfo[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.sql.gz')) continue;
    const fullPath = path.join(BACKUP_DIR, entry.name);
    const stat = fs.statSync(fullPath);
    files.push({
      name: entry.name,
      size: stat.size,
      createdAt: stat.mtime.toISOString(),
    });
  }

  return files.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getLatestBackup(): BackupFileInfo | null {
  const backups = listBackups();
  return backups.length > 0 ? backups[0] : null;
}

async function uploadToGDrive(filePath: string): Promise<{ synced: boolean; message: string }> {
  if (!GDRIVE_REMOTE) {
    return {
      synced: false,
      message: 'Google Drive remote (GDRIVE_RCLONE_REMOTE) is not configured; saved locally.',
    };
  }
  try {
    await execFileAsync('rclone', ['copy', filePath, GDRIVE_REMOTE], { timeout: 120_000 });
    return { synced: true, message: 'Uploaded to Google Drive successfully.' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { synced: false, message: `Saved locally, but Google Drive upload failed: ${msg}` };
  }
}

export async function createBackup(): Promise<{
  file: BackupFileInfo;
  gdriveSynced: boolean;
  gdriveMessage: string;
}> {
  if (isBackupRunning || isRestoreRunning) {
    throw new Error('Another backup or restore operation is already in progress.');
  }
  isBackupRunning = true;
  try {
    ensureBackupDir();
    const dbUrl = getDatabaseUrl();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `app-backup-${timestamp}.sql.gz`;
    const filePath = resolveSafeBackupPath(filename);

    await new Promise<void>((resolve, reject) => {
      const pgDumpBin = resolvePgBinary('pg_dump');
      const pgDump = spawn(pgDumpBin, ['--clean', '--if-exists', '--no-owner', '--no-privileges', dbUrl], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const gzip = zlib.createGzip({ level: 9 });
      const outStream = fs.createWriteStream(filePath);
      let stderr = '';

      pgDump.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      pgDump.on('error', (err) => {
        outStream.destroy();
        reject(new Error(`Failed to start pg_dump: ${err.message}`));
      });

      outStream.on('error', (err) => {
        reject(new Error(`Failed to write backup file: ${err.message}`));
      });

      pgDump.on('close', (code) => {
        if (code !== 0) {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          reject(new Error(`pg_dump exited with code ${code}: ${stderr.trim()}`));
        }
      });

      outStream.on('finish', () => {
        resolve();
      });

      pgDump.stdout.pipe(gzip).pipe(outStream);
    });

    const stat = fs.statSync(filePath);
    const fileInfo: BackupFileInfo = {
      name: filename,
      size: stat.size,
      createdAt: stat.mtime.toISOString(),
    };

    const gdrive = await uploadToGDrive(filePath);
    return {
      file: fileInfo,
      gdriveSynced: gdrive.synced,
      gdriveMessage: gdrive.message,
    };
  } finally {
    isBackupRunning = false;
  }
}

export async function pullLatestFromGDrive(): Promise<{
  file: BackupFileInfo;
  message: string;
}> {
  if (!GDRIVE_REMOTE) {
    throw new Error('Google Drive sync is not configured (set GDRIVE_RCLONE_REMOTE in .env).');
  }
  ensureBackupDir();

  const { stdout } = await execFileAsync('rclone', ['lsf', '--files-only', GDRIVE_REMOTE], {
    timeout: 60_000,
  });

  const remoteFiles = stdout
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter((f) => FILENAME_REGEX.test(f))
    .sort()
    .reverse();

  if (remoteFiles.length === 0) {
    throw new Error('No .sql.gz backup files found in Google Drive folder.');
  }

  const latestRemote = remoteFiles[0];
  const localPath = resolveSafeBackupPath(latestRemote);

  await execFileAsync('rclone', ['copyto', `${GDRIVE_REMOTE}/${latestRemote}`, localPath], {
    timeout: 120_000,
  });

  const stat = fs.statSync(localPath);
  return {
    file: {
      name: latestRemote,
      size: stat.size,
      createdAt: stat.mtime.toISOString(),
    },
    message: `Pulled ${latestRemote} from Google Drive.`,
  };
}

export async function restoreBackup(filename: string): Promise<void> {
  if (isBackupRunning || isRestoreRunning) {
    throw new Error('Another backup or restore operation is already in progress.');
  }
  isRestoreRunning = true;
  try {
    const filePath = resolveSafeBackupPath(filename);
    if (!fs.existsSync(filePath)) {
      throw new Error('Backup file not found.');
    }

    const dbUrl = getDatabaseUrl();

    await new Promise<void>((resolve, reject) => {
      const readStream = fs.createReadStream(filePath);
      const gunzip = zlib.createGunzip();
      const psqlBin = resolvePgBinary('psql');
      const psql = spawn(psqlBin, ['--single-transaction', '-v', 'ON_ERROR_STOP=1', dbUrl], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stderr = '';
      psql.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      gunzip.on('error', (err) => {
        psql.kill();
        reject(new Error(`Failed to decompress backup: ${err.message}`));
      });

      psql.on('error', (err) => {
        reject(new Error(`Failed to start psql: ${err.message}`));
      });

      psql.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Database restore failed (code ${code}): ${stderr.trim()}`));
        } else {
          resolve();
        }
      });

      readStream.pipe(gunzip).pipe(psql.stdin);
    });

    // Re-initialize cron schedule after restore
    applyCronSchedule(getSchedule());
  } finally {
    isRestoreRunning = false;
  }
}

export function deleteBackup(filename: string): void {
  const filePath = resolveSafeBackupPath(filename);
  if (!fs.existsSync(filePath)) {
    throw new Error('Backup file not found.');
  }
  fs.unlinkSync(filePath);
}

export function getSchedule(): BackupSchedule {
  ensureBackupDir();
  if (!fs.existsSync(SCHEDULE_FILE)) {
    return { enabled: false, time: '01:00', timezone: 'Asia/Kolkata' };
  }
  try {
    const raw = fs.readFileSync(SCHEDULE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      time: typeof parsed.time === 'string' && /^\d{2}:\d{2}$/.test(parsed.time) ? parsed.time : '01:00',
      timezone: 'Asia/Kolkata',
    };
  } catch {
    return { enabled: false, time: '01:00', timezone: 'Asia/Kolkata' };
  }
}

function applyCronSchedule(schedule: BackupSchedule): void {
  if (activeCronTask) {
    activeCronTask.stop();
    activeCronTask = null;
  }

  if (!schedule.enabled) return;

  const [hourStr, minStr] = schedule.time.split(':');
  const hour = Number(hourStr);
  const minute = Number(minStr);
  if (Number.isNaN(hour) || Number.isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error('Invalid time format. Expected HH:MM (24-hour).');
  }

  const expr = `${minute} ${hour} * * *`;
  activeCronTask = cron.schedule(
    expr,
    async () => {
      try {
        console.log(`[BackupCron] Running scheduled daily backup at ${schedule.time} IST...`);
        await createBackup();
        console.log('[BackupCron] Scheduled daily backup completed.');
      } catch (err) {
        console.error('[BackupCron] Scheduled daily backup failed:', err);
      }
    },
    { timezone: 'Asia/Kolkata' }
  );
}

export function setSchedule(enabled: boolean, time: string): BackupSchedule {
  if (!/^\d{2}:\d{2}$/.test(time)) {
    throw new Error('Invalid time format. Use HH:MM (24-hour).');
  }
  const [h, m] = time.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error('Time must be between 00:00 and 23:59.');
  }

  ensureBackupDir();
  const next: BackupSchedule = { enabled, time, timezone: 'Asia/Kolkata' };
  fs.writeFileSync(SCHEDULE_FILE, JSON.stringify(next, null, 2), 'utf-8');
  applyCronSchedule(next);
  return next;
}

// Initialize saved cron schedule on server startup
try {
  const saved = getSchedule();
  if (saved.enabled) {
    applyCronSchedule(saved);
  }
} catch {
  // Ignore startup init errors
}
