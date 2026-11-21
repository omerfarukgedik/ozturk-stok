import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createApp } from "./app";
import { scheduleDailyBackup } from "./backup";
import { importProductsCsv } from "./csv";
import { openDb } from "./db";
import { embeddedFiles, embeddedSeed } from "./embedded";
import pkg from "../package.json";

const VERSION = pkg.version;
const args = new Set(process.argv.slice(2));

// Compiled .exe: everything lives next to the executable. Dev: project root.
const compiled = !/^bun(\.exe)?$/i.test(basename(process.execPath));
const baseDir = compiled ? dirname(process.execPath) : resolve(import.meta.dir, "..");
const dataDir = resolve(process.env.OZTURK_DATA ?? join(baseDir, "data"));
mkdirSync(dataDir, { recursive: true });

const HTTP_PORT = Number(process.env.PORT ?? 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 3443);

const logFile = join(dataDir, "log.txt");
function log(msg: string) {
  const line = `[${new Date().toLocaleString("tr-TR")}] ${msg}`;
  try {
    console.log(line);
  } catch {}
  try {
    appendFileSync(logFile, line + "\n");
  } catch {}
}

// The Windows exe has no console window, so a start-up failure would otherwise be
// invisible: write it to data/log.txt and show it in a message box.
function fatal(msg: string): never {
  log(`HATA: ${msg}`);
  if (process.platform === "win32") {
    try {
      Bun.spawnSync(
        ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command",
          "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($env:OZ_MSG, 'Öztürk Stok', 'OK', 'Error') | Out-Null"],
        { env: { ...process.env, OZ_MSG: `Öztürk Stok açılamadı.\n\n${msg}\n\nAyrıntılar: ${logFile}` } },
      );
    } catch {}
  }
  process.exit(1);
}
process.on("uncaughtException", (e) => fatal(e instanceof Error ? e.stack ?? e.message : String(e)));
process.on("unhandledRejection", (e) => fatal(e instanceof Error ? e.stack ?? e.message : String(e)));

log(`Başlatılıyor (${VERSION}, ${process.platform} ${process.arch}, ${process.execPath})`);

// On Windows prefer Edge in app mode with its own profile, so --kiosk-printing
// (print receipts without the dialog) always applies.
const EDGE_PATHS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
function openBrowser(url: string) {
  const opts = { stdio: ["ignore", "ignore", "ignore"] as ["ignore", "ignore", "ignore"] };
  if (process.platform === "win32") {
    const edge = EDGE_PATHS.find(existsSync);
    try {
      if (!edge) throw new Error("Edge bulunamadı");
      Bun.spawn([edge, `--app=${url}`, "--kiosk-printing", `--user-data-dir=${join(dataDir, "edge-profile")}`, "--start-maximized"], opts);
      log(`Edge açıldı: ${edge}`);
    } catch (e) {
      log(`Edge açılamadı (${(e as Error).message}), varsayılan tarayıcı deneniyor`);
      try {
        Bun.spawn(["cmd", "/c", "start", "", url], opts);
      } catch (e2) {
        log(`Tarayıcı açılamadı: ${(e2 as Error).message}`);
      }
    }
  } else if (process.platform === "darwin") Bun.spawn(["open", url]);
}

// Second start (e.g. double-click on the desktop icon while running): just open the app.
async function alreadyRunning(): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${HTTP_PORT}/api/status`, { signal: AbortSignal.timeout(800) });
    return r.ok;
  } catch {
    return false;
  }
}

if (await alreadyRunning()) {
  if (!args.has("--no-open")) openBrowser(`http://localhost:${HTTP_PORT}`);
  process.exit(0);
}

const db = openDb(join(dataDir, "ozturk.db"));

// First run: load the starter product list if the table is empty.
const seedFile = [join(baseDir, "seed", "products.csv"), join(baseDir, "products.csv")].find(existsSync);
const count = (db.query("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n;
const seedText = seedFile ? readFileSync(seedFile, "utf8") : embeddedSeed;
if (count === 0 && seedText) {
  const r = importProductsCsv(db, seedText);
  log(`Başlangıç ürün listesi yüklendi: ${r.added} ürün`);
}
if (!(db.query("SELECT 1 FROM suppliers LIMIT 1").get())) {
  db.query("INSERT INTO suppliers(name, note) VALUES ('Akçalı', 'Sebze Hali, Kozan')").run();
}

const publicDir = [join(baseDir, "public"), join(baseDir, "web", "dist")].find((d) => existsSync(join(d, "index.html")));

const certDir = [join(baseDir, "certs"), join(dataDir, "certs")].find((d) => existsSync(join(d, "cert.pem")));
const ports = { http: HTTP_PORT, https: certDir ? HTTPS_PORT : undefined };

const { app } = createApp({ db, dataDir, baseDir, publicDir, embedded: embeddedFiles, ports, version: VERSION });

try {
  Bun.serve({ port: HTTP_PORT, hostname: "0.0.0.0", fetch: app.fetch, idleTimeout: 0 });
} catch (e) {
  fatal(`${HTTP_PORT} numaralı port açılamadı, başka bir program kullanıyor olabilir.\n${(e as Error).message}`);
}
log(`Öztürk Stok ${VERSION} çalışıyor: http://localhost:${HTTP_PORT}`);

if (certDir) {
  try {
    Bun.serve({
      port: HTTPS_PORT,
      hostname: "0.0.0.0",
      fetch: app.fetch,
      idleTimeout: 0,
      tls: { cert: Bun.file(join(certDir, "cert.pem")), key: Bun.file(join(certDir, "key.pem")) },
    });
    log(`Telefon için HTTPS: https://<bilgisayar-ip>:${HTTPS_PORT}`);
  } catch (e) {
    // The shop PC must keep working even if the phone (HTTPS) side fails.
    log(`HTTPS başlatılamadı: ${(e as Error).message}`);
  }
} else {
  log("certs/cert.pem bulunamadı: telefonda kamera ile okutma için HTTPS kurulumu gerekli (KURULUM.md).");
}
if (!publicDir && !Object.keys(embeddedFiles).length) log("Arayüz dosyaları (public/) bulunamadı. Geliştirme modunda `bun run dev:web` kullanın.");

scheduleDailyBackup(db, log);

if (compiled && !args.has("--no-open")) openBrowser(`http://localhost:${HTTP_PORT}`);

const shutdown = () => {
  try {
    db.close();
  } catch {}
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
