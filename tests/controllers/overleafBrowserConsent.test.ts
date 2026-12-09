jest.mock('../../src/services/oauthServerService.js', () => ({
  getOAuthServer: jest.fn(), handleTokenRequest: jest.fn(), handleAuthenticateRequest: jest.fn(),
}));
jest.mock('../../src/services/cimdClientService.js', () => ({
  findOAuthClientIncludingCimd: jest.fn(), isCimdClientId: jest.fn(),
}));
jest.mock('../../src/services/betterAuthSession.js', () => ({
  resolveBetterAuthUser: jest.fn(),
}));
jest.mock('../../src/utils/userSession.js', () => ({
  getUserSessionVersion: jest.fn(() => 'session-v1'),
  resolveJwtUser: jest.fn(), resolveUserSession: jest.fn(),
}));
jest.mock('../../src/utils/frontendShell.js', () => ({
  injectOAuthConsentShell: jest.fn(),
}));
jest.mock('../../src/dao/index.js', () => ({
  getSystemConfigDao: () => ({ get: async () => ({
    install: { baseUrl: 'https://hub.example.invalid' },
    oauthServer: { allowedScopes: ['read', 'write', 'offline_access', 'admin'] },
  }) }),
  getGroupDao: jest.fn(), getServerDao: jest.fn(),
}));

import { continueOverleafAuthorization, postAuthorize, overleafConsentCsp } from '../../src/controllers/oauthServerController.js';
import { getOAuthServer } from '../../src/services/oauthServerService.js';
import { findOAuthClientIncludingCimd } from '../../src/services/cimdClientService.js';
import { resolveBetterAuthUser } from '../../src/services/betterAuthSession.js';
import { resolveJwtUser } from '../../src/utils/userSession.js';
import { getGroupDao, getServerDao } from '../../src/dao/index.js';
import { injectOAuthConsentShell } from '../../src/utils/frontendShell.js';

const hub = 'https://hub.example.invalid';
const upstream = 'https://overleaf.example.invalid';
const redirect = 'https://client.example.invalid/callback';
const resource = hub + '/mcp/overleaf';
const principal = { username: 'ol_' + 'a'.repeat(24), isAdmin: false, allowStdioInstall: false };
const params = { client_id: 'trusted-client', redirect_uri: redirect, response_type: 'code', scope: 'read write offline_access', state: 'test-state', resource, code_challenge: 'a'.repeat(43), code_challenge_method: 'S256' };
const makeResponse = () => {
  const headers: Record<string, string> = {};
  return {
    headers,
    setHeader: jest.fn((name: string, value: string) => { headers[name.toLowerCase()] = value; }),
    status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(), type: jest.fn().mockReturnThis(), redirect: jest.fn(),
  };
};
const request = (body: Record<string, unknown>, extras: Record<string, unknown> = {}) => ({
  body, query: {}, headers: { host: 'hub.example.invalid', origin: upstream },
  protocol: 'https', method: 'POST', url: '/oauth/overleaf/continue',
  originalUrl: '/oauth/overleaf/continue',
  get: jest.fn().mockReturnValue('hub.example.invalid'),
  header: (name: string) => name.toLowerCase() === 'origin' ? upstream : name.toLowerCase() === 'accept-language' ? 'fr' : undefined,
  ...extras,
});

describe('Overleaf browser consent callback', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(process.env, {
      OVERLEAF_AUTO_PROVISION_ENABLED: '1', PUBLIC_HUB_ORIGIN: hub, OVERLEAF_BASE_URL: upstream,
    });
    (getOAuthServer as jest.Mock).mockReturnValue({ authorize: jest.fn().mockResolvedValue({ authorizationCode: 'synthetic-code' }) });
    (findOAuthClientIncludingCimd as jest.Mock).mockResolvedValue({ clientId: params.client_id, name: 'Test client', redirectUris: [redirect] });
    (resolveJwtUser as jest.Mock).mockResolvedValue(principal);
    (getGroupDao as jest.Mock).mockReturnValue({ findByName: jest.fn().mockResolvedValue(null) });
    (getServerDao as jest.Mock).mockReturnValue({ findById: jest.fn().mockResolvedValue(null) });
  });
  afterAll(() => {
    for (const key of ['OVERLEAF_AUTO_PROVISION_ENABLED', 'PUBLIC_HUB_ORIGIN', 'OVERLEAF_BASE_URL']) {
      if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
    }
  });
  it('lets the browser follow only the validated callback origin, without scripts or arbitrary destinations', () => {
    expect(overleafConsentCsp(redirect)).toContain("form-action 'self' https://client.example.invalid");
    expect(overleafConsentCsp(redirect)).toContain("default-src 'none'");
    expect(overleafConsentCsp('javascript:alert(1)')).toBeNull();
    expect(overleafConsentCsp('https://user@client.example.invalid/callback')).toBeNull();
    expect(overleafConsentCsp('http://client.example.invalid/callback')).toBeNull();
  });
  it('renders the restricted consent form with a validated return origin and French scope descriptions', async () => {
    const res = makeResponse();
    await continueOverleafAuthorization(request({ returnTo: hub + '/oauth/authorize?' + new URLSearchParams(params), token: 'synthetic-token' }) as any, res as any);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.headers['content-security-policy']).toContain("form-action 'self' https://client.example.invalid");
    expect(res.headers['cache-control']).toBe('no-store');
    const html = res.send.mock.calls[0][0];
    expect(html).toContain('Autoriser Overleaf');
    expect(html).toContain('sans accès aux autres MCP');
    expect(html).toContain('name="token" value="synthetic-token"');
    expect(html).toContain('name="resource" value="' + resource + '"');
    expect(html).toContain('name="allow" value="true"');
    expect(injectOAuthConsentShell).not.toHaveBeenCalled();
  });
  it('does not allow an unregistered return origin in the browser policy', async () => {
    const res = makeResponse();
    await continueOverleafAuthorization(request({ returnTo: hub + '/oauth/authorize?' + new URLSearchParams({ ...params, redirect_uri: 'https://unregistered.example.invalid/callback' }), token: 'synthetic-token' }) as any, res as any);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.headers['content-security-policy']).not.toContain('unregistered.example.invalid');
    expect(res.send).not.toHaveBeenCalled();
  });
  it('rejects an expired Overleaf token without falling back to an ambient administrator session', async () => {
    (resolveJwtUser as jest.Mock).mockResolvedValue(null);
    const res = makeResponse();
    await postAuthorize(request({ ...params, allow: 'true', token: 'expired' }, { user: { username: 'admin', isAdmin: true } }) as any, res as any);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(resolveBetterAuthUser).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
  it('rejects a modified form requesting administrative scope', async () => {
    const res = makeResponse();
    await postAuthorize(request({ ...params, allow: 'true', token: 'synthetic-token', scope: 'admin' }) as any, res as any);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'invalid_scope' });
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
