import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const VENV_PYTHON = path.join(BACKEND_DIR, '.venv', 'Scripts', 'python.exe');
const VITE_BIN = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');

console.log('[OptiAlign] Starting FastAPI backend on http://127.0.0.1:8000 ...');
const backend = spawn(
  VENV_PYTHON,
  ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'],
  { cwd: BACKEND_DIR, stdio: 'inherit' },
);

console.log('[OptiAlign] Starting Vite frontend on http://localhost:5173 ...');
const frontend = spawn(
  process.execPath,
  [VITE_BIN, '--host', 'localhost', '--port', '5173'],
  { cwd: ROOT_DIR, stdio: 'inherit' },
);

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

backend.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[OptiAlign] Backend exited with code ${code}`);
    frontend.kill();
    process.exit(code);
  }
});

frontend.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[OptiAlign] Frontend exited with code ${code}`);
    backend.kill();
    process.exit(code);
  }
});
