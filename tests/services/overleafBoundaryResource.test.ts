import { isOverleafResource } from '../../src/services/overleafBoundary.js';

const issuer = 'https://mcp.app.est1.dev';

describe('isOverleafResource', () => {
  it('accepts the canonical resource and the same URL with one trailing slash', () => {
    expect(isOverleafResource(`${issuer}/mcp/overleaf`, issuer)).toBe(true);
    expect(isOverleafResource(`${issuer}/mcp/overleaf/`, issuer)).toBe(true);
    expect(isOverleafResource(`${issuer}/mcp/overleaf`, `${issuer}/`)).toBe(true);
  });

  it('rejects every other resource', () => {
    for (const resource of [`${issuer}/mcp/overleaf//`, `${issuer}/mcp/overleafx`, `${issuer}/mcp/overleaf/x`,
      `${issuer}/mcp/github`, 'https://evil.example/mcp/overleaf/', '', undefined, 42]) {
      expect(isOverleafResource(resource, issuer)).toBe(false);
    }
    expect(isOverleafResource(`${issuer}/mcp/overleaf`, undefined)).toBe(false);
  });
});
