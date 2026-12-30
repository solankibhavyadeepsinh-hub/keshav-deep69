import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const VENV_PYTHON = path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe');
const VITE_BIN = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
const DIST_INDEX = path.join(ROOT_DIR, 'dist', 'index.html');

const FRONTEND_URL = 'http://localhost:5173';
const BACKEND_HEALTH_URL = 'http://127.0.0.1:8000/api/v1/health';

function probeHttp(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.setTimeout(1200, () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function waitUntilReady(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probeHttp(url)) return true;
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
  }
}

async function main() {
  const children = [];
  const backendUp = await probeHttp(BACKEND_HEALTH_URL);
  if (!backendUp) {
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
  } else {
    console.log('[OptiAlign] FastAPI backend already running on http://127.0.0.1:8000');
  }

  const frontendUp = await probeHttp(FRONTEND_URL);
  if (!frontendUp) {
    if (!fs.existsSync(VITE_BIN)) {
      console.error(`[OptiAlign] Missing Vite binary: ${VITE_BIN}. Run npm install first.`);
      process.exit(1);
    }
    const usePreview = fs.existsSync(DIST_INDEX);
    const viteArgs = usePreview
      ? [VITE_BIN, 'preview', '--host', 'localhost', '--port', '5173', '--strictPort']
      : [VITE_BIN, '--host', 'localhost', '--port', '5173', '--strictPort'];
    console.log(
      `[OptiAlign] Starting ${usePreview ? 'production preview' : 'Vite dev'} server on ${FRONTEND_URL} ...`,
    );
    children.push(spawn(process.execPath, viteArgs, { cwd: ROOT_DIR, stdio: 'inherit' }));
  } else {
    console.log(`[OptiAlign] Frontend already running on ${FRONTEND_URL}`);
  }

  const okBe = await waitUntilReady(BACKEND_HEALTH_URL, 20000);
  const okFe = await waitUntilReady(FRONTEND_URL, 20000);
  if (!okBe || !okFe) {
    console.error(
      `[OptiAlign] Startup check failed (backend=${okBe}, frontend=${okFe}).`,
    );
    for (const c of children) c.kill();
    process.exit(1);
  }

  console.log(`[OptiAlign] Ready. Opening ${FRONTEND_URL} ...`);
  openBrowser(FRONTEND_URL);

  if (children.length === 0) {
    process.exit(0);
  }

  const shutdown = () => {
    for (const c of children) c.kill();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  for (const child of children) {
    child.on('exit', (code) => {
      if (code !== null && code !== 0) {
        for (const other of children) {
          if (other !== child) other.kill();
        }
        process.exit(code);
      }
    });
  }
}

void main();
