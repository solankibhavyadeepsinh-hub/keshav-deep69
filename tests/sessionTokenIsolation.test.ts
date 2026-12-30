import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getAuthToken,
  getMeApi,
  loginApi,
  logoutApi,
  resetAuthClientStateForTesting,
  setAuthToken,
  setTokenStorageForTesting,
  setUnauthorizedHandler,
  setupFirstOperatorApi,
  type TokenStorageLike,
} from '../src/api/optialignApi.ts';
import {
  performLogoutFlow,
  SessionEpochGuard,
} from '../src/utils/storageIsolation.ts';

function makeMockTokenStorage(): TokenStorageLike & { peek: () => string | null } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    peek: () => map.get('optialign.phase7.session_token') ?? null,
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('OptiAlign Phase 11D Session Token Isolation', () => {
  const originalFetch = globalThis.fetch;
  let tokenStorage: ReturnType<typeof makeMockTokenStorage>;

  beforeEach(() => {
    resetAuthClientStateForTesting();
    tokenStorage = makeMockTokenStorage();
    setTokenStorageForTesting(tokenStorage);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetAuthClientStateForTesting();
  });

  it('prevents a stale loginApi response from overwriting a newer session token', async () => {
    const deferredLoginA = createDeferred<Response>();
    const deferredLoginB = createDeferred<Response>();
    let callIdx = 0;

    globalThis.fetch = (async () => {
      callIdx += 1;
      return callIdx === 1 ? deferredLoginA.promise : deferredLoginB.promise;
    }) as typeof fetch;

    const pA = loginApi({ username: 'user.a', password: 'Password!1' });
    const pB = loginApi({ username: 'user.b', password: 'Password!2' });

    deferredLoginB.resolve(
      jsonResponse({
        user: {
          id: 'USR-B',
          username: 'user.b',
          displayName: 'User B',
          role: 'reviewer',
          isActive: true,
          createdAt: '2026-12-30T00:00:00Z',
          lastLoginAt: null,
        },
        accessToken: 'token-B',
        expiresAtIso: '2026-12-31T00:00:00Z',
        tokenType: 'bearer',
      }),
    );
    await pB;
    assert.equal(getAuthToken(), 'token-B');
    assert.equal(tokenStorage.peek(), 'token-B');

    // Late resolution of earlier login must NOT overwrite token-B
    deferredLoginA.resolve(
      jsonResponse({
        user: {
          id: 'USR-A',
          username: 'user.a',
          displayName: 'User A',
          role: 'operator',
          isActive: true,
          createdAt: '2026-12-30T00:00:00Z',
          lastLoginAt: null,
        },
        accessToken: 'token-A',
        expiresAtIso: '2026-12-31T00:00:00Z',
        tokenType: 'bearer',
      }),
    );
    await pA;

    assert.equal(getAuthToken(), 'token-B');
    assert.equal(tokenStorage.peek(), 'token-B');
  });

  it('prevents a stale setupFirstOperatorApi response from overwriting a newer session or logged-out state', async () => {
    const deferredSetup = createDeferred<Response>();

    globalThis.fetch = (async () => deferredSetup.promise) as typeof fetch;

    const pSetup = setupFirstOperatorApi({
      username: 'first.op',
      displayName: 'First Op',
      password: 'Password!1',
    });

    // User cancels / switches to a newer session token before setup response returns
    setAuthToken('newer-session-token');
    assert.equal(getAuthToken(), 'newer-session-token');

    deferredSetup.resolve(
      jsonResponse(
        {
          user: {
            id: 'USR-SETUP',
            username: 'first.op',
            displayName: 'First Op',
            role: 'operator',
            isActive: true,
            createdAt: '2026-12-30T00:00:00Z',
            lastLoginAt: null,
          },
          accessToken: 'stale-setup-token',
          expiresAtIso: '2026-12-31T00:00:00Z',
          tokenType: 'bearer',
        },
        201,
      ),
    );
    await pSetup;

    assert.equal(getAuthToken(), 'newer-session-token');
    assert.equal(tokenStorage.peek(), 'newer-session-token');
  });

  it('prevents a stale logoutApi completion or failure from clearing a newer session token', async () => {
    setAuthToken('token-A');
    const deferredLogout = createDeferred<Response>();
    const authHeadersSeen: string[] = [];

    globalThis.fetch = (async (_input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization) {
        authHeadersSeen.push(headers.Authorization);
      }
      if (String(_input).includes('/auth/logout')) {
        return deferredLogout.promise;
      }
      return jsonResponse({
        user: {
          id: 'USR-B',
          username: 'user.b',
          displayName: 'User B',
          role: 'operator',
          isActive: true,
          createdAt: '2026-12-30T00:00:00Z',
          lastLoginAt: null,
        },
        accessToken: 'token-B',
        expiresAtIso: '2026-12-31T00:00:00Z',
        tokenType: 'bearer',
      });
    }) as typeof fetch;

    const pLogout = logoutApi();
    assert.equal(authHeadersSeen[0], 'Bearer token-A');

    // Newer login completes while slow logout HTTP call is still pending
    await loginApi({ username: 'user.b', password: 'Password!2' });
    assert.equal(getAuthToken(), 'token-B');
    assert.equal(tokenStorage.peek(), 'token-B');

    // Even if logout fails (500 / network reject), token-B MUST remain untouched
    deferredLogout.reject(new Error('Network timeout during stale logout'));
    await assert.rejects(pLogout, /Network timeout/);

    assert.equal(getAuthToken(), 'token-B');
    assert.equal(tokenStorage.peek(), 'token-B');
  });

  it('preserves failed-logout token and protected state cleanup when no newer session started', async () => {
    setAuthToken('token-fail-logout');
    assert.equal(tokenStorage.peek(), 'token-fail-logout');

    globalThis.fetch = (async () => {
      throw new Error('503 Backend Unreachable');
    }) as typeof fetch;

    const guard = new SessionEpochGuard();
    guard.beginTransition('USR-A');

    let cleanedProtectedState = false;
    await performLogoutFlow(guard, logoutApi, (stillOnLogoutEpoch) => {
      if (stillOnLogoutEpoch) {
        cleanedProtectedState = true;
      }
    });

    assert.equal(cleanedProtectedState, true);
    assert.equal(getAuthToken(), null);
    assert.equal(tokenStorage.peek(), null);
  });

  it('blocks stale 401 responses from clearing a newer token or firing unauthorized cleanup', async () => {
    setAuthToken('token-A');
    let unauthorizedCalls = 0;
    setUnauthorizedHandler(() => {
      unauthorizedCalls += 1;
    });

    const deferredMe = createDeferred<Response>();
    globalThis.fetch = (async (input) => {
      if (String(input).includes('/auth/me')) {
        return deferredMe.promise;
      }
      return jsonResponse({
        user: {
          id: 'USR-B',
          username: 'user.b',
          displayName: 'User B',
          role: 'operator',
          isActive: true,
          createdAt: '2026-12-30T00:00:00Z',
          lastLoginAt: null,
        },
        accessToken: 'token-B',
        expiresAtIso: '2026-12-31T00:00:00Z',
        tokenType: 'bearer',
      });
    }) as typeof fetch;

    const pStaleMe = getMeApi();

    // User switches to session B before stale /auth/me responds
    await loginApi({ username: 'user.b', password: 'Password!2' });
    assert.equal(getAuthToken(), 'token-B');

    // Old token-A request returns 401 -> must NOT clear token-B or fire unauthorizedHandler
    deferredMe.resolve(jsonResponse({ detail: 'Session expired' }, 401));
    await assert.rejects(pStaleMe, /Session expired/);

    assert.equal(unauthorizedCalls, 0);
    assert.equal(getAuthToken(), 'token-B');
    assert.equal(tokenStorage.peek(), 'token-B');

    // Active token-B returning 401 DOES clear token-B and invoke unauthorizedHandler once
    globalThis.fetch = (async () =>
      jsonResponse({ detail: 'Active session expired' }, 401)) as typeof fetch;

    await assert.rejects(getMeApi(), /Active session expired/);
    assert.equal(unauthorizedCalls, 1);
    assert.equal(getAuthToken(), null);
    assert.equal(tokenStorage.peek(), null);
  });
});
