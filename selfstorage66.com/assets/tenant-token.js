// Admin tenantToken contract: randomBytes(32).base64url + dot + SHA-256(email).
// One validator runs in the browser and the shared public POST handler.
(function (root) {
  const valid = token => typeof token === 'string' && token.length === 108 && /^[A-Za-z0-9_-]{43}\.[a-f0-9]{64}$/.test(token);
  if (typeof module === 'object' && module.exports) module.exports = valid;
  else root.validTenantToken = valid;
})(globalThis);
