import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const VENV_PYTHON = path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe');
const VITE_BIN = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
const DIST_INDEX = path.join(ROOT_DIR, 'dist', 'index.html');

export const EXPECTED_APP_VERSION = '1.0.2';
const FRONTEND_URL = 'http://localhost:5173';
const BACKEND_HEALTH_URL = 'http://127.0.0.1:8000/api/v1/health';

function httpGetRaw(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          ok: true,
          statusCode: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, body: '', error: 'timeout' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, statusCode: 0, body: '', error: err.message });
    });
  });
}

export function classifyBackendHealth(res, expectedVersion = EXPECTED_APP_VERSION) {
  if (!res.ok) return { state: 'down', reason: res.error || 'unreachable' };
  if (res.statusCode !== 200) {
    return { state: 'occupied', reason: `unexpected HTTP ${res.statusCode} on /api/v1/health` };
  }
  let payload;
  try {
    payload = JSON.parse(res.body);
  } catch {
    return { state: 'occupied', reason: 'non-JSON response on /api/v1/health' };
  }
  if (!payload || typeof payload !== 'object' || payload.dataSource !== 'synthetic_only') {
    return { state: 'occupied', reason: 'unrelated service responded on port 8000' };
  }
  if (payload.status !== 'ok' || payload.dbOk !== true) {
    return {
      state: 'degraded',
      reason: `OptiAlign backend reported status=${String(payload.status)} dbOk=${String(payload.dbOk)}`,
    };
  }
  if (payload.version !== expectedVersion) {
    return {
      state: 'version-mismatch',
      reason: `running backend version ${String(payload.version)} != expected ${expectedVersion}`,
    };
  }
  return { state: 'ready', reason: `OptiAlign API v${expectedVersion} healthy` };
}

export function classifyFrontendResponse(res) {
  if (!res.ok) return { state: 'down', reason: res.error || 'unreachable' };
  if (res.statusCode !== 200) {
    return { state: 'occupied', reason: `unexpected HTTP ${res.statusCode} on ${FRONTEND_URL}` };
  }
  if (!/<title>\s*OptiAlign\b/i.test(res.body)) {
    return { state: 'occupied', reason: 'unrelated application responded on port 5173' };
  }
  return { state: 'ready', reason: 'OptiAlign frontend verified' };
}

function getLatestMtimeMs(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let maxMs = 0;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'dist-demo') continue;
    const childMs = getLatestMtimeMs(path.join(targetPath, entry.name));
    if (childMs > maxMs) maxMs = childMs;
  }
  return maxMs;
}

export function isDistFresh(rootDir = ROOT_DIR) {
  const distIndex = path.join(rootDir, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) return false;
  const distMs = fs.statSync(distIndex).mtimeMs;
  const sourceTargets = ['src', 'index.html', 'package.json', 'vite.config.ts'];
  for (const rel of sourceTargets) {
    const srcMs = getLatestMtimeMs(path.join(rootDir, rel));
    if (srcMs > distMs + 1000) return false;
  }
  return true;
}

async function probeBackend() {
  return classifyBackendHealth(await httpGetRaw(BACKEND_HEALTH_URL));
}

async function probeFrontend() {
  return classifyFrontendResponse(await httpGetRaw(FRONTEND_URL));
}

