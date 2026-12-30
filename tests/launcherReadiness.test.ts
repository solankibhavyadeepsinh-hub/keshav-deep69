import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  classifyBackendHealth,
  classifyFrontendResponse,
  EXPECTED_APP_VERSION,
  isDistFresh,
} from '../scripts/launch-optialign.mjs';

describe('OptiAlign v1.0.2 Launcher Readiness Checks', () => {
  it('rejects HTTP 404, non-JSON, unrelated services, degraded DB, and version mismatches', () => {
    assert.equal(EXPECTED_APP_VERSION, '1.0.2');
    assert.equal(
      classifyBackendHealth({ ok: true, statusCode: 404, body: '{"detail":"Not Found"}' }).state,
      'occupied',
    );
    assert.equal(
      classifyBackendHealth({ ok: true, statusCode: 200, body: 'hello world' }).state,
      'occupied',
    );
    assert.equal(
      classifyBackendHealth({ ok: true, statusCode: 200, body: '{"status":"ok","dbOk":true}' }).state,
      'occupied',
    );
    assert.equal(
      classifyBackendHealth({
        ok: true,
        statusCode: 200,
        body: JSON.stringify({
          status: 'degraded',
          dbOk: false,
          version: EXPECTED_APP_VERSION,
          dataSource: 'synthetic_only',
        }),
      }).state,
      'degraded',
    );
    assert.equal(
      classifyBackendHealth({
        ok: true,
        statusCode: 200,
        body: JSON.stringify({
          status: 'ok',
          dbOk: true,
          version: '0.8.0-phase8',
          dataSource: 'synthetic_only',
        }),
      }).state,
      'version-mismatch',
    );
    assert.equal(
      classifyBackendHealth({
        ok: true,
        statusCode: 200,
        body: JSON.stringify({
          status: 'ok',
          dbOk: true,
          version: EXPECTED_APP_VERSION,
          dataSource: 'synthetic_only',
        }),
      }).state,
      'ready',
    );
  });

  it('rejects HTTP 404 and unrelated HTML on frontend port', () => {
    assert.equal(
      classifyFrontendResponse({ ok: true, statusCode: 404, body: '<title>OptiAlign</title>' }).state,
      'occupied',
    );
    assert.equal(
      classifyFrontendResponse({ ok: true, statusCode: 200, body: '<title>Other App</title>' }).state,
      'occupied',
    );
    assert.equal(
      classifyFrontendResponse({
        ok: true,
        statusCode: 200,
        body: '<html><head><title>OptiAlign — Optical Axis Alignment Research Workspace</title></head></html>',
      }).state,
      'ready',
    );
  });

  it('detects stale dist/ builds relative to src/', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'optialign-dist-check-'));
    try {
      fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'dist'), { recursive: true });
      const distIdx = path.join(tmp, 'dist', 'index.html');
      const srcFile = path.join(tmp, 'src', 'app.ts');
      fs.writeFileSync(distIdx, '<html></html>');
      fs.writeFileSync(srcFile, 'export {};');
      const oldSec = Math.floor(Date.now() / 1000) - 120;
      const newSec = oldSec + 60;
      fs.utimesSync(distIdx, oldSec, oldSec);
      fs.utimesSync(srcFile, newSec, newSec);
      assert.equal(isDistFresh(tmp), false);
      fs.utimesSync(distIdx, newSec + 10, newSec + 10);
      assert.equal(isDistFresh(tmp), true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
