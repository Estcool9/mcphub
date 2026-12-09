# Self-hosted Overleaf: automatic account linking

**[Complete installation guide and examples](https://github.com/Estcool9/overleaf-mcp-quickstart/blob/618ed66afbc3bdae4ee99f521045ee9179564cdc/docs/QUICKSTART-MCPHUB.md)**

This optional community integration allows remote MCP clients, such as ChatGPT and Claude, to use a self-hosted Overleaf instance through a single MCP URL. Every user signs in to Overleaf directly; the bridge obtains a restricted MCPHub identity for that account and saves its own encrypted credential binding. No public signup or shared provider account is required.

This is a downstream reference implementation, not a feature of an unmodified official MCPHub release. The operator reported a successful working deployment on 2026-12-09 after fixing automatic provisioning and OAuth consent navigation. It is not a security certification or general compatibility guarantee.

## How to deploy

Follow the linked guide to build the matching versions, install the per-user stdio wrapper, configure the personal credential slot, arrange private bridge networking, and route the two HTTPS origins. The reference code pair is MCPHub commit [97303544](https://github.com/Estcool9/mcphub/commit/97303544f00140b673ccdccd3c8b61dfc823c473) and bridge commit [49b706fd](https://github.com/Estcool9/overleaf-mcp-quickstart/commit/49b706fd4466501a2eb452aa92f63403ba9d9dc7). The portable examples are documented in the adapter's newer source revision.

The canonical client URL is `https://mcp.example.org/mcp/overleaf`, with your own hostname substituted. Automatic linking is disabled unless explicitly enabled on both services. The manual path can be used with pre-existing individual hub accounts and a compatible host.

## Operator contract and restrictions

- Single-instance JSON/file mode; separate root-mounted HTTPS hub and self-hosted Overleaf origins. Database mode and replicas are unsupported in this reference implementation.
- Configure `OVERLEAF_AUTO_PROVISION_ENABLED`, `PUBLIC_HUB_ORIGIN`, `OVERLEAF_BASE_URL`, the exact private peer `OVERLEAF_PROVISION_PEER`, and the dedicated read-only `OVERLEAF_PROVISION_KEY_FILE`. The bridge also requires its persistent identity derivation secret. Follow the adapter guide for full configuration.
- Preserve the existing signup setting, encryption key, identity derivation and data. Deny public forwarding of the internal provisioning path.
- Keep the existing resource-scoped OAuth authorization, PKCE, client and redirect validation. The consent response permits only the verified callback origin, and the approval POST requires the explicit restricted account rather than an ambient dashboard session.
- Do not use global cookies, unrestricted technical accounts or multiple writers to JSON data. Each user gets an isolated runtime and an individual binding. A trusted host administrator is still part of the security model.

## Validation

The initial backend build, 12 mocked bridge tests, 5 focused boundary tests and 151 non-regression tests succeeded. The consent correction passed a further backend build and 37 targeted tests (overlapping previous suites). The operator observed successful deployment and reported working login; live checks found two restricted identities with separate encrypted bindings. No customer data or deployment secrets are included in this repository.

Repeat the full [acceptance checklist](https://github.com/Estcool9/overleaf-mcp-quickstart/blob/618ed66afbc3bdae4ee99f521045ee9179564cdc/docs/QUICKSTART-MCPHUB.md#6-verify-before-exposing-to-real-users) with separately authorized accounts and private project comparisons before exposing a shared service. Preserve a stopped-state backup and a reviewed rollback plan.

Run the dedicated backend tests with:

```sh
pnpm backend:build
pnpm exec jest tests/services/overleafBoundary.test.ts tests/controllers/overleafBrowserConsent.test.ts --runInBand
```

This document covers the community fork only. A generic upstream external-identity linking extension would require maintainer review and its own security and compatibility gates. No official acceptance is claimed.
