# Security

## Scope

MarginLens currently supports one administrator in a self-hosted Node.js process. It does not provide multi-tenant isolation, multiple user roles, MFA, a managed database, or shared rate limiting. The application has not received an independent penetration test. A passing dependency audit is not proof that a deployment is secure.

## Controls in the code

- **Authentication:** first-run account creation requires a one-time setup token. Passwords are stored as salted scrypt hashes and compared with constant-time hash comparison. There is no default password or public registration.
- **Sessions and CSRF:** session IDs are random opaque values stored server-side in memory. Cookies are HttpOnly and SameSite=Strict; production uses Secure `__Host-` cookies. Mutations require a same-origin `Origin` check and a session CSRF token.
- **Authorization:** workspace reads, writes, imports, and reset operations require the administrator session. Health and authentication bootstrap/session endpoints disclose no workspace data.
- **Request controls:** JSON content type is required for writes, request bodies are capped at 5 MB, imports at 5,000 rows, route/IP rate limits are applied, and validation restricts sizes, numbers, dates, IDs, and colors.
- **XSS and file output:** UI values are rendered as React text, raw HTML injection is not used, imported avatar colors are restricted to hex values, and CSV export prefixes formula-leading text cells. CSP blocks inline scripts and third-party script sources.
- **Network and browser headers:** development binds to `127.0.0.1`. Production requires a configured HTTPS origin and sets HSTS, CSP, frame protections, MIME sniffing protection, Referrer-Policy, and restrictive Permissions-Policy. CORS is not enabled.
- **Storage:** workspace state is encrypted with AES-256-GCM before persistence. Development creates an ignored local key file with restrictive file mode where the platform supports it. Production requires a separate base64url 32-byte key from a secrets manager. Password hashes are kept in a separate ignored file.
- **Static files and diagnostics:** only files under `dist/` are served. Error responses hide internal failures; production startup refuses the Node inspector. Server request/header timeouts and per-socket request limits are set.
- **Dependencies:** exact versions and a lockfile are committed. Run `npm audit` before a release and keep the runtime and packages patched.

## Production deployment checklist

1. Point the custom domain to a TLS reverse proxy or hosting platform and verify HTTPS before setting `MARGINLENS_PUBLIC_URL`.
2. Set `NODE_ENV=production`, the HTTPS origin, a randomly generated `MARGINLENS_ENCRYPTION_KEY`, and a one-time `MARGINLENS_SETUP_TOKEN` in the hosting platform's secret manager.
3. Bind the app only to the private interface behind the proxy where supported. Do not expose the Node port directly to the Internet. Set `MARGINLENS_TRUST_PROXY=1` only if the proxy replaces incoming `X-Forwarded-For` headers.
4. Create the admin account, then remove the setup token from the environment. Keep the encryption key backed up separately from the encrypted data and test recovery before storing real data.
5. Restrict host access to the data directory, secrets, logs, and backups. Rotate the encryption key only with a tested decrypt-and-re-encrypt migration; replacing the key without migration makes existing data unreadable.
6. Use one app process. The local JSON writer, sessions, and IP rate limiter are process-local. Before adding replicas or multiple users, migrate to a managed database and shared session/rate-limit services with tenant-aware authorization.
7. Review the privacy policy and terms against the actual host, retention schedule, support contact, and applicable law before inviting external users.

## Environment and repository checks

The `.env` file is ignored. Never commit passwords, setup tokens, encryption keys, customer exports, `.data/`, `node_modules/`, or `dist/`. Production must not rely on the local development key under `.data/`. The server does not load `.env` files automatically; configure environment variables in the deployment platform.

## Security reporting

Do not post credentials, customer data, or an unpatched exploit in a public issue. Use GitHub's private vulnerability reporting for the repository when it is enabled, or contact the repository owner through a private channel. Include the affected version, impact, and a minimal reproduction. Do not include live secrets in a report.

## References

- [Node.js Security Best Practices](https://nodejs.org/learn/getting-started/security-best-practices)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [MDN Content Security Policy implementation guide](https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/CSP)