async function waitUntilReady(probeFn, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let last = { state: 'down', reason: 'not checked' };
  while (Date.now() < deadline) {
    last = await probeFn();
    if (last.state === 'ready') return last;
    if (last.state === 'occupied' || last.state === 'version-mismatch' || last.state === 'degraded') {
      console.error(`[OptiAlign] ${label} check failed: ${last.reason}`);
      return last;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  console.error(`[OptiAlign] ${label} timed out: ${last.reason}`);
  return last;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
  }
}

async function main() {
  const children = [];
  const stopOwnedChildren = () => {
    for (const c of children) {
      if (!c.killed) c.kill();
    }
  };

  const beProbe = await probeBackend();
  if (beProbe.state === 'ready') {
    console.log(`[OptiAlign] Verified running backend: ${beProbe.reason}`);
  } else if (beProbe.state !== 'down') {
    console.error(`[OptiAlign] Port 8000 cannot be reused (${beProbe.state}: ${beProbe.reason}).`);
    console.error('[OptiAlign] Stop the existing process manually and retry. No external process was terminated.');
    process.exit(1);
  } else {
    if (!fs.existsSync(VENV_PYTHON)) {
      console.error(`[OptiAlign] Missing Python venv: ${VENV_PYTHON}`);
      process.exit(1);
    }
    console.log('[OptiAlign] Starting FastAPI SQLite backend on http://127.0.0.1:8000 ...');
    children.push(
      spawn(
        VENV_PYTHON,
        ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'],
        { cwd: BACKEND_DIR, stdio: 'inherit' },
      ),
    );
  }

  const distFresh = isDistFresh(ROOT_DIR);
  const feProbe = await probeFrontend();
  if (feProbe.state === 'ready') {
    if (fs.existsSync(DIST_INDEX) && !distFresh) {
      console.error('[OptiAlign] Running frontend detected, but dist/ build is stale relative to src/.');
      console.error('[OptiAlign] Stop the running server, run "npm run build", then relaunch.');
      stopOwnedChildren();
      process.exit(1);
    }
    console.log(`[OptiAlign] Verified running frontend: ${feProbe.reason}`);
  } else if (feProbe.state !== 'down') {
    console.error(`[OptiAlign] Port 5173 cannot be reused (${feProbe.state}: ${feProbe.reason}).`);
    console.error('[OptiAlign] Stop the existing process manually and retry. No external process was terminated.');
    stopOwnedChildren();
    process.exit(1);
  } else {
    if (!fs.existsSync(VITE_BIN)) {
      console.error(`[OptiAlign] Missing Vite binary: ${VITE_BIN}. Run npm install first.`);
      stopOwnedChildren();
      process.exit(1);
    }
    if (fs.existsSync(DIST_INDEX) && !distFresh) {
      console.warn('[OptiAlign] Warning: dist/ is older than source files; starting Vite dev server instead of stale dist/.');
      console.warn('[OptiAlign] Run "npm run build" to refresh the production preview bundle.');
    }
    const usePreview = fs.existsSync(DIST_INDEX) && distFresh;
    const viteArgs = usePreview
      ? [VITE_BIN, 'preview', '--host', 'localhost', '--port', '5173', '--strictPort']
      : [VITE_BIN, '--host', 'localhost', '--port', '5173', '--strictPort'];
    console.log(
      `[OptiAlign] Starting ${usePreview ? 'production preview' : 'Vite dev'} server on ${FRONTEND_URL} ...`,
    );
    children.push(spawn(process.execPath, viteArgs, { cwd: ROOT_DIR, stdio: 'inherit' }));
  }

  const okBe = await waitUntilReady(probeBackend, 'Backend', 20000);
  const okFe = await waitUntilReady(probeFrontend, 'Frontend', 20000);
  if (okBe.state !== 'ready' || okFe.state !== 'ready') {
    console.error(
      `[OptiAlign] Startup check failed (backend=${okBe.state}, frontend=${okFe.state}).`,
    );
    stopOwnedChildren();
    process.exit(1);
  }

  console.log(`[OptiAlign] Ready (v${EXPECTED_APP_VERSION}). Opening ${FRONTEND_URL} ...`);
  openBrowser(FRONTEND_URL);

  if (children.length === 0) {
    process.exit(0);
  }

  const shutdown = () => {
    stopOwnedChildren();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  for (const child of children) {
    child.on('exit', (code) => {
      if (code !== null && code !== 0) {
        stopOwnedChildren();
        process.exit(code);
      }
    });
  }
}

const isDirectEntry =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectEntry) {
  void main();
}
