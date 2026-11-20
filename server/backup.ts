import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getSetting, setSetting, type DB } from "./db";
import { today } from "./util";

const KEEP = 30;

export function backupDir(db: DB): string {
  return getSetting(db, "backup_dir") || join(homedir(), "Documents", "OzturkYedek");
}

export function runBackup(db: DB): { file: string } {
  const dir = backupDir(db);
  mkdirSync(dir, { recursive: true });
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const file = join(dir, `ozturk-${today()}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.db`);
  // VACUUM INTO produces a consistent, compact copy even while the app is writing.
  db.query("VACUUM INTO ?").run(file);
  setSetting(db, "last_backup_at", d.toISOString());
  setSetting(db, "last_backup_date", today());
  prune(dir);
  return { file };
}

export function listBackups(db: DB) {
  const dir = backupDir(db);
  try {
    return readdirSync(dir)
      .filter((f) => /^ozturk-.*\.db$/.test(f))
      .map((f) => ({ name: f, size: statSync(join(dir, f)).size }))
      .sort((a, b) => b.name.localeCompare(a.name));
  } catch {
    return [];
  }
}

function prune(dir: string) {
  const files = readdirSync(dir)
    .filter((f) => /^ozturk-.*\.db$/.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(KEEP)) rmSync(join(dir, f), { force: true });
}

/** Back up once per day: at start-up and then hourly checks. */
export function scheduleDailyBackup(db: DB, log: (m: string) => void) {
  const tick = () => {
    if (getSetting(db, "last_backup_date") === today()) return;
    try {
      const { file } = runBackup(db);
      log(`Yedek alındı: ${file}`);
    } catch (e) {
      log(`Yedek alınamadı: ${(e as Error).message}`);
    }
  };
  tick();
  return setInterval(tick, 60 * 60 * 1000);
}
