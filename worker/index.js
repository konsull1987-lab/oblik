var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// node_modules/@cloudflare/workers-oauth-provider/dist/oauth-provider.js
import { WorkerEntrypoint } from "cloudflare:workers";
var OAUTH_SCOPE_TOKEN_PATTERN = /^[\x21\x23-\x5B\x5D-\x7E]+$/;
function authorizationErrorRedirect(request, code, description) {
  const redirect = new URL(request.redirectUri);
  for (const key of ERROR_RESPONSE_PARAMETERS) redirect.searchParams.delete(key);
  redirect.searchParams.set("error", code);
  if (description) redirect.searchParams.set("error_description", description);
  if (request.state) redirect.searchParams.set("state", request.state);
  if (request.issuer) redirect.searchParams.set("iss", request.issuer);
  return redirect.href;
}
__name(authorizationErrorRedirect, "authorizationErrorRedirect");
var ERROR_RESPONSE_PARAMETERS = [
  "error",
  "error_description",
  "error_uri",
  "state",
  "iss"
];
var AuthorizationError = class extends Error {
  static {
    __name(this, "AuthorizationError");
  }
  constructor(code, options) {
    super(options.description);
    this.name = "AuthorizationError";
    this.code = code;
    this.description = options.description;
    this.redirectUri = options.redirectUri;
    this.state = options.state;
    this.issuer = options.issuer;
    this.redirectTo = options.redirectUri ? safeErrorRedirect(code, options) : void 0;
  }
};
function safeErrorRedirect(code, options) {
  try {
    return authorizationErrorRedirect({
      redirectUri: options.redirectUri,
      state: options.state,
      issuer: options.issuer
    }, code, options.description);
  } catch {
    return;
  }
}
__name(safeErrorRedirect, "safeErrorRedirect");
function withAuthorizationRedirect(error, redirectUri, state, issuer) {
  return new AuthorizationError(error.code, {
    description: error.description,
    redirectUri,
    state,
    issuer
  });
}
__name(withAuthorizationRedirect, "withAuthorizationRedirect");
function buildOAuthServerCapabilities(options) {
  return {
    grantTypes: [
      "authorization_code",
      "refresh_token",
      ...options.allowTokenExchangeGrant ? ["urn:ietf:params:oauth:grant-type:token-exchange"] : [],
      ...options.enterpriseManagedAuthorization ? ["urn:ietf:params:oauth:grant-type:jwt-bearer"] : []
    ],
    responseTypes: ["code"],
    tokenEndpointAuthMethods: [
      "client_secret_basic",
      "client_secret_post",
      "none"
    ],
    codeChallengeMethods: ["S256"],
    allowPrivateUseRedirectUris: options.allowPrivateUseRedirectUris
  };
}
__name(buildOAuthServerCapabilities, "buildOAuthServerCapabilities");
function validateClientCapabilities(server, client) {
  if (!server.tokenEndpointAuthMethods.includes(client.tokenEndpointAuthMethod)) throw new Error(`Unsupported token_endpoint_auth_method: ${client.tokenEndpointAuthMethod}`);
  const unsupportedGrant = client.grantTypes.find((grantType) => !server.grantTypes.includes(grantType));
  if (unsupportedGrant) throw new Error(`Unsupported grant_type: ${unsupportedGrant}`);
  const unsupportedResponse = client.responseTypes.find((responseType) => !server.responseTypes.includes(responseType));
  if (unsupportedResponse) throw new Error(`Unsupported response_type: ${unsupportedResponse}`);
  if (client.grantTypes.includes("authorization_code") !== client.responseTypes.includes("code")) throw new Error("grant_types authorization_code and response_types code must be registered together");
}
__name(validateClientCapabilities, "validateClientCapabilities");
var SHARED_SECRET_TOKEN_ENDPOINT_AUTH_METHODS = /* @__PURE__ */ new Set([
  "client_secret_basic",
  "client_secret_post",
  "client_secret_jwt"
]);
function negotiateTokenEndpointAuthMethod(options) {
  const { acceptedMethods, defaultMethod, preferredMethod, supportedMethods, context } = options;
  if (preferredMethod !== void 0 && supportedMethods !== void 0 && !supportedMethods.includes(preferredMethod)) throw new Error("token_endpoint_auth_method must be included in token_endpoint_auth_methods_supported");
  const advertisedMethods = supportedMethods ?? [preferredMethod ?? defaultMethod];
  const effectiveMethod = preferredMethod !== void 0 && acceptedMethods.includes(preferredMethod) ? preferredMethod : acceptedMethods.find((method) => advertisedMethods.includes(method));
  if (effectiveMethod !== void 0) return effectiveMethod;
  const advertised = [.../* @__PURE__ */ new Set([...preferredMethod === void 0 ? [] : [preferredMethod], ...advertisedMethods])];
  throw new Error(`${context} does not support an accepted token endpoint authentication method. Supported methods: ${acceptedMethods.join(", ")}. Client advertised: ${advertised.length > 0 ? advertised.join(", ") : "(none)"}`);
}
__name(negotiateTokenEndpointAuthMethod, "negotiateTokenEndpointAuthMethod");
var PRIVATE_KEY_JWT = "private_key_jwt";
function negotiateCimdTokenEndpointAuthMethods(server, preferredMethod, supportedMethods, privateKeyJwt) {
  if (preferredMethod !== void 0 && SHARED_SECRET_TOKEN_ENDPOINT_AUTH_METHODS.has(preferredMethod)) throw new Error(`CIMD clients cannot use symmetric token endpoint authentication method: ${preferredMethod}`);
  if (preferredMethod !== void 0 && supportedMethods !== void 0 && !supportedMethods.includes(preferredMethod)) throw new Error("token_endpoint_auth_method must be included in token_endpoint_auth_methods_supported");
  const acceptedMethods = [...server.tokenEndpointAuthMethods.filter((method) => !SHARED_SECRET_TOKEN_ENDPOINT_AUTH_METHODS.has(method)), ...privateKeyJwt ? [PRIVATE_KEY_JWT] : []];
  const advertisedMethods = supportedMethods ?? [preferredMethod ?? "none"];
  const methods = acceptedMethods.filter((method) => advertisedMethods.includes(method));
  if (methods.length > 0) return methods;
  const advertised = [.../* @__PURE__ */ new Set([...preferredMethod === void 0 ? [] : [preferredMethod], ...advertisedMethods])];
  throw new Error(`CIMD client does not support an accepted token endpoint authentication method. Supported methods: ${acceptedMethods.join(", ")}. Client advertised: ${advertised.length > 0 ? advertised.join(", ") : "(none)"}`);
}
__name(negotiateCimdTokenEndpointAuthMethods, "negotiateCimdTokenEndpointAuthMethods");
function negotiateDynamicClientRegistrationCapabilities(server, client) {
  const grantTypes = client.grantTypes.filter((grantType) => server.grantTypes.includes(grantType));
  if (grantTypes.length === 0) throw new Error(`No supported grant types requested. This server supports: ${server.grantTypes.join(", ")}`);
  const effective = {
    grantTypes,
    responseTypes: [...client.responseTypes],
    tokenEndpointAuthMethod: negotiateTokenEndpointAuthMethod({
      acceptedMethods: server.tokenEndpointAuthMethods,
      defaultMethod: "client_secret_basic",
      preferredMethod: client.tokenEndpointAuthMethod,
      supportedMethods: client.tokenEndpointAuthMethodsSupported,
      context: "Client"
    })
  };
  validateClientCapabilities(server, effective);
  return effective;
}
__name(negotiateDynamicClientRegistrationCapabilities, "negotiateDynamicClientRegistrationCapabilities");
function negotiateCimdClientCapabilities(server, client, options = { privateKeyJwt: false }) {
  const tokenEndpointAuthMethods = negotiateCimdTokenEndpointAuthMethods(server, client.tokenEndpointAuthMethod, client.tokenEndpointAuthMethodsSupported, options.privateKeyJwt);
  const effective = {
    grantTypes: client.grantTypes.filter((grantType) => server.grantTypes.includes(grantType)),
    responseTypes: client.responseTypes.filter((responseType) => server.responseTypes.includes(responseType)),
    tokenEndpointAuthMethod: tokenEndpointAuthMethods[0],
    tokenEndpointAuthMethods
  };
  validateClientCapabilities({
    ...server,
    tokenEndpointAuthMethods: [...server.tokenEndpointAuthMethods, PRIVATE_KEY_JWT]
  }, effective);
  return effective;
}
__name(negotiateCimdClientCapabilities, "negotiateCimdClientCapabilities");
function validateAuthorizationResponseType(server, responseType, clientResponseTypes) {
  if (!responseType) throw new AuthorizationError("invalid_request", { description: "response_type is required" });
  if (!server.responseTypes.includes(responseType)) throw new AuthorizationError("unsupported_response_type", { description: `The authorization server does not support response_type ${responseType}` });
  if (!(clientResponseTypes ?? ["code"]).includes(responseType)) throw new AuthorizationError("unauthorized_client", { description: `The client is not registered for response_type ${responseType}` });
}
__name(validateAuthorizationResponseType, "validateAuthorizationResponseType");
function normalizePkceCodeChallengeMethod(method) {
  const effectiveMethod = method ?? "plain";
  if (effectiveMethod !== "plain" && effectiveMethod !== "S256") throw new AuthorizationError("invalid_request", { description: `Unsupported PKCE code_challenge_method: ${effectiveMethod}` });
  return effectiveMethod;
}
__name(normalizePkceCodeChallengeMethod, "normalizePkceCodeChallengeMethod");
function validatePkceCodeChallengeMethod(server, method) {
  const effectiveMethod = normalizePkceCodeChallengeMethod(method);
  if (!server.codeChallengeMethods.includes(effectiveMethod)) throw new AuthorizationError("invalid_request", { description: "The plain PKCE method is not allowed. Use S256 instead." });
  return effectiveMethod;
}
__name(validatePkceCodeChallengeMethod, "validatePkceCodeChallengeMethod");
function validateAuthorizationPkce(server, request, client) {
  if (request.codeChallenge) {
    validatePkceCodeChallengeMethod(server, request.codeChallengeMethod);
    return;
  }
  if (request.codeChallengeMethod) throw new AuthorizationError("invalid_request", { description: "PKCE code_challenge is required when code_challenge_method is provided." });
  if (request.responseType === "code" && client.tokenEndpointAuthMethod === "none") throw new AuthorizationError("invalid_request", { description: "Public clients must use PKCE with the authorization code flow." });
}
__name(validateAuthorizationPkce, "validateAuthorizationPkce");
function validateAuthorizationServerScopes(scopes) {
  if (!scopes) return;
  if (scopes.some((scope) => !isValidOAuthScopeToken(scope))) throw new TypeError("scopesSupported must contain valid OAuth scope tokens");
  if (new Set(scopes).size !== scopes.length) throw new TypeError("scopesSupported must not contain duplicate values");
}
__name(validateAuthorizationServerScopes, "validateAuthorizationServerScopes");
function isValidOAuthScopeToken(scopeToken) {
  return OAUTH_SCOPE_TOKEN_PATTERN.test(scopeToken);
}
__name(isValidOAuthScopeToken, "isValidOAuthScopeToken");
var version = "1.4.2";
var OUTBOUND_USER_AGENT = `workers-oauth-provider/${version} (+https://github.com/cloudflare/workers-oauth-provider)`;
function isRedirectResponse(response) {
  return response.redirected || response.status >= 300 && response.status < 400;
}
__name(isRedirectResponse, "isRedirectResponse");
function withCorsHeaders(response, request) {
  const origin = request.headers.get("Origin");
  if (!origin) return response;
  const cors = new Response(response.body, response);
  const setUnlessPresent = /* @__PURE__ */ __name((name, value) => {
    if (!cors.headers.has(name)) cors.headers.set(name, value);
  }, "setUnlessPresent");
  setUnlessPresent("Access-Control-Allow-Origin", origin);
  setUnlessPresent("Access-Control-Allow-Methods", "*");
  setUnlessPresent("Access-Control-Allow-Headers", "Authorization, *");
  setUnlessPresent("Access-Control-Max-Age", "86400");
  appendHeaderValue(cors.headers, "Vary", "Origin");
  appendHeaderValue(cors.headers, "Access-Control-Expose-Headers", "WWW-Authenticate");
  appendHeaderValue(cors.headers, "Access-Control-Expose-Headers", "Retry-After");
  return cors;
}
__name(withCorsHeaders, "withCorsHeaders");
function appendHeaderValue(headers, name, value) {
  const values = (headers.get(name) ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) values.push(value);
  headers.set(name, values.join(", "));
}
__name(appendHeaderValue, "appendHeaderValue");
function resolveRequiredScopes(requiredScopes, deprecatedScopesSupported) {
  if (requiredScopes !== void 0 && deprecatedScopesSupported !== void 0) throw new TypeError("Set requiredScopes only: resourceMetadata.scopes_supported is deprecated in its favour");
  const scopes = requiredScopes ?? deprecatedScopesSupported;
  return scopes === void 0 ? void 0 : [...scopes];
}
__name(resolveRequiredScopes, "resolveRequiredScopes");
function baselineResourceScopes(scopes) {
  return [...new Set(scopes)].filter((scope) => scope !== "offline_access");
}
__name(baselineResourceScopes, "baselineResourceScopes");
var OAuthError = class extends Error {
  static {
    __name(this, "OAuthError");
  }
  constructor(code, options) {
    super(options.description);
    this.name = "OAuthError";
    this.code = code;
    this.options = {
      ...options,
      statusCode: options.statusCode ?? 400
    };
    this.description = this.options.description;
    this.statusCode = this.options.statusCode;
    this.headers = this.options.headers;
    this.requiredScopes = this.options.requiredScopes;
  }
};
var EMA_ID_JAG_JWT_TYPE = "oauth-id-jag+jwt";
var EMA_ID_JAG_GRANT_PROFILE = "urn:ietf:params:oauth:grant-profile:id-jag";
var EMA_MAX_JWT_BYTES = 16 * 1024;
var EMA_JWKS_MAX_SIZE_BYTES = 64 * 1024;
var EMA_JWKS_FETCH_TIMEOUT_MS = 1e4;
var EMA_DEFAULT_JWKS_CACHE_TTL_SECONDS = 300;
var EMA_DEFAULT_CLOCK_SKEW_SECONDS = 60;
var EMA_DEFAULT_MAX_ASSERTION_LIFETIME_SECONDS = 300;
var EMA_JWKS_FORCE_REFRESH_COOLDOWN_SECONDS = 30;
var EMA_JTI_MIN_TTL_SECONDS = 60;
var EMA_DEFAULT_JWT_ALGORITHM = "RS256";
var EMA_SUPPORTED_JWT_ALGORITHMS = /* @__PURE__ */ new Set(["RS256", "ES256"]);
var ok = /* @__PURE__ */ __name((value) => ({
  ok: true,
  value
}), "ok");
var err = /* @__PURE__ */ __name((error) => ({
  ok: false,
  error
}), "err");
function emaErrorToWire(e) {
  switch (e.reason) {
    case "assertion_missing":
      return {
        code: "invalid_request",
        message: "assertion is required"
      };
    case "invalid_scope_param":
      return {
        code: "invalid_request",
        message: "Invalid scope parameter format"
      };
    case "resource_invalid":
    case "resource_mismatch":
      return {
        code: "invalid_target",
        message: "Invalid resource"
      };
    case "mapper_denied":
    case "mapper_threw":
      return {
        code: "invalid_grant",
        message: "Assertion was not authorized"
      };
    case "invalid_mapped_user":
      return {
        code: "invalid_grant",
        message: "Invalid mapped user"
      };
    case "invalid_mapped_scope":
      return {
        code: "invalid_grant",
        message: "Invalid mapped scope"
      };
    case "invalid_mapped_props":
      return {
        code: "invalid_grant",
        message: "Invalid mapped props"
      };
    case "invalid_mapped_ttl":
      return {
        code: "invalid_grant",
        message: "Invalid access token TTL"
      };
    case "assertion_expired_after_processing":
      return {
        code: "invalid_grant",
        message: "Assertion has expired"
      };
    case "assertion_too_large":
    case "assertion_malformed":
    case "invalid_typ":
    case "invalid_alg":
    case "issuer_not_trusted":
    case "no_matching_key":
    case "signature_failed":
    case "jwks_fetch_failed":
    case "invalid_claim":
    case "aud_mismatch":
    case "unsupported_claim":
    case "expired":
    case "iat_in_future":
    case "nbf_in_future":
    case "lifetime_too_long":
    case "replayed":
    case "client_id_mismatch":
      return {
        code: "invalid_grant",
        message: "Invalid assertion"
      };
  }
}
__name(emaErrorToWire, "emaErrorToWire");
async function sha256Hex$1(input) {
  const data = new TextEncoder().encode(input);
  const buffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256Hex$1, "sha256Hex$1");
var EMA_JTI_KV_PREFIX = "enterprise-jti:";
function createKvJtiStore(keyPrefix = EMA_JTI_KV_PREFIX) {
  return { async markUsed({ issuer, jti, exp, now, env }) {
    const ttl = Math.max(EMA_JTI_MIN_TTL_SECONDS, exp - now);
    const key = `${keyPrefix}${await sha256Hex$1(`${issuer}
${jti}`)}`;
    if (await env.OAUTH_KV.get(key)) return err({
      reason: "replayed",
      jti
    });
    await env.OAUTH_KV.put(key, "1", { expirationTtl: ttl });
    return ok(void 0);
  } };
}
__name(createKvJtiStore, "createKvJtiStore");
function createDefaultJwksProvider(opts = {}) {
  const cache = /* @__PURE__ */ new Map();
  const cacheTtl = opts.cacheTtlSeconds ?? EMA_DEFAULT_JWKS_CACHE_TTL_SECONDS;
  return { async fetch(issuer, { forceRefresh, now }) {
    const cached2 = cache.get(issuer.issuer);
    if (!forceRefresh && cached2 && cached2.expiresAt > now) return ok(cached2.jwks);
    if (forceRefresh && cached2 && cached2.nextForceRefreshAllowedAt > now) return ok(cached2.jwks);
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), EMA_JWKS_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(issuer.jwksUri, {
        headers: {
          Accept: "application/json",
          "User-Agent": OUTBOUND_USER_AGENT
        },
        signal: abortController.signal,
        cf: { cacheEverything: true },
        ...opts.refuseRedirects ? { redirect: "manual" } : {}
      });
      if (opts.refuseRedirects && isRedirectResponse(response)) {
        await response.body?.cancel().catch(() => void 0);
        return err({
          reason: "jwks_fetch_failed",
          status: response.status
        });
      }
      if (!response.ok) return err({
        reason: "jwks_fetch_failed",
        status: response.status
      });
      const contentLength = response.headers.get("content-length");
      if (contentLength && parseInt(contentLength, 10) > EMA_JWKS_MAX_SIZE_BYTES) return err({
        reason: "jwks_fetch_failed",
        status: response.status
      });
      const rawJwks = await readJsonWithSizeLimit$1(response, EMA_JWKS_MAX_SIZE_BYTES);
      if (!rawJwks.ok) return err({ reason: "jwks_fetch_failed" });
      if (!Array.isArray(rawJwks.value.keys)) return err({ reason: "jwks_fetch_failed" });
      const jwks = { keys: rawJwks.value.keys };
      cache.delete(issuer.issuer);
      if (opts.maxEntries !== void 0 && cache.size >= opts.maxEntries) {
        const oldest = cache.keys().next();
        if (!oldest.done) cache.delete(oldest.value);
      }
      cache.set(issuer.issuer, {
        jwks,
        expiresAt: now + cacheTtl,
        nextForceRefreshAllowedAt: now + EMA_JWKS_FORCE_REFRESH_COOLDOWN_SECONDS
      });
      return ok(jwks);
    } catch {
      return err({ reason: "jwks_fetch_failed" });
    } finally {
      clearTimeout(timeoutId);
    }
  } };
}
__name(createDefaultJwksProvider, "createDefaultJwksProvider");
async function readJsonWithSizeLimit$1(response, maxBytes) {
  if (!response.body) return { ok: false };
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        reader.cancel();
        return { ok: false };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(merged));
    if (typeof parsed !== "object" || parsed === null) return { ok: false };
    return {
      ok: true,
      value: parsed
    };
  } catch {
    return { ok: false };
  }
}
__name(readJsonWithSizeLimit$1, "readJsonWithSizeLimit$1");
function parseIdJag(assertion, maxBytes) {
  if (typeof assertion !== "string" || assertion.length === 0) return err({ reason: "assertion_missing" });
  if (assertion.length > maxBytes) return err({
    reason: "assertion_too_large",
    size: assertion.length,
    max: maxBytes
  });
  const parts = assertion.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return err({ reason: "assertion_malformed" });
  const [encodedHeader, encodedClaims, encodedSignature] = parts;
  let header;
  let rawClaims;
  let signature;
  try {
    header = parseJwtJsonPart(encodedHeader);
    rawClaims = parseJwtJsonPart(encodedClaims);
    signature = base64UrlToBytes(encodedSignature);
  } catch {
    return err({ reason: "assertion_malformed" });
  }
  const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedClaims}`);
  return ok({
    header,
    rawClaims,
    signingInput,
    signature
  });
}
__name(parseIdJag, "parseIdJag");
function base64UrlToBytes(base64Url) {
  const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, "=");
  const binaryString = atob(padded);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes;
}
__name(base64UrlToBytes, "base64UrlToBytes");
function parseJwtJsonPart(encoded) {
  try {
    const json2 = new TextDecoder().decode(base64UrlToBytes(encoded));
    const parsed = JSON.parse(json2);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("JWT part must be an object");
    return parsed;
  } catch {
    throw new Error("Malformed JWT part");
  }
}
__name(parseJwtJsonPart, "parseJwtJsonPart");
function selectJwk(jwks, alg, kid) {
  const matching = (jwks.keys ?? []).filter((key) => {
    if (kid && key.kid !== kid) return false;
    if (key.alg && key.alg !== alg) return false;
    if (key.use && key.use !== "sig") return false;
    if (Array.isArray(key.key_ops) && !key.key_ops.includes("verify")) return false;
    if (alg.startsWith("RS") && key.kty !== "RSA") return false;
    if (alg.startsWith("ES") && key.kty !== "EC") return false;
    return true;
  });
  if (kid) {
    const picked = matching[0];
    if (!picked) return err({
      reason: "no_matching_key",
      kid
    });
    return ok(picked);
  }
  if (matching.length !== 1) return err({ reason: "no_matching_key" });
  return ok(matching[0]);
}
__name(selectJwk, "selectJwk");
async function verifyIdJagSignature(input) {
  try {
    const { importAlgorithm, verifyAlgorithm } = getJwtCryptoAlgorithms(input.alg);
    const key = await crypto.subtle.importKey("jwk", input.jwk, importAlgorithm, false, ["verify"]);
    return await crypto.subtle.verify(verifyAlgorithm, key, input.signature, input.signingInput);
  } catch {
    return false;
  }
}
__name(verifyIdJagSignature, "verifyIdJagSignature");
function getJwtCryptoAlgorithms(alg) {
  if (alg === "RS256") {
    const algorithm = {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256"
    };
    return {
      importAlgorithm: algorithm,
      verifyAlgorithm: algorithm
    };
  }
  if (alg === "ES256") return {
    importAlgorithm: {
      name: "ECDSA",
      namedCurve: "P-256"
    },
    verifyAlgorithm: {
      name: "ECDSA",
      hash: "SHA-256"
    }
  };
  throw new Error(`Unsupported JWT alg: ${alg}`);
}
__name(getJwtCryptoAlgorithms, "getJwtCryptoAlgorithms");
var JWT_BEARER_CLIENT_ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
var CLIENT_ASSERTION_ALGORITHMS = ["RS256", "ES256"];
var CLIENT_ASSERTION_MAX_BYTES = 16 * 1024;
var CLIENT_ASSERTION_CLOCK_SKEW_SECONDS = 60;
var CLIENT_ASSERTION_MAX_LIFETIME_SECONDS = 3600;
var CLIENT_JWKS_CACHE_MAX_ENTRIES = 256;
var CLIENT_ASSERTION_JTI_KV_PREFIX = "client-assertion-jti:";
var CLIENT_AUTHENTICATION_JWT_TYPES = /* @__PURE__ */ new Set(["client-authentication+jwt", "application/client-authentication+jwt"]);
function isKeyUsableForAlgorithm(key, alg) {
  if (key.use !== void 0 && key.use !== "sig") return false;
  if (key.alg !== void 0 && key.alg !== alg) return false;
  if (Array.isArray(key.key_ops) && !key.key_ops.includes("verify")) return false;
  return alg === "RS256" ? key.kty === "RSA" : key.kty === "EC" && key.crv === "P-256";
}
__name(isKeyUsableForAlgorithm, "isKeyUsableForAlgorithm");
function readClientAssertionIssuer(assertion) {
  if (typeof assertion !== "string") return void 0;
  const parsed = parseIdJag(assertion, CLIENT_ASSERTION_MAX_BYTES);
  if (!parsed.ok) return void 0;
  const iss = parsed.value.rawClaims.iss;
  return typeof iss === "string" && iss.length > 0 ? iss : void 0;
}
__name(readClientAssertionIssuer, "readClientAssertionIssuer");
function createClientAssertionVerifier() {
  const jwksProvider = createDefaultJwksProvider({
    maxEntries: CLIENT_JWKS_CACHE_MAX_ENTRIES,
    refuseRedirects: true
  });
  const jtiStore = createKvJtiStore(CLIENT_ASSERTION_JTI_KV_PREFIX);
  return { async verify(input) {
    if (typeof input.assertion !== "string") return err({ reason: "assertion_missing" });
    const parsed = parseIdJag(input.assertion, CLIENT_ASSERTION_MAX_BYTES);
    if (!parsed.ok) return parsed;
    const header = validateHeader(parsed.value.header, input.keys.algorithms);
    if (!header.ok) return header;
    const now = Math.floor(Date.now() / 1e3);
    const claims = validateClaims(parsed.value.rawClaims, input, header.value.typed, now);
    if (!claims.ok) return claims;
    const verified = await verifySignature({
      parsed: parsed.value,
      alg: header.value.alg,
      kid: header.value.kid,
      keys: input.keys,
      jwksProvider,
      now
    });
    if (!verified.ok) return verified;
    return jtiStore.markUsed({
      issuer: input.clientId,
      jti: claims.value.jti,
      exp: claims.value.exp + CLIENT_ASSERTION_CLOCK_SKEW_SECONDS,
      now: Math.floor(Date.now() / 1e3),
      env: input.env
    });
  } };
}
__name(createClientAssertionVerifier, "createClientAssertionVerifier");
function validateHeader(header, algorithms) {
  if (header.crit !== void 0 || header.b64 !== void 0) return err({ reason: "assertion_malformed" });
  const alg = header.alg;
  if (typeof alg !== "string" || !algorithms.includes(alg)) return err({
    reason: "invalid_alg",
    got: alg
  });
  const typ = header.typ;
  let typed = false;
  if (typ !== void 0) {
    const normalized = typeof typ === "string" ? typ.toLowerCase() : "";
    typed = CLIENT_AUTHENTICATION_JWT_TYPES.has(normalized);
    if (!typed && normalized !== "jwt") return err({
      reason: "invalid_typ",
      got: typ
    });
  }
  const kid = header.kid;
  if (kid !== void 0 && (typeof kid !== "string" || kid.length === 0)) return err({ reason: "assertion_malformed" });
  return ok({
    alg,
    kid,
    typed
  });
}
__name(validateHeader, "validateHeader");
function validateClaims(claims, input, typed, now) {
  if (claims.iss !== input.clientId) return err({
    reason: "client_id_mismatch",
    expected: input.clientId,
    got: String(claims.iss)
  });
  if (claims.sub !== input.clientId) return err({
    reason: "client_id_mismatch",
    expected: input.clientId,
    got: String(claims.sub)
  });
  const aud = claims.aud;
  if (!(typed ? aud === input.issuer : aud === input.issuer || aud === input.tokenEndpoint || Array.isArray(aud) && aud.every((value) => typeof value === "string") && (aud.includes(input.issuer) || aud.includes(input.tokenEndpoint)))) return err({
    reason: "aud_mismatch",
    expected: input.issuer,
    got: Array.isArray(aud) ? aud.map(String) : String(aud)
  });
  const exp = claims.exp;
  if (typeof exp !== "number" || !Number.isInteger(exp)) return err({
    reason: "invalid_claim",
    claim: "exp"
  });
  if (exp + CLIENT_ASSERTION_CLOCK_SKEW_SECONDS <= now) return err({
    reason: "expired",
    exp,
    now
  });
  if (exp - now > CLIENT_ASSERTION_MAX_LIFETIME_SECONDS) return err({
    reason: "lifetime_too_long",
    lifetime: exp - now,
    max: CLIENT_ASSERTION_MAX_LIFETIME_SECONDS
  });
  const nbf = claims.nbf;
  if (nbf !== void 0) {
    if (typeof nbf !== "number" || !Number.isInteger(nbf)) return err({
      reason: "invalid_claim",
      claim: "nbf"
    });
    if (nbf > now + CLIENT_ASSERTION_CLOCK_SKEW_SECONDS) return err({
      reason: "nbf_in_future",
      nbf,
      now,
      skew: CLIENT_ASSERTION_CLOCK_SKEW_SECONDS
    });
  }
  const iat = claims.iat;
  if (iat !== void 0) {
    if (typeof iat !== "number" || !Number.isInteger(iat)) return err({
      reason: "invalid_claim",
      claim: "iat"
    });
    if (iat > now + CLIENT_ASSERTION_CLOCK_SKEW_SECONDS) return err({
      reason: "iat_in_future",
      iat,
      now,
      skew: CLIENT_ASSERTION_CLOCK_SKEW_SECONDS
    });
  }
  const jti = claims.jti;
  if (typeof jti !== "string" || jti.length === 0) return err({
    reason: "invalid_claim",
    claim: "jti"
  });
  return ok({
    jti,
    exp
  });
}
__name(validateClaims, "validateClaims");
async function verifySignature(args) {
  const { keys, alg, kid, parsed } = args;
  const verifyWith = /* @__PURE__ */ __name(async (jwks) => {
    const jwk = selectJwk(jwks, alg, kid);
    if (!jwk.ok) return jwk;
    return await verifyIdJagSignature({
      alg,
      jwk: jwk.value,
      signingInput: parsed.signingInput,
      signature: parsed.signature
    }) ? ok(void 0) : err({ reason: "signature_failed" });
  }, "verifyWith");
  if (keys.jwks) return verifyWith(keys.jwks);
  if (!keys.jwksUri) return err({ reason: "no_matching_key" });
  const source = {
    issuer: keys.jwksUri,
    jwksUri: keys.jwksUri
  };
  const initial = await args.jwksProvider.fetch(source, {
    forceRefresh: false,
    now: args.now
  });
  if (!initial.ok) return initial;
  const result = await verifyWith(initial.value);
  if (result.ok) return result;
  const refreshed = await args.jwksProvider.fetch(source, {
    forceRefresh: true,
    now: args.now
  });
  if (!refreshed.ok) return refreshed;
  return verifyWith(refreshed.value);
}
__name(verifySignature, "verifySignature");
function isLoopbackHostname(hostname) {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "::1" || host === "[::1]") return true;
  const ipv4 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return ipv4 !== null && ipv4.slice(1).every((octet) => Number(octet) <= 255);
}
__name(isLoopbackHostname, "isLoopbackHostname");
function hasAcceptedCanonicalScheme(url) {
  return url.protocol === "https:" || url.protocol === "http:" && isLoopbackHostname(url.hostname);
}
__name(hasAcceptedCanonicalScheme, "hasAcceptedCanonicalScheme");
function validateResourceUri(uri) {
  if (!uri || typeof uri !== "string") return false;
  if (!/^[\x21-\x7e]+$/.test(uri) || /["\\#]/.test(uri) || !/^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#]+(?:\/[^?#]*)?(?:\?[^#]*)?$/.test(uri) || /%(?![0-9A-Fa-f]{2})/.test(uri) || !/^[A-Za-z0-9:/?@!$&'()*+,;=._~%\[\]-]+$/.test(uri)) return false;
  try {
    const parsed = new URL(uri);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
__name(validateResourceUri, "validateResourceUri");
function resourceMatches(requested, granted) {
  const foldedRequested = foldResourceSchemeAndHost(requested);
  const foldedGranted = foldResourceSchemeAndHost(granted);
  if (foldedRequested === void 0 || foldedGranted === void 0) return false;
  return normalizeEmptyPath(foldedRequested) === normalizeEmptyPath(foldedGranted);
}
__name(resourceMatches, "resourceMatches");
function foldResourceSchemeAndHost(resource) {
  const schemeSeparator = resource.indexOf("://");
  if (schemeSeparator <= 0) return void 0;
  const authorityStart = schemeSeparator + 3;
  const authorityEndOffset = resource.slice(authorityStart).search(/[/?#]/);
  const authorityEnd = authorityEndOffset === -1 ? resource.length : authorityStart + authorityEndOffset;
  const authority = resource.slice(authorityStart, authorityEnd);
  const hostStart = authority.lastIndexOf("@") + 1;
  let hostEnd;
  if (authority[hostStart] === "[") {
    const closingBracket = authority.indexOf("]", hostStart + 1);
    if (closingBracket === -1) return void 0;
    hostEnd = closingBracket + 1;
  } else {
    const portSeparator = authority.indexOf(":", hostStart);
    hostEnd = portSeparator === -1 ? authority.length : portSeparator;
  }
  const asciiLower = /* @__PURE__ */ __name((value) => value.replace(/[A-Z]/g, (character) => character.toLowerCase()), "asciiLower");
  return asciiLower(resource.slice(0, schemeSeparator)) + "://" + authority.slice(0, hostStart) + asciiLower(authority.slice(hostStart, hostEnd)) + authority.slice(hostEnd) + resource.slice(authorityEnd);
}
__name(foldResourceSchemeAndHost, "foldResourceSchemeAndHost");
function normalizeEmptyPath(resource) {
  const authorityStart = resource.indexOf("://") + 3;
  const pathOffset = resource.slice(authorityStart).search(/[/?#]/);
  if (pathOffset === -1) return `${resource}/`;
  const pathStart = authorityStart + pathOffset;
  return resource[pathStart] === "/" ? resource : `${resource.slice(0, pathStart)}/${resource.slice(pathStart)}`;
}
__name(normalizeEmptyPath, "normalizeEmptyPath");
function requestCarriesResourceQuery(requestUrl, resourceUrl) {
  for (const [name, value] of resourceUrl.searchParams) if (!requestUrl.searchParams.getAll(name).includes(value)) return false;
  return true;
}
__name(requestCarriesResourceQuery, "requestCarriesResourceQuery");
function findCoveringResource(requested, configured) {
  let url;
  try {
    url = new URL(requested);
  } catch {
    return;
  }
  if (url.search === "") return void 0;
  const covering = configured.map((resource) => ({
    resource,
    url: new URL(resource)
  })).filter((candidate) => candidate.url.origin === url.origin && (candidate.url.pathname || "/") === (url.pathname || "/") && requestCarriesResourceQuery(url, candidate.url)).map(({ resource, url: url$1 }) => ({
    resource,
    specificity: [...url$1.searchParams].length
  })).sort((a, b) => b.specificity - a.specificity);
  if (covering.length === 0) return void 0;
  if (covering.length > 1 && covering[0].specificity === covering[1].specificity) return void 0;
  return covering[0].resource;
}
__name(findCoveringResource, "findCoveringResource");
var CIMD_MAX_SIZE_BYTES = 5 * 1024;
var CIMD_FETCH_TIMEOUT_MS = 1e4;
var CIMD_CACHE_NAME = "workers-oauth-provider:cimd:v2";
var CIMD_CACHE_MAX_TTL_SECONDS = 10080 * 60;
var CIMD_LAST_GOOD_KEY_PREFIX = "cimd:v2:";
var CIMD_LAST_GOOD_TTL_SECONDS = 1440 * 60;
var CIMD_LAST_GOOD_REWRITE_SECONDS = 3600;
var CIMD_LAST_GOOD_CACHE_SECONDS = 60;
function requireJsonObject(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Client metadata must be a JSON object");
  return value;
}
__name(requireJsonObject, "requireJsonObject");
function optionalString(value, fieldName) {
  if (value === void 0) return void 0;
  if (typeof value !== "string") throw new Error(`Invalid ${fieldName}: expected string, got ${typeof value}`);
  return value;
}
__name(optionalString, "optionalString");
function optionalStringArray(value, fieldName) {
  if (value === void 0) return void 0;
  if (!Array.isArray(value)) throw new Error(`Invalid ${fieldName}: expected array, got ${typeof value}`);
  if (!value.every((item) => typeof item === "string")) throw new Error(`Invalid ${fieldName}: array must contain only strings`);
  return [...value];
}
__name(optionalStringArray, "optionalStringArray");
function optionalHttpUri(value, fieldName) {
  const uri = optionalString(value, fieldName);
  if (uri === void 0) return void 0;
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error(`Invalid ${fieldName}: must be an absolute http: or https: URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(`Invalid ${fieldName}: must be an absolute http: or https: URL`);
  return uri;
}
__name(optionalHttpUri, "optionalHttpUri");
var I18N_FIELDS = {
  client_name: "string",
  client_uri: "uri",
  logo_uri: "uri",
  tos_uri: "uri",
  policy_uri: "uri"
};
function extractI18nFields(raw) {
  const result = {};
  for (const key of Object.keys(raw)) {
    const hashIndex = key.indexOf("#");
    if (hashIndex <= 0 || hashIndex === key.length - 1) continue;
    const kind = I18N_FIELDS[key.slice(0, hashIndex)];
    if (!kind) continue;
    const value = kind === "uri" ? optionalHttpUri(raw[key], key) : optionalString(raw[key], key);
    if (value !== void 0) result[key] = value;
  }
  return Object.keys(result).length > 0 ? result : void 0;
}
__name(extractI18nFields, "extractI18nFields");
function validateChoiceConsistency(preferredName, preferredValue, choicesName, choices) {
  if (preferredValue !== void 0 && choices !== void 0 && !choices.includes(preferredValue)) throw new Error(`${preferredName} must be included in ${choicesName}`);
}
__name(validateChoiceConsistency, "validateChoiceConsistency");
function parseOAuthClientMetadata(raw) {
  const tokenEndpointAuthMethod = optionalString(raw.token_endpoint_auth_method, "token_endpoint_auth_method");
  const tokenEndpointAuthMethodsSupported = optionalStringArray(raw.token_endpoint_auth_methods_supported, "token_endpoint_auth_methods_supported");
  const tokenEndpointAuthSigningAlg = optionalString(raw.token_endpoint_auth_signing_alg, "token_endpoint_auth_signing_alg");
  const tokenEndpointAuthSigningAlgValuesSupported = optionalStringArray(raw.token_endpoint_auth_signing_alg_values_supported, "token_endpoint_auth_signing_alg_values_supported");
  validateChoiceConsistency("token_endpoint_auth_method", tokenEndpointAuthMethod, "token_endpoint_auth_methods_supported", tokenEndpointAuthMethodsSupported);
  validateChoiceConsistency("token_endpoint_auth_signing_alg", tokenEndpointAuthSigningAlg, "token_endpoint_auth_signing_alg_values_supported", tokenEndpointAuthSigningAlgValuesSupported);
  return {
    clientId: optionalString(raw.client_id, "client_id"),
    redirectUris: optionalStringArray(raw.redirect_uris, "redirect_uris"),
    clientName: optionalString(raw.client_name, "client_name"),
    clientUri: optionalHttpUri(raw.client_uri, "client_uri"),
    logoUri: optionalHttpUri(raw.logo_uri, "logo_uri"),
    policyUri: optionalHttpUri(raw.policy_uri, "policy_uri"),
    tosUri: optionalHttpUri(raw.tos_uri, "tos_uri"),
    jwksUri: optionalHttpUri(raw.jwks_uri, "jwks_uri"),
    i18n: extractI18nFields(raw),
    contacts: optionalStringArray(raw.contacts, "contacts"),
    grantTypes: optionalStringArray(raw.grant_types, "grant_types"),
    responseTypes: optionalStringArray(raw.response_types, "response_types"),
    tokenEndpointAuthMethod,
    tokenEndpointAuthMethodsSupported,
    tokenEndpointAuthSigningAlg,
    tokenEndpointAuthSigningAlgValuesSupported
  };
}
__name(parseOAuthClientMetadata, "parseOAuthClientMetadata");
function pickDisplayMetadata(metadata) {
  const { clientName, clientUri, logoUri, policyUri, tosUri, jwksUri, i18n, contacts } = metadata;
  return {
    clientName,
    clientUri,
    logoUri,
    policyUri,
    tosUri,
    jwksUri,
    i18n,
    contacts
  };
}
__name(pickDisplayMetadata, "pickDisplayMetadata");
function validateRedirectUriSafety(redirectUri) {
  const dangerousSchemes = [
    "javascript:",
    "data:",
    "vbscript:",
    "file:",
    "mailto:",
    "blob:"
  ];
  const normalized = redirectUri.trim();
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code >= 0 && code <= 31 || code >= 127 && code <= 159) throw new Error("Invalid redirect URI");
  }
  const colonIndex = normalized.indexOf(":");
  if (colonIndex === -1) throw new Error("Invalid redirect URI");
  const scheme = normalized.slice(0, colonIndex + 1).toLowerCase();
  if (dangerousSchemes.includes(scheme)) throw new Error("Invalid redirect URI");
}
__name(validateRedirectUriSafety, "validateRedirectUriSafety");
function validateListedRedirectUri(redirectUri) {
  validateRedirectUriSafety(redirectUri);
  const normalized = redirectUri.trim();
  let url;
  try {
    url = new URL(normalized);
  } catch {
    throw new Error("Invalid redirect URI");
  }
  if (normalized.includes("#") || url.username || url.password) throw new Error("Invalid redirect URI");
  return url;
}
__name(validateListedRedirectUri, "validateListedRedirectUri");
function validateRedirectUri(redirectUri, server) {
  const url = validateListedRedirectUri(redirectUri);
  if (url.protocol === "https:") return;
  if (url.protocol === "http:") {
    if (isLoopbackHostname(url.hostname)) return;
    throw new Error("Redirect URI must use https, or http on a loopback host");
  }
  if (!server.allowPrivateUseRedirectUris) throw new Error("Redirect URI must use https, or http on a loopback host");
}
__name(validateRedirectUri, "validateRedirectUri");
function validateRegisteredRedirectUris(redirectUris, server) {
  if (!redirectUris || redirectUris.length === 0) throw new Error("redirect_uris is required and must not be empty");
  for (const redirectUri of redirectUris) validateListedRedirectUri(redirectUri);
  let firstRefusal;
  for (const redirectUri of redirectUris) try {
    validateRedirectUri(redirectUri, server);
    return redirectUris;
  } catch (error) {
    firstRefusal ??= error;
  }
  throw firstRefusal instanceof Error ? firstRefusal : /* @__PURE__ */ new Error("Invalid redirect URI");
}
__name(validateRegisteredRedirectUris, "validateRegisteredRedirectUris");
function requireValidRedirectUris(redirectUris, validate) {
  if (!redirectUris || redirectUris.length === 0) throw new Error("redirect_uris is required and must not be empty");
  for (const redirectUri of redirectUris) validate(redirectUri);
  return redirectUris;
}
__name(requireValidRedirectUris, "requireValidRedirectUris");
function resolveDynamicClientRegistrationMetadata(raw, server) {
  const metadata = parseOAuthClientMetadata(raw);
  const capabilities = negotiateDynamicClientRegistrationCapabilities(server, {
    tokenEndpointAuthMethod: metadata.tokenEndpointAuthMethod,
    tokenEndpointAuthMethodsSupported: metadata.tokenEndpointAuthMethodsSupported,
    grantTypes: metadata.grantTypes ?? ["authorization_code"],
    responseTypes: metadata.responseTypes ?? ["code"]
  });
  return {
    ...pickDisplayMetadata(metadata),
    redirectUris: validateRegisteredRedirectUris(metadata.redirectUris, server),
    ...capabilities,
    authMethodExplicit: metadata.tokenEndpointAuthMethod !== void 0 || metadata.tokenEndpointAuthMethodsSupported !== void 0
  };
}
__name(resolveDynamicClientRegistrationMetadata, "resolveDynamicClientRegistrationMetadata");
function rawPath(clientId) {
  const schemeEnd = clientId.indexOf("://");
  if (schemeEnd === -1) return "";
  const authorityStart = schemeEnd + 3;
  const authorityEndOffset = clientId.slice(authorityStart).search(/[/?#]/);
  if (authorityEndOffset === -1) return "";
  const pathStart = authorityStart + authorityEndOffset;
  if (clientId[pathStart] !== "/") return "";
  const pathEndOffset = clientId.slice(pathStart).search(/[?#]/);
  return pathEndOffset === -1 ? clientId.slice(pathStart) : clientId.slice(pathStart, pathStart + pathEndOffset);
}
__name(rawPath, "rawPath");
function validateClientIdentifierUrl(clientId) {
  if (clientId !== clientId.trim() || /[\x00-\x20\x7f-\x9f\\]/.test(clientId)) throw new Error("Client Identifier URL contains invalid whitespace or characters");
  if (!/^https:\/\//i.test(clientId)) throw new Error("Client Identifier URL must use an absolute HTTPS URL");
  let parsed;
  try {
    parsed = new URL(clientId);
  } catch {
    throw new Error("Client Identifier URL must be a valid HTTPS URL");
  }
  if (parsed.protocol !== "https:") throw new Error("Client Identifier URL must use HTTPS");
  if (parsed.username || parsed.password) throw new Error("Client Identifier URL must not contain userinfo");
  if (parsed.hash) throw new Error("Client Identifier URL must not contain a fragment");
  const path = rawPath(clientId);
  if (!path) throw new Error("Client Identifier URL must contain a path component");
  for (const segment of path.split("/")) {
    let decodedSegment;
    try {
      decodedSegment = decodeURIComponent(segment);
    } catch {
      throw new Error("Client Identifier URL contains invalid percent encoding");
    }
    if (decodedSegment === "." || decodedSegment === "..") throw new Error("Client Identifier URL must not contain dot path segments");
  }
}
__name(validateClientIdentifierUrl, "validateClientIdentifierUrl");
function isClientIdMetadataDocumentUrl(clientId) {
  try {
    return new URL(clientId).protocol === "https:" && rawPath(clientId) !== "";
  } catch {
    return false;
  }
}
__name(isClientIdMetadataDocumentUrl, "isClientIdMetadataDocumentUrl");
var PRIVATE_JWK_MEMBERS = /* @__PURE__ */ new Set([
  "d",
  "p",
  "q",
  "dp",
  "dq",
  "qi",
  "oth",
  "k"
]);
function parsePublicJwks(value) {
  if (value === void 0) return void 0;
  const jwks = requireJsonObject(value);
  if (!Array.isArray(jwks.keys)) throw new Error("Invalid jwks: keys must be an array");
  return { keys: jwks.keys.map((value$1) => {
    const key = requireJsonObject(value$1);
    if (Object.keys(key).some((member) => PRIVATE_JWK_MEMBERS.has(member))) throw new Error("CIMD documents must not contain private key material");
    return key;
  }) };
}
__name(parsePublicJwks, "parsePublicJwks");
function resolvePrivateKeyJwtKeys(metadata, jwks) {
  const { jwksUri } = metadata;
  if (jwks && jwksUri) return { problem: "jwks and jwks_uri must not both be present" };
  if (!jwks && !jwksUri) return { problem: "private_key_jwt requires jwks or jwks_uri" };
  if (jwks && (jwks.keys ?? []).length === 0) return { problem: "private_key_jwt jwks must contain a key" };
  if (jwksUri) {
    const url = new URL(jwksUri);
    if (url.protocol !== "https:" || url.username || url.password || url.hash) return { problem: "private_key_jwt jwks_uri must be an https: URL without userinfo or a fragment" };
  }
  const signingAlgorithms = CLIENT_ASSERTION_ALGORITHMS.filter((alg) => (metadata.tokenEndpointAuthSigningAlg === void 0 || metadata.tokenEndpointAuthSigningAlg === alg) && (metadata.tokenEndpointAuthSigningAlgValuesSupported === void 0 || metadata.tokenEndpointAuthSigningAlgValuesSupported.includes(alg)));
  if (signingAlgorithms.length === 0) return { problem: `private_key_jwt requires a token_endpoint_auth_signing_alg of ${CLIENT_ASSERTION_ALGORITHMS.join(" or ")}` };
  const algorithms = jwks ? signingAlgorithms.filter((alg) => (jwks.keys ?? []).some((key) => isKeyUsableForAlgorithm(key, alg))) : signingAlgorithms;
  if (algorithms.length === 0) return { problem: `private_key_jwt jwks has no key for ${signingAlgorithms.join(" or ")}` };
  return { keys: jwks ? {
    jwks,
    algorithms
  } : {
    jwksUri,
    algorithms
  } };
}
__name(resolvePrivateKeyJwtKeys, "resolvePrivateKeyJwtKeys");
function resolveClientIdMetadataDocument(metadataUrl, value, server) {
  const raw = requireJsonObject(value);
  const metadata = parseOAuthClientMetadata(raw);
  if (metadata.clientId !== metadataUrl) throw new Error(`client_id "${metadata.clientId}" does not match metadata URL "${metadataUrl}"`);
  if (!metadata.clientName?.trim()) throw new Error("client_name is required and must not be empty");
  const redirectUris = requireValidRedirectUris(metadata.redirectUris, validateRedirectUriSafety);
  if ("client_secret" in raw || "client_secret_expires_at" in raw) throw new Error("CIMD documents must not contain client secrets");
  const jwks = parsePublicJwks(raw.jwks);
  const privateKeyJwt = metadata.tokenEndpointAuthMethod === "private_key_jwt" || !!metadata.tokenEndpointAuthMethodsSupported?.includes("private_key_jwt") ? resolvePrivateKeyJwtKeys(metadata, jwks) : void 0;
  const clientAssertionKeys = privateKeyJwt && "keys" in privateKeyJwt ? privateKeyJwt.keys : void 0;
  let capabilities;
  try {
    capabilities = negotiateCimdClientCapabilities(server, {
      tokenEndpointAuthMethod: metadata.tokenEndpointAuthMethod,
      tokenEndpointAuthMethodsSupported: metadata.tokenEndpointAuthMethodsSupported,
      grantTypes: metadata.grantTypes ?? ["authorization_code"],
      responseTypes: metadata.responseTypes ?? ["code"]
    }, { privateKeyJwt: clientAssertionKeys !== void 0 });
  } catch (error) {
    if (privateKeyJwt && "problem" in privateKeyJwt) throw new Error(privateKeyJwt.problem);
    throw error;
  }
  return {
    ...pickDisplayMetadata(metadata),
    clientId: metadata.clientId,
    clientName: metadata.clientName,
    redirectUris,
    ...capabilities,
    ...capabilities.tokenEndpointAuthMethods.includes("private_key_jwt") ? { clientAssertionKeys } : {}
  };
}
__name(resolveClientIdMetadataDocument, "resolveClientIdMetadataDocument");
var ClientMetadataBodyReadError = class extends Error {
  static {
    __name(this, "ClientMetadataBodyReadError");
  }
};
function readStreamChunk(reader, signal) {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const abort = /* @__PURE__ */ __name(() => {
      reader.cancel().catch(() => void 0);
      reject(new DOMException("Aborted", "AbortError"));
    }, "abort");
    signal.addEventListener("abort", abort, { once: true });
    reader.read().then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
__name(readStreamChunk, "readStreamChunk");
async function readJsonWithSizeLimit(response, maxBytes, signal) {
  const contentLength = response.headers.get("Content-Length");
  if (contentLength !== null) {
    const declaredSize = Number(contentLength);
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      await response.body?.cancel().catch(() => void 0);
      throw new Error(`Client metadata exceeds size limit: ${contentLength} bytes (max ${maxBytes})`);
    }
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Client metadata response body is empty");
  const chunks = [];
  let totalSize = 0;
  while (true) {
    const { done, value } = await readStreamChunk(reader, signal).catch((error) => {
      if (signal.aborted) throw error;
      throw new ClientMetadataBodyReadError(`Client metadata response body could not be read: ${error instanceof Error ? error.message : String(error)}`);
    });
    if (done) break;
    if (!value) continue;
    totalSize += value.length;
    if (totalSize > maxBytes) {
      await reader.cancel().catch(() => void 0);
      throw new Error(`Response exceeded size limit of ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  const bytes = new Uint8Array(totalSize);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let text;
  try {
    text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: false
    }).decode(bytes);
  } catch {
    throw new Error("Client metadata response is not valid UTF-8");
  }
  try {
    return {
      value: JSON.parse(text),
      text,
      bytes
    };
  } catch {
    throw new Error("Client metadata response is not valid JSON");
  }
}
__name(readJsonWithSizeLimit, "readJsonWithSizeLimit");
function fetchCimdOrigin(metadataUrl, signal) {
  return fetch(metadataUrl, {
    headers: {
      Accept: "application/json",
      "Cache-Control": "no-store",
      "User-Agent": OUTBOUND_USER_AGENT
    },
    signal,
    cache: "no-store",
    redirect: "manual"
  });
}
__name(fetchCimdOrigin, "fetchCimdOrigin");
async function openCimdCache() {
  if (typeof caches === "undefined") return void 0;
  try {
    return await caches.open(CIMD_CACHE_NAME);
  } catch {
    return;
  }
}
__name(openCimdCache, "openCimdCache");
function cacheTtlSeconds(response) {
  const cacheControl = response.headers.get("Cache-Control");
  if (cacheControl === null || /(?:^|,)\s*(?:no-cache|no-store|private)\b/i.test(cacheControl)) return void 0;
  const directive = /(?:^|,)\s*s-maxage\s*=\s*"?(\d+)/i.exec(cacheControl) ?? /(?:^|,)\s*max-age\s*=\s*"?(\d+)/i.exec(cacheControl);
  if (!directive) return void 0;
  const ttl = Math.min(Number(directive[1]), CIMD_CACHE_MAX_TTL_SECONDS);
  return ttl > 0 ? ttl : void 0;
}
__name(cacheTtlSeconds, "cacheTtlSeconds");
async function cacheValidatedDocument(cache, metadataUrl, response, bytes) {
  if (!cache) return;
  const ttl = cacheTtlSeconds(response);
  if (ttl === void 0) return;
  const headers = new Headers({ "Cache-Control": `public, max-age=${ttl}` });
  for (const name of [
    "Content-Type",
    "ETag",
    "Last-Modified"
  ]) {
    const value = response.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  try {
    await cache.put(metadataUrl, new Response(bytes, {
      status: 200,
      headers
    }));
  } catch {
  }
}
__name(cacheValidatedDocument, "cacheValidatedDocument");
async function tryResolveFromCache(cache, metadataUrl, server, signal) {
  let cached2;
  try {
    cached2 = await cache?.match(metadataUrl);
  } catch {
    return;
  }
  if (!cached2) return void 0;
  try {
    const { value } = await readJsonWithSizeLimit(cached2, CIMD_MAX_SIZE_BYTES, signal);
    return resolveClientIdMetadataDocument(metadataUrl, value, server);
  } catch (error) {
    if (signal.aborted) throw error;
    try {
      await cache?.delete(metadataUrl);
    } catch {
    }
    return;
  }
}
__name(tryResolveFromCache, "tryResolveFromCache");
function isOriginOutageStatus(status) {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}
__name(isOriginOutageStatus, "isOriginOutageStatus");
async function lastGoodKey(metadataUrl) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(metadataUrl));
  return `${CIMD_LAST_GOOD_KEY_PREFIX}${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
__name(lastGoodKey, "lastGoodKey");
function parseLastGoodDocument(value) {
  if (typeof value !== "object" || value === null) return void 0;
  const { document, storedAt } = value;
  if (typeof document !== "string" || typeof storedAt !== "number") return void 0;
  return {
    document,
    storedAt
  };
}
__name(parseLastGoodDocument, "parseLastGoodDocument");
async function saveLastGoodDocument(store, metadataUrl, document, maxAgeSeconds) {
  const now = Math.floor(Date.now() / 1e3);
  try {
    const key = await lastGoodKey(metadataUrl);
    const stored = parseLastGoodDocument(await store.get(key, { type: "json" }));
    const rewriteAfter = Math.min(CIMD_LAST_GOOD_REWRITE_SECONDS, maxAgeSeconds / 2);
    if (stored?.document === document && now - stored.storedAt < rewriteAfter) return;
    const value = {
      document,
      storedAt: now
    };
    await store.put(key, JSON.stringify(value), { expirationTtl: maxAgeSeconds });
  } catch {
  }
}
__name(saveLastGoodDocument, "saveLastGoodDocument");
async function deleteLastGoodDocument(store, metadataUrl) {
  try {
    await store.delete(await lastGoodKey(metadataUrl));
  } catch {
  }
}
__name(deleteLastGoodDocument, "deleteLastGoodDocument");
async function tryResolveLastGood(store, cache, metadataUrl, server, maxAgeSeconds) {
  try {
    const stored = parseLastGoodDocument(await store.get(await lastGoodKey(metadataUrl), { type: "json" }));
    if (!stored) return void 0;
    const remaining = stored.storedAt + maxAgeSeconds - Math.floor(Date.now() / 1e3);
    if (!(remaining > 0)) return void 0;
    const bytes = new TextEncoder().encode(stored.document);
    if (bytes.byteLength > CIMD_MAX_SIZE_BYTES) return void 0;
    const resolved = resolveClientIdMetadataDocument(metadataUrl, JSON.parse(stored.document), server);
    const cacheHeaders = { "Cache-Control": `public, max-age=${Math.min(CIMD_LAST_GOOD_CACHE_SECONDS, remaining)}` };
    await cacheValidatedDocument(cache, metadataUrl, new Response(null, { headers: cacheHeaders }), bytes);
    return {
      resolved,
      storedAt: stored.storedAt
    };
  } catch {
    return;
  }
}
__name(tryResolveLastGood, "tryResolveLastGood");
async function fetchClientIdMetadataDocument(metadataUrl, server, store, fallback = true) {
  validateClientIdentifierUrl(metadataUrl);
  const options = fallback === true ? {} : fallback;
  const maxAgeSeconds = options && (!options.eligible || options.eligible(metadataUrl)) ? options.maxAgeSeconds ?? CIMD_LAST_GOOD_TTL_SECONDS : void 0;
  const abortController = new AbortController();
  const timeoutId = setTimeout(() => abortController.abort(), CIMD_FETCH_TIMEOUT_MS);
  const cache = await openCimdCache();
  let originUnavailable = false;
  try {
    const cachedDocument = await tryResolveFromCache(cache, metadataUrl, server, abortController.signal);
    if (cachedDocument) return cachedDocument;
    const response = await fetchCimdOrigin(metadataUrl, abortController.signal).catch((error) => {
      originUnavailable = true;
      throw error;
    });
    if (isRedirectResponse(response)) {
      await response.body?.cancel().catch(() => void 0);
      await deleteLastGoodDocument(store, metadataUrl);
      throw new Error(`Client metadata URL redirects (HTTP ${response.status}); redirects are not followed`);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => void 0);
      originUnavailable = isOriginOutageStatus(response.status);
      if (response.status === 410) await deleteLastGoodDocument(store, metadataUrl);
      throw new Error(`Failed to fetch client metadata: HTTP ${response.status}`);
    }
    const { value, text, bytes } = await readJsonWithSizeLimit(response, CIMD_MAX_SIZE_BYTES, abortController.signal).catch((error) => {
      originUnavailable = error instanceof ClientMetadataBodyReadError;
      throw error;
    });
    const resolved = resolveClientIdMetadataDocument(metadataUrl, value, server);
    clearTimeout(timeoutId);
    await Promise.all([cacheValidatedDocument(cache, metadataUrl, response, bytes), maxAgeSeconds !== void 0 && saveLastGoodDocument(store, metadataUrl, text, maxAgeSeconds)]);
    return resolved;
  } catch (error) {
    const timedOut = abortController.signal.aborted;
    const originError = timedOut ? /* @__PURE__ */ new Error(`Client metadata fetch timed out after ${CIMD_FETCH_TIMEOUT_MS}ms`) : error;
    if (maxAgeSeconds !== void 0 && (timedOut || originUnavailable)) {
      const lastGood = await tryResolveLastGood(store, cache, metadataUrl, server, maxAgeSeconds);
      if (lastGood) {
        const ageSeconds = Math.max(0, Math.floor(Date.now() / 1e3) - lastGood.storedAt);
        const reason = originError instanceof Error ? originError.message : String(originError);
        console.warn(`CIMD origin unavailable for ${metadataUrl}, using copy stored ${ageSeconds}s ago: ${reason}`);
        return lastGood.resolved;
      }
    }
    throw originError;
  } finally {
    clearTimeout(timeoutId);
  }
}
__name(fetchClientIdMetadataDocument, "fetchClientIdMetadataDocument");
function validateIdJagHeader(header, expectedTyp, supportedAlgs) {
  const typ = header.typ;
  if (typeof typ !== "string" || typ !== expectedTyp) return err({
    reason: "invalid_typ",
    got: typ
  });
  const alg = header.alg;
  if (typeof alg !== "string" || alg === "none" || !supportedAlgs.has(alg)) return err({
    reason: "invalid_alg",
    got: alg
  });
  const kidRaw = header.kid;
  return ok({
    typ,
    alg,
    kid: typeof kidRaw === "string" && kidRaw.length > 0 ? kidRaw : void 0
  });
}
__name(validateIdJagHeader, "validateIdJagHeader");
async function resolveTrustedIssuer(input) {
  const { iss, alg, resolver, env, request, clientInfo } = input;
  if (typeof iss !== "string" || iss.length === 0) return err({
    reason: "invalid_claim",
    claim: "iss"
  });
  let resolved;
  try {
    resolved = await resolver({
      iss,
      env,
      request,
      clientInfo
    });
  } catch {
    return err({
      reason: "issuer_not_trusted",
      iss
    });
  }
  if (!resolved) return err({
    reason: "issuer_not_trusted",
    iss
  });
  if (resolved.issuer !== iss) return err({
    reason: "issuer_not_trusted",
    iss
  });
  if (!isWellFormedTrustedIssuer(resolved)) return err({
    reason: "issuer_not_trusted",
    iss
  });
  if (!(resolved.algorithms ?? [EMA_DEFAULT_JWT_ALGORITHM]).includes(alg)) return err({
    reason: "invalid_alg",
    got: alg
  });
  return ok(resolved);
}
__name(resolveTrustedIssuer, "resolveTrustedIssuer");
function isWellFormedTrustedIssuer(issuer) {
  let issuerUrl;
  try {
    issuerUrl = new URL(issuer.issuer);
  } catch {
    return false;
  }
  if (issuerUrl.protocol !== "https:") return false;
  let jwksUrl;
  try {
    jwksUrl = new URL(issuer.jwksUri);
  } catch {
    return false;
  }
  if (jwksUrl.protocol !== "https:") return false;
  const algorithms = issuer.algorithms ?? [EMA_DEFAULT_JWT_ALGORITHM];
  if (algorithms.length === 0) return false;
  for (const alg of algorithms) if (!EMA_SUPPORTED_JWT_ALGORITHMS.has(alg)) return false;
  if (issuer.audience !== void 0) try {
    new URL(issuer.audience);
  } catch {
    return false;
  }
  return true;
}
__name(isWellFormedTrustedIssuer, "isWellFormedTrustedIssuer");
function validateIdJagClaims(input) {
  const { rawClaims, trustedIssuer, expectedAudience, clientId, configuredResource } = input;
  const { now, clockSkewSeconds, maxAssertionLifetimeSeconds } = input;
  const iss = readRequiredString(rawClaims, "iss");
  if (!iss.ok) return iss;
  if (iss.value !== trustedIssuer.issuer) return err({
    reason: "issuer_not_trusted",
    iss: iss.value
  });
  const sub = readRequiredString(rawClaims, "sub");
  if (!sub.ok) return sub;
  const aud = readAudienceClaim(rawClaims);
  if (!aud.ok) return aud;
  for (const claim of ["authorization_details", "cnf"]) if (rawClaims[claim] !== void 0) return err({
    reason: "unsupported_claim",
    claim
  });
  const resource = rawClaims.resource === void 0 ? ok(configuredResource) : readRequiredString(rawClaims, "resource");
  if (!resource.ok) return resource;
  const claimClientId = readRequiredString(rawClaims, "client_id");
  if (!claimClientId.ok) return claimClientId;
  const jti = readRequiredString(rawClaims, "jti");
  if (!jti.ok) return jti;
  const exp = readNumericDateClaim(rawClaims, "exp");
  if (!exp.ok) return exp;
  const iat = readNumericDateClaim(rawClaims, "iat");
  if (!iat.ok) return iat;
  if ((Array.isArray(aud.value) ? aud.value[0] : aud.value) !== expectedAudience) return err({
    reason: "aud_mismatch",
    expected: expectedAudience,
    got: aud.value
  });
  if (claimClientId.value !== clientId) return err({
    reason: "client_id_mismatch",
    expected: clientId,
    got: claimClientId.value
  });
  if (!validateResourceUri(resource.value)) return err({
    reason: "resource_invalid",
    resource: resource.value
  });
  if (!resourceMatches(resource.value, configuredResource)) return err({
    reason: "resource_mismatch",
    expected: configuredResource,
    got: resource.value
  });
  if (exp.value + clockSkewSeconds <= now) return err({
    reason: "expired",
    exp: exp.value,
    now
  });
  if (iat.value > now + clockSkewSeconds) return err({
    reason: "iat_in_future",
    iat: iat.value,
    now,
    skew: clockSkewSeconds
  });
  if (rawClaims.nbf !== void 0) {
    const nbf = readNumericDateClaim(rawClaims, "nbf");
    if (!nbf.ok) return nbf;
    if (nbf.value > now + clockSkewSeconds) return err({
      reason: "nbf_in_future",
      nbf: nbf.value,
      now,
      skew: clockSkewSeconds
    });
  }
  const lifetime = exp.value - iat.value;
  if (lifetime > maxAssertionLifetimeSeconds + clockSkewSeconds) return err({
    reason: "lifetime_too_long",
    lifetime,
    max: maxAssertionLifetimeSeconds
  });
  let scope;
  let assertionScopes = [];
  if (rawClaims.scope !== void 0) {
    const parsed = readRequiredString(rawClaims, "scope");
    if (!parsed.ok) return parsed;
    const tokens2 = parsed.value.split(" ").filter(Boolean);
    for (const token of tokens2) if (!isValidOAuthScopeToken(token)) return err({
      reason: "invalid_claim",
      claim: "scope"
    });
    scope = parsed.value;
    assertionScopes = tokens2;
  }
  return ok({
    claims: {
      ...rawClaims,
      iss: iss.value,
      sub: sub.value,
      aud: aud.value,
      resource: resource.value,
      client_id: claimClientId.value,
      jti: jti.value,
      exp: exp.value,
      iat: iat.value,
      scope
    },
    resource: resource.value,
    assertionScopes
  });
}
__name(validateIdJagClaims, "validateIdJagClaims");
function parseEmaScopeParam(scope, assertionScopes) {
  let requested;
  if (scope === void 0) requested = [...assertionScopes];
  else if (typeof scope === "string") {
    const tokens2 = scope.split(" ").filter(Boolean);
    for (const token of tokens2) if (!isValidOAuthScopeToken(token)) return err({ reason: "invalid_scope_param" });
    requested = tokens2;
  } else if (Array.isArray(scope) && scope.every((value) => typeof value === "string")) {
    requested = [];
    for (const part of scope) {
      const tokens2 = part.split(" ").filter(Boolean);
      for (const token of tokens2) if (!isValidOAuthScopeToken(token)) return err({ reason: "invalid_scope_param" });
      requested.push(...tokens2);
    }
  } else return err({ reason: "invalid_scope_param" });
  if (assertionScopes.length > 0) {
    const allowed = new Set(assertionScopes);
    requested = requested.filter((token) => allowed.has(token));
  }
  return ok(requested);
}
__name(parseEmaScopeParam, "parseEmaScopeParam");
function validateEmaMapperResult(result) {
  if (result === null) return err({ reason: "mapper_denied" });
  if (typeof result !== "object") return err({ reason: "invalid_mapped_user" });
  const r = result;
  if (typeof r.userId !== "string" || r.userId.length === 0 || r.userId.includes(":")) return err({ reason: "invalid_mapped_user" });
  if (!Array.isArray(r.scope) || !r.scope.every((s) => typeof s === "string" && isValidOAuthScopeToken(s))) return err({ reason: "invalid_mapped_scope" });
  if (!("props" in r) || r.props === void 0) return err({ reason: "invalid_mapped_props" });
  if (r.accessTokenTTL !== void 0) {
    if (typeof r.accessTokenTTL !== "number" || !Number.isFinite(r.accessTokenTTL) || r.accessTokenTTL <= 0) return err({ reason: "invalid_mapped_ttl" });
  }
  return ok({
    userId: r.userId,
    scope: r.scope,
    props: r.props,
    metadata: r.metadata,
    accessTokenTTL: r.accessTokenTTL
  });
}
__name(validateEmaMapperResult, "validateEmaMapperResult");
function computeEmaAccessTokenTTL(input) {
  const { configuredDefaultSeconds, assertionExp, mapperTtl, now, minTtlSeconds } = input;
  if (assertionExp - now <= 0) return err({ reason: "assertion_expired_after_processing" });
  const ttl = mapperTtl ?? configuredDefaultSeconds;
  if (ttl < minTtlSeconds) return err({ reason: "invalid_mapped_ttl" });
  return ok(ttl);
}
__name(computeEmaAccessTokenTTL, "computeEmaAccessTokenTTL");
function readRequiredString(claims, claimName) {
  const value = claims[claimName];
  if (typeof value !== "string" || value.length === 0) return err({
    reason: "invalid_claim",
    claim: claimName
  });
  return ok(value);
}
__name(readRequiredString, "readRequiredString");
function readAudienceClaim(claims) {
  const aud = claims.aud;
  if (typeof aud === "string" && aud.length > 0) return ok(aud);
  if (Array.isArray(aud) && aud.length === 1 && typeof aud[0] === "string" && aud[0].length > 0) return ok(aud);
  return err({
    reason: "invalid_claim",
    claim: "aud"
  });
}
__name(readAudienceClaim, "readAudienceClaim");
function readNumericDateClaim(claims, claimName) {
  const value = claims[claimName];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return err({
    reason: "invalid_claim",
    claim: claimName
  });
  return ok(value);
}
__name(readNumericDateClaim, "readNumericDateClaim");
var TRANSACTION_TTL_SECONDS = 600;
var DEFAULT_COOKIE_PREFIX = "__Host-oauth-";
var DEFAULT_REMEMBER_SECONDS = 720 * 60 * 60;
var MIN_SECRET_LENGTH = 32;
var MAX_APPROVALS_COOKIE_BYTES = 3800;
var TRANSACTION_COOKIE_VALUE = /^[0-9a-f]{64}$/;
var APPROVALS_COOKIE_VALUE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
function consentCookies(prefix = DEFAULT_COOKIE_PREFIX) {
  if (typeof prefix !== "string" || !prefix.startsWith("__Host-") || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(prefix)) throw new TypeError('cookiePrefix must start with "__Host-" and contain only cookie-name characters');
  return {
    consent: `${prefix}consent`,
    upstream: `${prefix}upstream`,
    approvals: `${prefix}approvals`
  };
}
__name(consentCookies, "consentCookies");
function validateRememberConsentOptions(options) {
  if (typeof options !== "object" || options === null) throw new TypeError("remember must be an object with a secret");
  if (typeof options.secret !== "string" || options.secret.length < MIN_SECRET_LENGTH) throw new TypeError(`remember.secret must be a string of at least ${MIN_SECRET_LENGTH} characters`);
  const maxAge = options.maxAgeSeconds;
  if (maxAge !== void 0 && (!Number.isInteger(maxAge) || maxAge <= 0)) throw new TypeError("remember.maxAgeSeconds must be a positive integer");
  if (options.subject !== void 0 && (typeof options.subject !== "string" || options.subject.length === 0)) throw new TypeError("remember.subject must be a non-empty string");
}
__name(validateRememberConsentOptions, "validateRememberConsentOptions");
function describeConsent(client, request, isClientIdMetadataDocument) {
  const redirectHost = new URL(request.redirectUri).hostname || request.redirectUri;
  return {
    clientId: request.clientId,
    clientName: client?.clientName?.trim() ? client.clientName : request.clientId,
    ...isClientIdMetadataDocument ? { clientDomain: new URL(request.clientId).hostname } : {},
    ...client?.clientUri ? { clientUri: client.clientUri } : {},
    ...client?.logoUri ? { logoUri: client.logoUri } : {},
    redirectUri: request.redirectUri,
    redirectHost,
    redirectIsLoopback: isLoopbackHostname(redirectHost),
    scope: [...request.scope]
  };
}
__name(describeConsent, "describeConsent");
async function beginConsent(kv, cookies, request) {
  const { handle: handle2, hash, binding } = await createTransaction(kv, {
    kind: "consent",
    request
  });
  return {
    handle: handle2,
    headers: new Headers({
      "Set-Cookie": bindingCookie(transactionCookieName(cookies.consent, hash), binding, TRANSACTION_TTL_SECONDS),
      "Cache-Control": "no-store",
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY"
    })
  };
}
__name(beginConsent, "beginConsent");
async function approveConsent(kv, cookies, supportedScopes, request, handle2, options = {}) {
  if (options.remember !== void 0) validateRememberConsentOptions(options.remember);
  const transaction = await openTransaction(kv, request, cookies.consent, handle2, "consent");
  let approved = transaction.record.request;
  if (options.scope !== void 0) {
    const supported = supportedScopes ? new Set(supportedScopes) : void 0;
    const valid = /* @__PURE__ */ __name((scope) => typeof scope === "string" && isValidOAuthScopeToken(scope) && (!supported || supported.has(scope)), "valid");
    if (!Array.isArray(options.scope) || !options.scope.every(valid)) throw new AuthorizationError("invalid_scope", { description: "Approved scopes must be ones this server supports" });
    approved = {
      ...approved,
      scope: [...new Set(options.scope)]
    };
  }
  await transaction.consume();
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", clearCookie(transaction.cookieName));
  if (options.remember) headers.append("Set-Cookie", await rememberApproval(cookies, request, approved, options.remember));
  return {
    request: approved,
    headers
  };
}
__name(approveConsent, "approveConsent");
async function denyConsent(kv, cookies, request, handle2, options = {}) {
  const transaction = await openTransaction(kv, request, cookies.consent, handle2, "consent");
  await transaction.consume();
  const record = transaction.record;
  const redirectTo = authorizationErrorRedirect(record.request, "access_denied", options.description);
  const headers = new Headers({
    "Cache-Control": "no-store",
    Location: redirectTo
  });
  headers.append("Set-Cookie", clearCookie(transaction.cookieName));
  return {
    request: record.request,
    redirectTo,
    headers
  };
}
__name(denyConsent, "denyConsent");
async function isConsentRemembered(cookies, request, authRequest, remember) {
  validateRememberConsentOptions(remember);
  const approvals = await readApprovals(cookies, request, remember.secret);
  const key = await approvalKey(authRequest, remember.subject);
  const now = Math.floor(Date.now() / 1e3);
  const approval = approvals.find((entry) => entry.k === key && entry.e > now);
  if (!approval) return false;
  const approvedScopes = new Set(approval.s);
  return authRequest.scope.every((scope) => approvedScopes.has(scope));
}
__name(isConsentRemembered, "isConsentRemembered");
async function beginUpstream(kv, cookies, request, options = {}) {
  const { handle: handle2, hash, binding } = await createTransaction(kv, {
    kind: "upstream",
    request,
    data: options.data
  });
  const headers = options.headers ?? new Headers();
  headers.append("Set-Cookie", bindingCookie(transactionCookieName(cookies.upstream, hash), binding, TRANSACTION_TTL_SECONDS));
  headers.set("Cache-Control", "no-store");
  return {
    state: handle2,
    headers
  };
}
__name(beginUpstream, "beginUpstream");
async function finishUpstream(kv, cookies, request) {
  const state = new URL(request.url).searchParams.get("state");
  if (!state) throw new AuthorizationError("invalid_request", { description: "Missing state parameter" });
  const transaction = await openTransaction(kv, request, cookies.upstream, state, "upstream");
  await transaction.consume();
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", clearCookie(transaction.cookieName));
  return {
    request: transaction.record.request,
    data: transaction.record.data,
    headers
  };
}
__name(finishUpstream, "finishUpstream");
async function createTransaction(kv, record) {
  const handle2 = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await sha256Hex(handle2);
  const binding = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const bindingHash = await sha256Hex(binding);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const storedRecord = {
    ...record,
    bindingHash
  };
  const sealed = await crypto.subtle.encrypt({
    name: "AES-GCM",
    iv
  }, await transactionKey(handle2), new TextEncoder().encode(JSON.stringify(storedRecord)));
  await kv.put(`transaction:${hash}`, `${base64url(iv)}.${base64url(new Uint8Array(sealed))}`, { expirationTtl: TRANSACTION_TTL_SECONDS });
  return {
    handle: handle2,
    hash,
    binding
  };
}
__name(createTransaction, "createTransaction");
async function openTransaction(kv, request, cookieBase, handle2, kind) {
  if (typeof handle2 !== "string" || handle2.length === 0) throw new AuthorizationError("invalid_request", { description: "Missing transaction handle" });
  const hash = await sha256Hex(handle2);
  const cookieName = transactionCookieName(cookieBase, hash);
  const bound = readCookie(request, cookieName, TRANSACTION_COOKIE_VALUE);
  if (!bound) throw new AuthorizationError("invalid_request", { description: "This authorization was not started in this browser; start again" });
  const key = `transaction:${hash}`;
  const expired = new AuthorizationError("invalid_request", { description: "This authorization expired or was already used; start again" });
  const stored = await kv.get(key);
  if (!stored) throw expired;
  let record;
  try {
    const [iv, sealed] = stored.split(".");
    const plain = await crypto.subtle.decrypt({
      name: "AES-GCM",
      iv: fromBase64url(iv)
    }, await transactionKey(handle2), fromBase64url(sealed));
    record = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw expired;
  }
  if (record.kind !== kind || typeof record.bindingHash !== "string") throw expired;
  const boundHash = await sha256Hex(bound);
  if (!timingSafeEqual(record.bindingHash, boundHash)) throw new AuthorizationError("invalid_request", { description: "This authorization belongs to a different browser session; start again" });
  return {
    record,
    cookieName,
    consume: /* @__PURE__ */ __name(() => kv.delete(key), "consume")
  };
}
__name(openTransaction, "openTransaction");
async function transactionKey(handle2) {
  const material = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`oauth-transaction-key:${handle2}`));
  return crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt", "decrypt"]);
}
__name(transactionKey, "transactionKey");
function transactionCookieName(base, hash) {
  return `${base}-${hash.slice(0, 16)}`;
}
__name(transactionCookieName, "transactionCookieName");
async function rememberApproval(cookies, request, approved, remember) {
  const maxAge = remember.maxAgeSeconds ?? DEFAULT_REMEMBER_SECONDS;
  const now = Math.floor(Date.now() / 1e3);
  const key = await approvalKey(approved, remember.subject);
  const approvals = (await readApprovals(cookies, request, remember.secret)).filter((entry) => entry.e > now && entry.k !== key);
  approvals.push({
    k: key,
    s: approved.scope,
    e: now + maxAge
  });
  let value = await signApprovals(approvals, remember.secret);
  while (value.length > MAX_APPROVALS_COOKIE_BYTES && approvals.length > 1) {
    approvals.shift();
    value = await signApprovals(approvals, remember.secret);
  }
  const cookieMaxAge = Math.max(...approvals.map((entry) => entry.e)) - now;
  return `${cookies.approvals}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${cookieMaxAge}`;
}
__name(rememberApproval, "rememberApproval");
async function readApprovals(cookies, request, secret) {
  const value = readCookie(request, cookies.approvals, APPROVALS_COOKIE_VALUE);
  if (!value) return [];
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return [];
  const key = await hmacKey(secret);
  let valid = false;
  try {
    valid = await crypto.subtle.verify("HMAC", key, fromBase64url(signature), new TextEncoder().encode(payload));
  } catch {
    return [];
  }
  if (!valid) return [];
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64url(payload)));
    return Array.isArray(parsed) ? parsed.filter(isApproval) : [];
  } catch {
    return [];
  }
}
__name(readApprovals, "readApprovals");
async function signApprovals(approvals, secret) {
  const payload = base64url(new TextEncoder().encode(JSON.stringify(approvals)));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}
__name(signApprovals, "signApprovals");
function isApproval(value) {
  if (!value || typeof value !== "object") return false;
  const entry = value;
  return typeof entry.k === "string" && typeof entry.e === "number" && Array.isArray(entry.s) && entry.s.every((scope) => typeof scope === "string");
}
__name(isApproval, "isApproval");
async function approvalKey(request, subject) {
  const material = JSON.stringify([
    request.clientId,
    request.redirectUri,
    request.resource ?? null,
    subject ?? null
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return base64url(new Uint8Array(digest));
}
__name(approvalKey, "approvalKey");
function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {
    name: "HMAC",
    hash: "SHA-256"
  }, false, ["sign", "verify"]);
}
__name(hmacKey, "hmacKey");
function bindingCookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}
__name(bindingCookie, "bindingCookie");
function clearCookie(name) {
  return `${name}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
}
__name(clearCookie, "clearCookie");
function trimLeadingAsciiOws(value) {
  let start = 0;
  while (start < value.length && (value.charCodeAt(start) === 32 || value.charCodeAt(start) === 9)) start++;
  return start === 0 ? value : value.slice(start);
}
__name(trimLeadingAsciiOws, "trimLeadingAsciiOws");
function trimTrailingAsciiOws(value) {
  let end = value.length;
  while (end > 0 && (value.charCodeAt(end - 1) === 32 || value.charCodeAt(end - 1) === 9)) end--;
  return end === value.length ? value : value.slice(0, end);
}
__name(trimTrailingAsciiOws, "trimTrailingAsciiOws");
function readCookie(request, name, valid) {
  const header = request.headers.get("Cookie");
  if (!header) return void 0;
  let found;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (trimLeadingAsciiOws(part.slice(0, separator)) !== name) continue;
    if (found !== void 0) return void 0;
    const value = trimTrailingAsciiOws(part.slice(separator + 1));
    if (!valid.test(value)) return void 0;
    found = value;
  }
  return found;
}
__name(readCookie, "readCookie");
function toHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(toHex, "toHex");
async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}
__name(sha256Hex, "sha256Hex");
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}
__name(timingSafeEqual, "timingSafeEqual");
function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(base64url, "base64url");
function fromBase64url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
__name(fromBase64url, "fromBase64url");
var PROTECTED_RESOURCE_WELL_KNOWN_PREFIX = "/.well-known/oauth-protected-resource";
var NO_CACHE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache"
};
var BASIC_AUTH_CHALLENGE = 'Basic realm="OAuth"';
if (!(typeof Cloudflare !== "undefined" && Cloudflare.compatibilityFlags?.global_fetch_strictly_public === true)) console.warn(`CIMD (Client ID Metadata Document) is disabled: add '"compatibility_flags": ["global_fetch_strictly_public"]' to your wrangler.jsonc to enable. See: https://developers.cloudflare.com/workers/configuration/compatibility-flags/#global-fetch-strictly-public`);
var HandlerType = /* @__PURE__ */ (function(HandlerType$1) {
  HandlerType$1[HandlerType$1["EXPORTED_HANDLER"] = 0] = "EXPORTED_HANDLER";
  HandlerType$1[HandlerType$1["WORKER_ENTRYPOINT"] = 1] = "WORKER_ENTRYPOINT";
  return HandlerType$1;
})(HandlerType || {});
var GrantType = /* @__PURE__ */ (function(GrantType$1) {
  GrantType$1["AUTHORIZATION_CODE"] = "authorization_code";
  GrantType$1["REFRESH_TOKEN"] = "refresh_token";
  GrantType$1["TOKEN_EXCHANGE"] = "urn:ietf:params:oauth:grant-type:token-exchange";
  GrantType$1["JWT_BEARER"] = "urn:ietf:params:oauth:grant-type:jwt-bearer";
  return GrantType$1;
})({});
var DEFAULT_AUTHORIZE_PATH = "/authorize";
var DEFAULT_TOKEN_PATH = "/oauth/token";
function toPublicClientInfo(client) {
  const { authMethodExplicit: _explicit, registrationExpiresAt: _expiry, tokenEndpointAuthMethods: _methods, clientAssertionKeys: _keys, ...publicClient } = client;
  return publicClient;
}
__name(toPublicClientInfo, "toPublicClientInfo");
var CLIENT_AUTHENTICATION_PARAMETERS = /* @__PURE__ */ new Set([
  "client_id",
  "client_secret",
  "client_assertion",
  "client_assertion_type"
]);
function isClientAuthMethodAllowed(client, presentedMethod, isClientMetadataDocument) {
  if (presentedMethod === client.tokenEndpointAuthMethod) return true;
  if (isClientMetadataDocument && client.tokenEndpointAuthMethods?.includes(presentedMethod)) return true;
  const isSecretMethod = /* @__PURE__ */ __name((method) => method === "client_secret_basic" || method === "client_secret_post", "isSecretMethod");
  return !isClientMetadataDocument && client.authMethodExplicit === void 0 && isSecretMethod(client.tokenEndpointAuthMethod) && isSecretMethod(presentedMethod);
}
__name(isClientAuthMethodAllowed, "isClientAuthMethodAllowed");
var OAuthProvider = class {
  static {
    __name(this, "OAuthProvider");
  }
  #impl;
  /**
  * Creates a new OAuth provider instance
  * @param options - Configuration options for the provider
  */
  constructor(options) {
    this.#impl = new OAuthProviderImpl(options);
  }
  /**
  * Main fetch handler for the Worker
  * Routes requests to the appropriate handler based on the URL
  * @param request - The HTTP request
  * @param env - Cloudflare Worker environment variables
  * @param ctx - Cloudflare Worker execution context
  * @returns A Promise resolving to an HTTP Response
  */
  fetch(request, env, ctx) {
    return this.#impl.fetch(request, env, ctx);
  }
  /**
  * Purges expired and orphaned data from the KV namespace.
  * Can be called directly from a scheduled handler without needing a request context.
  *
  * @param env - Cloudflare Worker environment variables (must include OAUTH_KV binding)
  * @param options - Optional configuration for batch size and which purge types to enable
  * @returns Statistics about what was checked and purged
  */
  purgeExpiredData(env, options) {
    return this.#impl.createOAuthHelpers(env).purgeExpiredData(options);
  }
};
var OAuthProviderImpl = class {
  static {
    __name(this, "OAuthProviderImpl");
  }
  /**
  * Creates a new OAuth provider instance
  * @param options - Configuration options for the provider
  */
  constructor(options) {
    this.errorResponses = /* @__PURE__ */ new WeakSet();
    this.typedApiHandlers = [];
    this.typedDefaultHandler = "authorizationServer" in options ? void 0 : this.validateHandler(options.defaultHandler, "defaultHandler");
    const roleBased = "authorizationServer" in options;
    if (!roleBased && "resourceMatchOriginOnly" in options) throw new TypeError("resourceMatchOriginOnly was removed in 1.0. Configure resourceMetadata.resource; audiences are compared exactly against that canonical resource. See the migration guide.");
    let normalizedOptions;
    let configuredResourceServers;
    if (roleBased) {
      const { authorizationServer: authorizationServer$1, ...commonOptions } = options;
      this.validateAuthorizationServerIssuer(authorizationServer$1.issuer);
      this.explicitIssuer = authorizationServer$1.issuer;
      const issuerBase = authorizationServer$1.issuer.replace(/\/+$/, "");
      normalizedOptions = {
        ...commonOptions,
        authorizeEndpoint: authorizationServer$1.authorizeEndpoint ?? `${issuerBase}${DEFAULT_AUTHORIZE_PATH}`,
        tokenEndpoint: authorizationServer$1.tokenEndpoint ?? `${issuerBase}${DEFAULT_TOKEN_PATH}`,
        clientRegistrationEndpoint: authorizationServer$1.clientRegistrationEndpoint
      };
      const declared = authorizationServer$1.resources;
      if (!Array.isArray(declared) || declared.length === 0 || declared.some((value) => typeof value !== "string")) throw new TypeError("resources must list at least one canonical protected resource identifier");
      const duplicate = declared.find((resource, index) => declared.slice(0, index).some((earlier) => isExactResource(earlier, resource)));
      if (duplicate !== void 0) throw new TypeError(`resources must be unique; duplicate ${duplicate}`);
      configuredResourceServers = declared.map((resource) => ({ resourceMetadata: { resource } }));
    } else {
      this.explicitIssuer = void 0;
      normalizedOptions = options;
      configuredResourceServers = [{
        resourceMetadata: withRequiredScopes(options.resourceMetadata, options.requiredScopes),
        resolveExternalToken: options.resolveExternalToken
      }];
    }
    this.options = {
      accessTokenTTL: DEFAULT_ACCESS_TOKEN_TTL,
      refreshTokenTTL: DEFAULT_REFRESH_TOKEN_TTL,
      clientRegistrationTTL: DEFAULT_CLIENT_REGISTRATION_TTL,
      onError: /* @__PURE__ */ __name(({ status, code, description }) => console.warn(`OAuth error response: ${status} ${code} - ${description}`), "onError"),
      ...normalizedOptions
    };
    this.validateEndpoint(this.options.authorizeEndpoint, "authorizeEndpoint");
    this.validateEndpoint(this.options.tokenEndpoint, "tokenEndpoint");
    this.consentCookies = consentCookies(this.options.cookiePrefix);
    if (this.options.clientRegistrationEndpoint) this.validateEndpoint(this.options.clientRegistrationEndpoint, "clientRegistrationEndpoint");
    if (roleBased) this.validateAuthorizationServerRouteIsolation();
    this.resourceServers = configuredResourceServers.map(({ resourceMetadata, resolveExternalToken }) => {
      const metadata = this.snapshotResourceMetadata(resourceMetadata);
      this.validateResourceMetadataOptions(metadata);
      return {
        resourceMetadata: metadata,
        resolveExternalToken
      };
    });
    for (const [index, server] of this.resourceServers.entries()) if (this.resourceServers.slice(0, index).some((other) => isExactResource(other.resourceMetadata.resource, server.resourceMetadata.resource))) throw new TypeError(`resources must be unique; duplicate ${server.resourceMetadata.resource}`);
    if (!roleBased) {
      const legacyOptions = options;
      const hasSingleHandlerConfig = !!(legacyOptions.apiRoute && legacyOptions.apiHandler);
      const hasMultiHandlerConfig = !!legacyOptions.apiHandlers;
      if (hasSingleHandlerConfig && hasMultiHandlerConfig) throw new TypeError("Cannot use both apiRoute/apiHandler and apiHandlers. Use either apiRoute + apiHandler OR apiHandlers, not both.");
      if (!hasSingleHandlerConfig && !hasMultiHandlerConfig) throw new TypeError("Must provide either apiRoute + apiHandler OR apiHandlers. No API route configuration provided.");
      const resourceServer = this.resourceServers[0];
      if (hasSingleHandlerConfig) {
        const handler = this.validateHandler(legacyOptions.apiHandler, "apiHandler");
        (Array.isArray(legacyOptions.apiRoute) ? legacyOptions.apiRoute : [legacyOptions.apiRoute]).forEach((route, index) => {
          this.validateEndpoint(route, Array.isArray(legacyOptions.apiRoute) ? `apiRoute[${index}]` : "apiRoute");
          this.typedApiHandlers.push({
            route,
            handler,
            resourceServer
          });
        });
      } else for (const [route, rawHandler] of Object.entries(legacyOptions.apiHandlers)) {
        this.validateEndpoint(route, `apiHandlers key: ${route}`);
        const handler = this.validateHandler(rawHandler, `apiHandlers[${route}]`);
        this.typedApiHandlers.push({
          route,
          handler,
          resourceServer
        });
      }
      for (const { route } of this.typedApiHandlers) this.assertRouteCoveredByResource(route, resourceServer.resourceMetadata.resource);
    }
    const resources = this.resourceServers.map((server) => server.resourceMetadata.resource);
    const soleResource = resources.length === 1 ? resources[0] : void 0;
    const authorizationServer = roleBased ? options.authorizationServer : void 0;
    this.configuredDefaultAuthorizationResource = authorizationServer?.defaultResource ?? soleResource;
    this.configuredLegacyGrantResource = authorizationServer?.legacyGrantResource ?? soleResource;
    if (roleBased) {
      this.getDefaultAuthorizationResource();
      this.getLegacyGrantResource();
    }
    if (!isValidAccessTokenTTL(this.options.accessTokenTTL)) throw new TypeError(`accessTokenTTL must be an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds (Cloudflare KV's minimum expiration window).`);
    if (this.options.refreshTokenIdleTTL !== void 0 && !isValidAccessTokenTTL(this.options.refreshTokenIdleTTL)) throw new TypeError(`refreshTokenIdleTTL must be an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds (Cloudflare KV's minimum expiration window).`);
    if (this.options.allowPlainPKCE) throw new TypeError("allowPlainPKCE has been removed: MCP and OAuth 2.1 clients use S256 PKCE.");
    if (this.options.allowImplicitFlow) throw new TypeError("allowImplicitFlow has been removed: OAuth 2.1 and MCP use the authorization code flow with PKCE.");
    if (this.options.refreshTokenTTL !== void 0 && !isValidRefreshTokenTTL(this.options.refreshTokenTTL)) throw new TypeError(`refreshTokenTTL must be 0 (no refresh tokens), undefined (no expiry), or an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds (Cloudflare KV's minimum expiration window).`);
    if (this.options.clientRegistrationTTL !== void 0 && !isValidAccessTokenTTL(this.options.clientRegistrationTTL)) throw new TypeError(`clientRegistrationTTL must be undefined (no expiry) or an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds (Cloudflare KV's minimum expiration window).`);
    const cimdFallback = this.options.clientIdMetadataDocumentFallback;
    const cimdFallbackOptions = typeof cimdFallback === "object" ? cimdFallback : {};
    if (cimdFallbackOptions.maxAgeSeconds !== void 0 && !isValidAccessTokenTTL(cimdFallbackOptions.maxAgeSeconds)) throw new TypeError(`clientIdMetadataDocumentFallback.maxAgeSeconds must be an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds (Cloudflare KV's minimum expiration window).`);
    if (cimdFallbackOptions.eligible !== void 0 && typeof cimdFallbackOptions.eligible !== "function") throw new TypeError("clientIdMetadataDocumentFallback.eligible must be a function");
    this.serverCapabilities = buildOAuthServerCapabilities({
      allowTokenExchangeGrant: !!this.options.allowTokenExchangeGrant,
      enterpriseManagedAuthorization: !!this.options.enterpriseManagedAuthorization,
      allowPrivateUseRedirectUris: this.options.allowPrivateUseRedirectUris === true
    });
    validateAuthorizationServerScopes(this.options.scopesSupported);
    this.validateEmaOptions(this.options.enterpriseManagedAuthorization);
    if (this.options.enterpriseManagedAuthorization) {
      this.jwksProvider = createDefaultJwksProvider({ cacheTtlSeconds: this.options.enterpriseManagedAuthorization.jwksCacheTtlSeconds });
      this.jtiStore = createKvJtiStore();
    }
    if (this.options.clientIdMetadataDocumentEnabled) this.clientAssertionVerifier = createClientAssertionVerifier();
  }
  /**
  * Validates that an endpoint is either an absolute path or a full URL
  * @param endpoint - The endpoint to validate
  * @param name - The name of the endpoint property for error messages
  * @throws TypeError if the endpoint is invalid
  */
  validateEndpoint(endpoint, name) {
    if (this.isPath(endpoint)) {
      if (!endpoint.startsWith("/")) throw new TypeError(`${name} path must be an absolute path starting with /`);
      if (this.explicitIssuer && new URL(endpoint, new URL(this.explicitIssuer).origin).hash) throw new TypeError(`${name} must not contain a fragment`);
    } else {
      let parsed;
      try {
        parsed = new URL(endpoint);
      } catch (e) {
        throw new TypeError(`${name} must be either an absolute path starting with / or a valid URL`);
      }
      if (this.explicitIssuer && (!hasAcceptedCanonicalScheme(parsed) || parsed.username || parsed.password || parsed.hash)) throw new TypeError(`${name} must be an absolute HTTPS URL without userinfo or a fragment (http is accepted only on a loopback host)`);
    }
  }
  /** Validate the explicit issuer used to host-gate the role-based AS. */
  validateAuthorizationServerIssuer(issuer) {
    let parsed;
    try {
      parsed = new URL(issuer);
    } catch {
      throw new TypeError("authorizationServer.issuer must be a canonical absolute HTTPS URL");
    }
    if (!validateResourceUri(issuer) || !hasAcceptedCanonicalScheme(parsed) || parsed.username || parsed.password || parsed.search || parsed.hash || foldResourceSchemeAndHost(issuer) !== issuer || parsed.href !== issuer && parsed.origin !== issuer) throw new TypeError("authorizationServer.issuer must be a canonical absolute HTTPS URL (http is accepted only on a loopback host)");
  }
  /**
  * Reject an endpoint another would claim, so it could never be reached. fetch() tries metadata,
  * then token, then registration; the application routes the authorization endpoint. Each check
  * asks the predicate fetch() dispatches on, so it agrees with routing (metadata ignores the
  * query, for one).
  */
  validateAuthorizationServerRouteIsolation() {
    const issuerUrl = new URL(this.explicitIssuer);
    const tokenUrl = new URL(this.getFullEndpointUrl(this.options.tokenEndpoint, issuerUrl));
    if (this.isAuthorizationServerMetadataRequest(tokenUrl)) throw new TypeError("tokenEndpoint must not collide with the authorization server metadata endpoint");
    const authorizeUrl = new URL(this.getFullEndpointUrl(this.options.authorizeEndpoint, issuerUrl));
    if (this.isAuthorizationServerMetadataRequest(authorizeUrl)) throw new TypeError("authorizeEndpoint must not collide with the authorization server metadata endpoint");
    if (this.isTokenEndpoint(authorizeUrl)) throw new TypeError("authorizeEndpoint must not collide with tokenEndpoint");
    if (!this.options.clientRegistrationEndpoint) return;
    if (this.isClientRegistrationEndpoint(authorizeUrl)) throw new TypeError("authorizeEndpoint must not collide with clientRegistrationEndpoint");
    const registrationUrl = new URL(this.getFullEndpointUrl(this.options.clientRegistrationEndpoint, issuerUrl));
    if (this.isTokenEndpoint(registrationUrl)) throw new TypeError("clientRegistrationEndpoint must not collide with tokenEndpoint");
    if (this.isAuthorizationServerMetadataRequest(registrationUrl)) throw new TypeError("clientRegistrationEndpoint must not collide with the authorization server metadata endpoint");
  }
  /**
  * A protected route must be the canonical resource path or a path-boundary descendant of
  * it. Anything else can never validate a token, because every token is bound to the
  * canonical resource, so it would be a permanently 401 zone.
  */
  assertRouteCoveredByResource(route, resource) {
    const resourceUrl = new URL(resource);
    let routePath;
    if (this.isPath(route)) routePath = route.split("?")[0];
    else {
      const routeUrl = new URL(route);
      if (routeUrl.origin !== resourceUrl.origin) throw new TypeError(`API route ${route} is not covered by resourceMetadata.resource ${resource}. An absolute protected route must be on the resource's origin.`);
      for (const [name, value] of resourceUrl.searchParams) {
        const routeValues = routeUrl.searchParams.getAll(name);
        if (routeValues.length > 0 && !routeValues.includes(value)) throw new TypeError(`API route ${route} is not covered by resourceMetadata.resource ${resource}. An absolute protected route must carry the resource's query parameters.`);
      }
      routePath = routeUrl.pathname;
    }
    if (isPathDescendant(routePath, resourceUrl.pathname)) return;
    throw new TypeError(`API route ${route} is not covered by resourceMetadata.resource ${resource}. Protected routes must be the canonical resource path or a descendant of it; use ${resourceUrl.origin} as the resource to cover every path on that origin.`);
  }
  /** Resolve a configured policy value to the registry's canonical spelling. */
  resolveConfiguredResourceDefault(resource, name) {
    if (resource === void 0) return void 0;
    const configured = this.findConfiguredResource(resource);
    if (!configured) throw new TypeError(`${name} must name one of the configured protected resources`);
    return configured;
  }
  getDefaultAuthorizationResource() {
    const sole = this.resourceServers.length === 1 ? this.resourceServers[0].resourceMetadata.resource : void 0;
    return this.resolveConfiguredResourceDefault(this.configuredDefaultAuthorizationResource ?? sole, "defaultResource");
  }
  getLegacyGrantResource() {
    const sole = this.resourceServers.length === 1 ? this.resourceServers[0].resourceMetadata.resource : void 0;
    return this.resolveConfiguredResourceDefault(this.configuredLegacyGrantResource ?? sole, "legacyGrantResource");
  }
  /**
  * The audience a stored access token is treated as bound to.
  *
  * A token issued before resource binding has no stored audience. It keeps
  * working at the server-selected migration resource (the sole resource, or
  * `legacyGrantResource` in a multi-resource deployment) until it expires;
  * refresh binds its grant and returns a bound replacement. The client never
  * chooses this destination. Without a migration resource the token is
  * treated as unbound and rejected.
  *
  * The destination is deployment policy, not an issuance-time claim: changing
  * `legacyGrantResource` re-targets every surviving unbound token and grant.
  * Keep it fixed for the length of the migration window.
  */
  resolveStoredTokenAudience(audience) {
    return audience === void 0 ? this.getLegacyGrantResource() : audience;
  }
  /**
  * Validates that a handler is either an ExportedHandler or a class extending WorkerEntrypoint
  * @param handler - The handler to validate
  * @param name - The name of the handler property for error messages
  * @returns The type of the handler (EXPORTED_HANDLER or WORKER_ENTRYPOINT)
  * @throws TypeError if the handler is invalid
  */
  validateHandler(handler, name) {
    if (typeof handler === "object" && handler !== null && typeof handler.fetch === "function") return {
      type: HandlerType.EXPORTED_HANDLER,
      handler
    };
    if (typeof handler === "function" && handler.prototype instanceof WorkerEntrypoint) return {
      type: HandlerType.WORKER_ENTRYPOINT,
      handler
    };
    throw new TypeError(`${name} must be either an ExportedHandler object with a fetch method or a class extending WorkerEntrypoint`);
  }
  /** Snapshot caller-owned metadata so later mutation cannot change routing or policy. */
  snapshotResourceMetadata(metadata) {
    return {
      ...metadata,
      ...metadata?.authorization_servers ? { authorization_servers: [...metadata.authorization_servers] } : {},
      ...metadata?.scopes_supported ? { scopes_supported: [...metadata.scopes_supported] } : {},
      ...metadata?.bearer_methods_supported ? { bearer_methods_supported: [...metadata.bearer_methods_supported] } : {}
    };
  }
  /** Validate configured RFC 9728 protected resource metadata. */
  validateResourceMetadataOptions(options) {
    if (!options || !validateResourceUri(options.resource) || !hasAcceptedCanonicalScheme(new URL(options.resource))) throw new TypeError("resourceMetadata.resource is required and must be an absolute HTTPS URI without a fragment (http is accepted only on a loopback host)");
    if (foldResourceSchemeAndHost(options.resource) !== options.resource) throw new TypeError("resourceMetadata.resource must use a lowercase scheme and lowercase host");
    const parsedResource = new URL(options.resource);
    if (parsedResource.username || parsedResource.password || parsedResource.href !== options.resource && parsedResource.origin !== options.resource) throw new TypeError("resourceMetadata.resource must use canonical URL serialization without userinfo, a default port, or dot segments");
    if (parsedResource.pathname === PROTECTED_RESOURCE_WELL_KNOWN_PREFIX || parsedResource.pathname.startsWith(`${PROTECTED_RESOURCE_WELL_KNOWN_PREFIX}/`)) throw new TypeError(`resourceMetadata.resource must not be inside the ${PROTECTED_RESOURCE_WELL_KNOWN_PREFIX} namespace`);
    if (options.authorization_servers !== void 0) {
      if (options.authorization_servers.length === 0) throw new TypeError("resourceMetadata.authorization_servers must contain at least one issuer");
      for (const issuer of options.authorization_servers) {
        let parsed;
        try {
          parsed = new URL(issuer);
        } catch {
          throw new TypeError("resourceMetadata.authorization_servers must contain valid HTTPS issuer URLs");
        }
        if (!validateResourceUri(issuer) || !hasAcceptedCanonicalScheme(parsed) || parsed.username || parsed.password || foldResourceSchemeAndHost(issuer) !== issuer || parsed.href !== issuer && parsed.origin !== issuer || issuer.includes("?") || issuer.includes("#")) throw new TypeError("resourceMetadata.authorization_servers must contain valid HTTPS issuer URLs (http is accepted only on a loopback host)");
      }
    }
    if (options.scopes_supported?.some((scope) => !isValidOAuthScopeToken(scope))) throw new TypeError("requiredScopes (or the deprecated resourceMetadata.scopes_supported) must contain valid OAuth scope tokens");
    if (options.bearer_methods_supported?.some((method) => method !== "header")) throw new TypeError("resourceMetadata.bearer_methods_supported only supports 'header'");
  }
  /**
  * Validates MCP Enterprise-Managed Authorization configuration at construction time.
  *
  * Presence of `enterpriseManagedAuthorization` on options enables the feature —
  * there is no separate `enabled` flag (which would silently disable EMA when
  * forgotten). Configuration is checked structurally; runtime concerns
  * (JWKS reachability etc.) are checked when assertions arrive.
  */
  validateEmaOptions(options) {
    if (!options) return;
    if (typeof options.trustedIssuers !== "function") throw new TypeError("enterpriseManagedAuthorization.trustedIssuers must be a resolver function: (input) => EmaTrustedIssuer | null");
    if (typeof options.mapClaims !== "function") throw new TypeError("enterpriseManagedAuthorization.mapClaims must be a function");
    if (options.jwksCacheTtlSeconds !== void 0 && options.jwksCacheTtlSeconds <= 0) throw new TypeError("enterpriseManagedAuthorization.jwksCacheTtlSeconds must be greater than 0");
    if (options.clockSkewSeconds !== void 0 && options.clockSkewSeconds < 0) throw new TypeError("enterpriseManagedAuthorization.clockSkewSeconds must be non-negative");
    if (options.maxAssertionLifetimeSeconds !== void 0 && options.maxAssertionLifetimeSeconds <= 0) throw new TypeError("enterpriseManagedAuthorization.maxAssertionLifetimeSeconds must be greater than 0");
  }
  /**
  * Main fetch handler for the Worker
  * Routes requests to the appropriate handler based on the URL
  * @param request - The HTTP request
  * @param env - Cloudflare Worker environment variables
  * @param ctx - Cloudflare Worker execution context
  * @returns A Promise resolving to an HTTP Response
  */
  async fetch(request, env, ctx) {
    return this.fetchForRoles(request, env, ctx, "combined");
  }
  async fetchAuthorizationServer(request, env, ctx) {
    return this.fetchForRoles(request, env, ctx, "authorization-server");
  }
  async fetchForRoles(request, env, ctx, role) {
    const url = new URL(request.url);
    const servesProtectedResources = role === "combined";
    const metadataResourceServer = servesProtectedResources ? this.findResourceServerForMetadataUrl(url) : void 0;
    const apiRoute = servesProtectedResources ? this.findApiRouteForUrl(url) : void 0;
    if (request.method === "OPTIONS") {
      if (apiRoute !== void 0 || this.isAuthorizationServerMetadataRequest(url) || servesProtectedResources && this.isProtectedResourceMetadataPath(url) || this.isTokenEndpoint(url) || this.options.clientRegistrationEndpoint && this.isClientRegistrationEndpoint(url)) return withCorsHeaders(new Response(null, {
        status: 204,
        headers: { "Content-Length": "0" }
      }), request);
    }
    if (this.isAuthorizationServerMetadataRequest(url)) {
      if (request.method !== "GET" && request.method !== "HEAD") return withCorsHeaders(new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD, OPTIONS" }
      }), request);
      return withCorsHeaders(withoutBodyForHead(request, await this.handleMetadataDiscovery(url)), request);
    }
    if (servesProtectedResources && this.isProtectedResourceMetadataPath(url)) {
      if (!metadataResourceServer) return withCorsHeaders(new Response(null, { status: 404 }), request);
      if (request.method !== "GET" && request.method !== "HEAD") return withCorsHeaders(new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD, OPTIONS" }
      }), request);
      return withCorsHeaders(withoutBodyForHead(request, this.handleProtectedResourceMetadata(url, metadataResourceServer)), request);
    }
    if (this.isTokenEndpoint(url)) {
      const parsed = await this.parseTokenEndpointRequest(request, env);
      if (parsed instanceof Response) return withCorsHeaders(parsed, request);
      let response;
      if (parsed.isRevocationRequest) response = await this.revokeToken(parsed.body, parsed.clientInfo, env);
      else response = await this.handleTokenRequest(parsed.body, parsed.clientInfo, parsed.clientAuthMethod, env, url, request);
      if (response.ok && !this.errorResponses.has(response)) await this.renewClientRegistrationIfDue(env, parsed.clientInfo, Math.floor(Date.now() / 1e3));
      return withCorsHeaders(response, request);
    }
    if (this.options.clientRegistrationEndpoint && this.isClientRegistrationEndpoint(url)) return withCorsHeaders(await this.handleClientRegistration(request, env), request);
    if (apiRoute) return withCorsHeaders(await this.handleApiRequest(request, env, ctx, apiRoute), request);
    const defaultHandler = this.typedDefaultHandler;
    if (!defaultHandler) return new Response(null, { status: 404 });
    if (!env.OAUTH_PROVIDER) env.OAUTH_PROVIDER = this.createOAuthHelpers(env);
    if (defaultHandler.type === HandlerType.EXPORTED_HANDLER) return defaultHandler.handler.fetch(request, env, ctx);
    return new defaultHandler.handler(ctx, env).fetch(request);
  }
  /**
  * Decodes a token and returns token data with decrypted props
  * @param token - The granted token
  * @param env - Cloudflare Worker environment variables
  * @returns Promise resolving to token data with decrypted props, or null if token is invalid
  */
  async unwrapToken(token, env) {
    const parts = token.split(":");
    if (!(parts.length === 3)) return null;
    const [userId, grantId] = parts;
    const id = await generateTokenId(token);
    const tokenData = await env.OAUTH_KV.get(`token:${userId}:${grantId}:${id}`, { type: "json" });
    if (!tokenData) return null;
    const now = Math.floor(Date.now() / 1e3);
    if (tokenData.expiresAt < now) return null;
    const decryptedProps = await decryptProps(await unwrapKeyWithToken(token, tokenData.wrappedEncryptionKey), tokenData.grant.encryptedProps);
    const { grant } = tokenData;
    return {
      id: tokenData.id,
      grantId: tokenData.grantId,
      userId: tokenData.userId,
      createdAt: tokenData.createdAt,
      expiresAt: tokenData.expiresAt,
      audience: tokenData.audience,
      scope: tokenData.scope || grant.scope,
      grant: {
        clientId: grant.clientId,
        scope: grant.scope,
        props: decryptedProps
      }
    };
  }
  async validateAccessToken(token, resource, env) {
    const configuredResource = this.findConfiguredResource(resource);
    if (!configuredResource) throw new TypeError("resource must name one registered protected resource");
    const summary = await this.unwrapToken(token, env);
    if (!summary || !isExactResource(this.resolveStoredTokenAudience(summary.audience), configuredResource)) return null;
    return {
      props: summary.grant.props,
      audience: configuredResource,
      expiresAt: summary.expiresAt,
      scope: summary.scope,
      userId: summary.userId,
      clientId: summary.grant.clientId
    };
  }
  /**
  * Determines if an endpoint configuration is a path or a full URL
  * @param endpoint - The endpoint configuration
  * @returns True if the endpoint is a path (starts with /), false if it's a full URL
  */
  isPath(endpoint) {
    return endpoint.startsWith("/");
  }
  /**
  * Matches a URL against an endpoint pattern that can be a full URL or just a path
  * @param url - The URL to check
  * @param endpoint - The endpoint pattern (full URL or path)
  * @returns True if the URL matches the endpoint pattern
  */
  matchEndpoint(url, endpoint, allowAdditionalQuery = false) {
    if (!this.explicitIssuer) {
      if (this.isPath(endpoint)) return url.pathname === endpoint;
      const legacyEndpoint = new URL(endpoint);
      return url.hostname === legacyEndpoint.hostname && url.pathname === legacyEndpoint.pathname;
    }
    const endpointUrl = new URL(this.getFullEndpointUrl(endpoint, url));
    if (url.origin !== endpointUrl.origin || url.pathname !== endpointUrl.pathname) return false;
    const unmatchedActualQuery = [...url.searchParams.entries()];
    const configuredQueryNames = /* @__PURE__ */ new Set();
    for (const [name, value] of endpointUrl.searchParams) {
      configuredQueryNames.add(name);
      const match = unmatchedActualQuery.findIndex(([actualName, actualValue]) => {
        return actualName === name && actualValue === value;
      });
      if (match === -1) return false;
      unmatchedActualQuery.splice(match, 1);
    }
    if (!allowAdditionalQuery) return unmatchedActualQuery.length === 0;
    return unmatchedActualQuery.every(([name]) => !configuredQueryNames.has(name));
  }
  /**
  * Checks if a URL matches the configured token endpoint
  * @param url - The URL to check
  * @returns True if the URL matches the token endpoint
  */
  isTokenEndpoint(url) {
    return this.matchEndpoint(url, this.options.tokenEndpoint, true);
  }
  isAuthorizationEndpointRequest(url) {
    return this.matchEndpoint(url, this.options.authorizeEndpoint, true);
  }
  /**
  * Checks if a URL matches the configured client registration endpoint
  * @param url - The URL to check
  * @returns True if the URL matches the client registration endpoint
  */
  isClientRegistrationEndpoint(url) {
    if (!this.options.clientRegistrationEndpoint) return false;
    return this.matchEndpoint(url, this.options.clientRegistrationEndpoint, true);
  }
  /**
  * Checks if a URL is a request for OAuth Protected Resource Metadata (RFC 9728).
  * Only the well-known URL constructed from the configured canonical resource
  * may return its document; aliases would violate RFC 9728 §3.3.
  */
  findResourceServerForMetadataUrl(url) {
    return this.resourceServers.find((server) => {
      const expected = new URL(this.getConfiguredResourceMetadataUrl(server.resourceMetadata.resource));
      return url.origin === expected.origin && url.pathname === expected.pathname && requestCarriesResourceQuery(url, expected);
    });
  }
  /** Exact RFC 8414 discovery location for the configured issuer. */
  getAuthorizationServerMetadataUrl(requestUrl) {
    if (!this.explicitIssuer) return `${requestUrl.origin}/.well-known/oauth-authorization-server`;
    const issuer = new URL(this.explicitIssuer);
    const issuerPath = issuer.pathname === "/" ? "" : issuer.pathname.replace(/\/+$/, "");
    return `${issuer.origin}/.well-known/oauth-authorization-server${issuerPath}`;
  }
  isAuthorizationServerMetadataRequest(url) {
    const expected = new URL(this.getAuthorizationServerMetadataUrl(url));
    return url.origin === expected.origin && url.pathname === expected.pathname;
  }
  /** Whether this instance is the role-based authorization server with a fixed issuer. */
  get hasExplicitIssuer() {
    return this.explicitIssuer !== void 0;
  }
  /** Whether a URL is in the RFC 9728 protected-resource metadata namespace. */
  isProtectedResourceMetadataPath(url) {
    return url.pathname === PROTECTED_RESOURCE_WELL_KNOWN_PREFIX || url.pathname.startsWith(PROTECTED_RESOURCE_WELL_KNOWN_PREFIX + "/");
  }
  createInvalidClientResponse(description, basicAuthenticationAttempted, internal, request) {
    return this.createErrorResponse("invalid_client", {
      description,
      statusCode: 401,
      ...basicAuthenticationAttempted ? { headers: { "WWW-Authenticate": BASIC_AUTH_CHALLENGE } } : {}
    }, internal, request);
  }
  /**
  * Parses and validates a token endpoint request (used for both token exchange and revocation)
  * @param request - The HTTP request to parse
  * @returns Promise with parsed body and client info, or error response
  */
  async parseTokenEndpointRequest(request, env) {
    if (request.method !== "POST") return this.createErrorResponse("invalid_request", {
      description: "Method not allowed",
      statusCode: 405,
      headers: { Allow: "POST, OPTIONS" }
    }, {
      category: "token-endpoint-request",
      reason: "method_not_allowed"
    });
    const contentType = request.headers.get("Content-Type") || "";
    let body = {};
    if (contentType.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") return this.createErrorResponse("invalid_request", {
      description: "Content-Type must be application/x-www-form-urlencoded",
      statusCode: 400
    }, {
      category: "token-endpoint-request",
      reason: "unsupported_content_type"
    });
    let formData;
    try {
      formData = await request.formData();
    } catch {
      return this.createErrorResponse("invalid_request", {
        description: "Request body must be valid application/x-www-form-urlencoded data",
        statusCode: 400
      }, {
        category: "token-endpoint-request",
        reason: "malformed_request_body"
      });
    }
    const processedKeys = /* @__PURE__ */ new Set();
    for (const key of formData.keys()) {
      if (processedKeys.has(key)) continue;
      processedKeys.add(key);
      const allValues = CLIENT_AUTHENTICATION_PARAMETERS.has(key) ? formData.getAll(key).filter((entry) => entry !== "") : formData.getAll(key);
      if (allValues.length === 0) continue;
      if (key !== "resource" && allValues.length > 1) return this.createErrorResponse("invalid_request", {
        description: `Request parameter "${key}" must not be repeated`,
        statusCode: 400
      }, {
        category: "token-endpoint-request",
        reason: "repeated_parameter",
        detail: { parameter: key }
      });
      body[key] = allValues.length > 1 ? allValues : allValues[0];
    }
    const basicAuthorization = parseBasicAuthorizationHeader(request.headers.get("Authorization"));
    const basicAuthenticationAttempted = basicAuthorization.kind !== "not-basic";
    const sent = /* @__PURE__ */ __name((name) => body[name] !== void 0, "sent");
    const clientAssertionAttempted = sent("client_assertion") || sent("client_assertion_type");
    let clientId = "";
    let clientSecret = "";
    if (basicAuthenticationAttempted) {
      if (sent("client_id") || sent("client_secret") || clientAssertionAttempted) return this.createErrorResponse("invalid_request", {
        description: "Client must not use multiple authentication methods",
        statusCode: 400
      }, {
        category: "client-authentication",
        reason: "multiple_authentication_methods"
      });
      if (basicAuthorization.kind === "malformed") return this.createInvalidClientResponse("Client authentication failed: invalid Basic credentials", basicAuthenticationAttempted, {
        category: "client-authentication",
        reason: "malformed_basic_credentials"
      });
      clientId = basicAuthorization.clientId;
      clientSecret = basicAuthorization.clientSecret;
    } else if (clientAssertionAttempted) {
      if (sent("client_secret")) return this.createErrorResponse("invalid_request", {
        description: "Client must not use multiple authentication methods",
        statusCode: 400
      }, {
        category: "client-authentication",
        reason: "multiple_authentication_methods"
      });
      if (!sent("client_assertion") || !sent("client_assertion_type")) return this.createErrorResponse("invalid_request", {
        description: "client_assertion and client_assertion_type must be sent together",
        statusCode: 400
      }, {
        category: "client-authentication",
        reason: "client_assertion_incomplete"
      });
      clientId = body.client_id || readClientAssertionIssuer(body.client_assertion) || "";
    } else {
      clientId = body.client_id;
      clientSecret = body.client_secret || "";
    }
    if (!clientId) return this.createInvalidClientResponse("Client ID is required", basicAuthenticationAttempted, {
      category: "client-authentication",
      reason: "client_id_missing"
    });
    let clientInfo;
    try {
      clientInfo = await this.getClient(env, clientId);
    } catch (error) {
      if (error instanceof CimdFetchError) return this.createInvalidClientResponse("Client not found", basicAuthenticationAttempted, {
        category: "client-id-metadata-document",
        reason: error.reason,
        detail: {
          metadataUrl: error.metadataUrl,
          message: error.detail
        }
      }, request);
      throw error;
    }
    if (!clientInfo) return this.createInvalidClientResponse("Client not found", basicAuthenticationAttempted, {
      category: "client-authentication",
      reason: "client_not_found"
    });
    const presentedAuthMethod = basicAuthenticationAttempted ? "client_secret_basic" : clientAssertionAttempted ? "private_key_jwt" : sent("client_secret") ? "client_secret_post" : "none";
    const registeredAuthMethod = clientInfo.tokenEndpointAuthMethod;
    if (!isClientAuthMethodAllowed(clientInfo, presentedAuthMethod, !!this.options.clientIdMetadataDocumentEnabled && isClientIdMetadataDocumentUrl(clientInfo.clientId))) return this.createInvalidClientResponse("Client authentication failed", basicAuthenticationAttempted, {
      category: "client-authentication",
      reason: "token_endpoint_auth_method_mismatch",
      detail: {
        clientId: clientInfo.clientId,
        registeredMethod: registeredAuthMethod,
        presentedMethod: presentedAuthMethod
      }
    });
    if (presentedAuthMethod === "private_key_jwt") {
      const failure = await this.verifyClientAssertion(body, clientInfo, env, request);
      if (failure) return failure;
    } else if (presentedAuthMethod !== "none") {
      if (!clientSecret) return this.createInvalidClientResponse("Client authentication failed: missing client_secret", basicAuthenticationAttempted, {
        category: "client-authentication",
        reason: "client_secret_missing"
      });
      if (!clientInfo.clientSecret) return this.createInvalidClientResponse("Client authentication failed: client has no registered secret", basicAuthenticationAttempted, {
        category: "client-authentication",
        reason: "client_secret_not_registered"
      });
      if (await hashSecret(clientSecret) !== clientInfo.clientSecret) return this.createInvalidClientResponse("Client authentication failed: invalid client_secret", basicAuthenticationAttempted, {
        category: "client-authentication",
        reason: "client_secret_mismatch"
      });
    }
    const isRevocationRequest = !body.grant_type && !!body.token;
    return {
      body,
      clientInfo,
      clientAuthMethod: presentedAuthMethod,
      isRevocationRequest
    };
  }
  /**
  * Authenticates a `private_key_jwt` request (RFC 7523 §2.2). The method check has already
  * confirmed that the client registered the method, which only a CIMD client with usable keys can.
  * @returns An `invalid_client` response, or `undefined` once the assertion verified and was consumed
  */
  async verifyClientAssertion(body, clientInfo, env, request) {
    const keys = clientInfo.clientAssertionKeys;
    const verifier = this.clientAssertionVerifier;
    if (!keys || !verifier) throw new Error("private_key_jwt client resolved without keys or a verifier");
    if (body.client_assertion_type !== JWT_BEARER_CLIENT_ASSERTION_TYPE) return this.createInvalidClientResponse("Client authentication failed", false, {
      category: "client-authentication",
      reason: "client_assertion_type_unsupported",
      detail: {
        clientId: clientInfo.clientId,
        clientAssertionType: String(body.client_assertion_type)
      }
    });
    const requestUrl = new URL(request.url);
    const verified = await verifier.verify({
      assertion: body.client_assertion,
      clientId: clientInfo.clientId,
      keys,
      issuer: this.getAuthorizationServerIssuer(requestUrl),
      tokenEndpoint: this.getFullEndpointUrl(this.options.tokenEndpoint, requestUrl),
      env
    });
    if (verified.ok) return void 0;
    return this.createInvalidClientResponse("Client authentication failed", false, {
      category: "client-authentication",
      reason: "client_assertion_invalid",
      detail: {
        clientId: clientInfo.clientId,
        ...verified.error
      }
    }, request);
  }
  /**
  * Checks if a URL matches a specific API route
  * @param url - The URL to check
  * @param route - The API route to check against
  * @returns True if the URL matches the API route
  */
  matchApiRoute(url, route) {
    const pathMatches = /* @__PURE__ */ __name((configuredPath, rootMatchesDescendants) => {
      if (configuredPath === "/") return rootMatchesDescendants || url.pathname === "/";
      const normalized = configuredPath.endsWith("/") ? configuredPath.slice(0, -1) : configuredPath;
      return url.pathname === normalized || url.pathname.startsWith(normalized + "/");
    }, "pathMatches");
    if (this.isPath(route)) return pathMatches(route, false);
    else {
      const apiUrl = new URL(route);
      return url.origin === apiUrl.origin && pathMatches(apiUrl.pathname, true) && requestCarriesResourceQuery(url, apiUrl);
    }
  }
  /**
  * Finds the appropriate API handler for a URL
  * @param url - The URL to find a handler for
  * @returns The TypedHandler for the URL, or undefined if no handler matches
  */
  findApiRouteForUrl(url) {
    return this.typedApiHandlers.filter(({ route }) => this.matchApiRoute(url, route)).sort((left, right) => new URL(right.route, url.origin).pathname.length - new URL(left.route, url.origin).pathname.length)[0];
  }
  /**
  * Gets the full URL for an endpoint, using the provided request URL's
  * origin for endpoints specified as just paths
  * @param endpoint - The endpoint configuration (path or full URL)
  * @param requestUrl - The URL of the incoming request
  * @returns The full URL for the endpoint
  */
  getFullEndpointUrl(endpoint, requestUrl) {
    if (this.isPath(endpoint)) return `${this.explicitIssuer ? new URL(this.explicitIssuer).origin : requestUrl.origin}${endpoint}`;
    else return endpoint;
  }
  /**
  * Gets the authorization server issuer using the same derivation as RFC 8414 metadata.
  */
  getAuthorizationServerIssuer(requestUrl) {
    if (this.explicitIssuer) return this.explicitIssuer;
    const tokenEndpoint = this.getFullEndpointUrl(this.options.tokenEndpoint, requestUrl);
    return new URL(tokenEndpoint).origin;
  }
  /**
  * Handles the OAuth metadata discovery endpoint
  * Implements RFC 8414 for OAuth Server Metadata
  * @param requestUrl - The URL of the incoming request
  * @returns Response with OAuth server metadata
  */
  async handleMetadataDiscovery(requestUrl) {
    const tokenEndpoint = this.getFullEndpointUrl(this.options.tokenEndpoint, requestUrl);
    const authorizeEndpoint = this.getFullEndpointUrl(this.options.authorizeEndpoint, requestUrl);
    let registrationEndpoint = void 0;
    if (this.options.clientRegistrationEndpoint) registrationEndpoint = this.getFullEndpointUrl(this.options.clientRegistrationEndpoint, requestUrl);
    const responseTypesSupported = this.serverCapabilities.responseTypes;
    const grantTypesSupported = this.serverCapabilities.grantTypes;
    const authorizationGrantProfilesSupported = this.options.enterpriseManagedAuthorization ? [EMA_ID_JAG_GRANT_PROFILE] : [];
    const cimdSupported = !!this.options.clientIdMetadataDocumentEnabled && this.hasGlobalFetchStrictlyPublic();
    const metadata = {
      issuer: this.getAuthorizationServerIssuer(requestUrl),
      authorization_endpoint: authorizeEndpoint,
      token_endpoint: tokenEndpoint,
      ...this.resourceServers.length > 0 ? { protected_resources: this.resourceServers.map((server) => server.resourceMetadata.resource) } : {},
      registration_endpoint: registrationEndpoint,
      scopes_supported: this.options.scopesSupported,
      response_types_supported: responseTypesSupported,
      response_modes_supported: ["query"],
      grant_types_supported: grantTypesSupported,
      ...authorizationGrantProfilesSupported.length > 0 ? { authorization_grant_profiles_supported: authorizationGrantProfilesSupported } : {},
      token_endpoint_auth_methods_supported: [...this.serverCapabilities.tokenEndpointAuthMethods, ...cimdSupported ? ["private_key_jwt"] : []],
      ...cimdSupported ? { token_endpoint_auth_signing_alg_values_supported: [...CLIENT_ASSERTION_ALGORITHMS] } : {},
      revocation_endpoint: tokenEndpoint,
      code_challenge_methods_supported: this.serverCapabilities.codeChallengeMethods,
      authorization_response_iss_parameter_supported: true,
      client_id_metadata_document_supported: cimdSupported
    };
    return new Response(JSON.stringify(metadata), { headers: { "Content-Type": "application/json" } });
  }
  /** Scopes that are baseline requirements of the protected resource itself. */
  getProtectedResourceScopes(resourceServer) {
    return this.normalizeProtectedResourceScopes(resourceServer.resourceMetadata.scopes_supported ?? []);
  }
  /** Deduplicate resource-facing scopes and remove authorization-server-only capabilities. */
  normalizeProtectedResourceScopes(scopes) {
    return baselineResourceScopes(scopes);
  }
  /**
  * Handles the OAuth Protected Resource Metadata endpoint
  * Implements RFC 9728 for OAuth Protected Resource Metadata
  * @param requestUrl - The URL of the incoming request
  * @returns Response with protected resource metadata
  */
  handleProtectedResourceMetadata(requestUrl, resourceServer) {
    const rm = resourceServer.resourceMetadata;
    const authorizationServer = this.getAuthorizationServerIssuer(requestUrl);
    const resourceScopes = this.getProtectedResourceScopes(resourceServer);
    const metadata = {
      resource: rm.resource,
      authorization_servers: rm.authorization_servers ?? [authorizationServer],
      ...resourceScopes.length > 0 ? { scopes_supported: resourceScopes } : {},
      bearer_methods_supported: rm.bearer_methods_supported ?? ["header"]
    };
    if (rm.resource_name) metadata.resource_name = rm.resource_name;
    return new Response(JSON.stringify(metadata), { headers: { "Content-Type": "application/json" } });
  }
  /**
  * Handles client authentication and token issuance via the token endpoint
  * Supports authorization_code and refresh_token grant types
  * @param body - The parsed request body
  * @param clientInfo - The authenticated client information
  * @param env - Cloudflare Worker environment variables
  * @returns Response with token data or error
  */
  async handleTokenRequest(body, clientInfo, clientAuthMethod, env, requestUrl, request) {
    try {
      const grantType = body.grant_type;
      if (!(grantType === GrantType.AUTHORIZATION_CODE || grantType === GrantType.REFRESH_TOKEN || grantType === GrantType.TOKEN_EXCHANGE && !!this.options.allowTokenExchangeGrant || grantType === GrantType.JWT_BEARER && !!this.options.enterpriseManagedAuthorization)) return this.createErrorResponse("unsupported_grant_type", { description: "Grant type not supported" }, {
        category: "token-endpoint-request",
        reason: "grant_type_not_supported"
      });
      if (grantType !== GrantType.JWT_BEARER && Array.isArray(clientInfo.grantTypes)) {
        const registered = clientInfo.grantTypes;
        if (!(registered.includes(grantType) || grantType === GrantType.REFRESH_TOKEN && registered.includes(GrantType.AUTHORIZATION_CODE))) return this.createErrorResponse("unauthorized_client", { description: "The client is not registered for this grant type" }, {
          category: "token-endpoint-request",
          reason: "grant_type_not_registered"
        });
      }
      if (grantType !== GrantType.REFRESH_TOKEN) this.validateTokenRequestResourceIndicator(body.resource);
      if (grantType === GrantType.AUTHORIZATION_CODE) return await this.handleAuthorizationCodeGrant(body, clientInfo, env);
      else if (grantType === GrantType.REFRESH_TOKEN) return await this.handleRefreshTokenGrant(body, clientInfo, env);
      else if (grantType === GrantType.TOKEN_EXCHANGE && this.options.allowTokenExchangeGrant) return await this.handleTokenExchangeGrant(body, clientInfo, env);
      else if (grantType === GrantType.JWT_BEARER) return await this.handleJwtBearerGrant(body, clientInfo, clientAuthMethod, env, requestUrl, request);
      throw new Error("Unreachable supported grant type");
    } catch (error) {
      const response = this.createOAuthErrorResponse(error);
      if (response) return response;
      throw error;
    }
  }
  /**
  * Build a structured OAuth token-endpoint response from an OAuth error.
  *
  * The supported form is throwing this package's exported `OAuthError` from
  * token issuance or `tokenExchangeCallback`. Anything else is re-thrown so
  * unexpected failures still surface as 500s.
  */
  /**
  * Run `tokenExchangeCallback`. An `invalid_grant` it throws means the grant can never work again
  * (RFC 6749 §5.2: invalid, expired, or revoked; transient failures are `temporarily_unavailable`),
  * so the grant it ran for is revoked, with its tokens, before the error answers. A failed
  * revocation is logged and the callback's error still answers the request.
  */
  async callTokenExchangeCallback(options, env) {
    try {
      return await Promise.resolve(this.options.tokenExchangeCallback({
        ...options,
        env
      }));
    } catch (error) {
      if (error instanceof OAuthError && error.code === "invalid_grant") try {
        await this.createOAuthHelpers(env).revokeGrant(options.grantId, options.userId);
      } catch (revokeError) {
        console.warn(`Failed to revoke grant ${options.grantId} after tokenExchangeCallback answered invalid_grant:`, revokeError);
      }
      throw error;
    }
  }
  createOAuthErrorResponse(error) {
    if (!(error instanceof OAuthError)) return void 0;
    return this.createErrorResponse(error.code, error.options, error.options.internal ?? {
      category: "token-exchange-callback",
      reason: "callback_error",
      detail: error
    });
  }
  /**
  * Build a structured protected-resource response from an external-token error.
  *
  * Only this package's exported `ExternalTokenError` is converted. Standard
  * bearer failures receive an RFC 6750 / RFC 9728 challenge unless the caller
  * supplied one. Other errors retain the pre-existing behavior and are re-thrown.
  */
  createExternalTokenErrorResponse(error, resourceMetadataUrl, resourceServer) {
    if (!(error instanceof ExternalTokenError)) return void 0;
    const headers = error.headers ?? {};
    const hasChallenge = Object.keys(headers).some((name) => name.toLowerCase() === "www-authenticate");
    const isBearerError = error.code === "invalid_token" && error.statusCode === 401 || error.code === "insufficient_scope" && error.statusCode === 403;
    let challengeHeaders;
    if (isBearerError && !hasChallenge) {
      const requiredScopes = [...new Set(error.requiredScopes ?? [])];
      if (requiredScopes.some((scope) => !isValidOAuthScopeToken(scope))) throw new TypeError("ExternalTokenError requiredScopes must contain valid OAuth scope tokens");
      challengeHeaders = {
        ...headers,
        "WWW-Authenticate": this.buildWwwAuthenticateHeader(resourceMetadataUrl, error.code, void 0, requiredScopes, resourceServer)
      };
    }
    return this.createErrorResponse(error.code, {
      description: error.description,
      statusCode: error.statusCode,
      headers: challengeHeaders ?? headers
    }, {
      category: "protected-resource",
      reason: "resolver_rejected",
      detail: error
    });
  }
  /**
  * Handles the authorization code grant type
  * Exchanges an authorization code for access and refresh tokens
  * @param body - The parsed request body
  * @param clientInfo - The authenticated client information
  * @param env - Cloudflare Worker environment variables
  * @returns Response with token data or error
  */
  async handleAuthorizationCodeGrant(body, clientInfo, env) {
    const code = body.code;
    const redirectUri = body.redirect_uri;
    const codeVerifier = body.code_verifier;
    if (!code) return this.createErrorResponse("invalid_request", { description: "Authorization code is required" }, {
      category: "authorization-code-grant",
      reason: "code_missing"
    });
    const codeParts = code.split(":");
    if (codeParts.length !== 3) return this.createErrorResponse("invalid_grant", { description: "Invalid authorization code format" }, {
      category: "authorization-code-grant",
      reason: "code_malformed"
    });
    const [userId, grantId, _] = codeParts;
    const grantKey = `grant:${userId}:${grantId}`;
    const grantData = await env.OAUTH_KV.get(grantKey, { type: "json" });
    if (!grantData) return this.createErrorResponse("invalid_grant", { description: "Grant not found or authorization code expired" }, {
      category: "authorization-code-grant",
      reason: "grant_not_found"
    });
    const codeHash = await hashSecret(code);
    if (!grantData.authCodeId || codeHash !== grantData.authCodeId) return this.createErrorResponse("invalid_grant", { description: "Invalid authorization code" }, {
      category: "authorization-code-grant",
      reason: "code_mismatch"
    });
    if (grantData.clientId !== clientInfo.clientId) return this.createErrorResponse("invalid_grant", { description: "Client ID mismatch" }, {
      category: "authorization-code-grant",
      reason: "client_mismatch"
    });
    if (!grantData.authCodeWrappedKey) {
      try {
        await this.createOAuthHelpers(env).revokeGrant(grantId, userId);
      } catch {
      }
      return this.createErrorResponse("invalid_grant", { description: "Authorization code already used" }, {
        category: "authorization-code-grant",
        reason: "code_replayed"
      });
    }
    try {
      if (grantData.codeChallenge) validatePkceCodeChallengeMethod(this.serverCapabilities, grantData.codeChallengeMethod);
      else normalizePkceCodeChallengeMethod(grantData.codeChallengeMethod);
    } catch (error) {
      return this.createErrorResponse("invalid_grant", { description: error instanceof Error ? error.message : "Invalid PKCE code_challenge_method" }, {
        category: "authorization-code-grant",
        reason: "pkce_method_invalid",
        detail: error
      });
    }
    const isPkceEnabled = !!grantData.codeChallenge;
    if (!redirectUri && !isPkceEnabled) return this.createErrorResponse("invalid_request", { description: "redirect_uri is required when not using PKCE" }, {
      category: "authorization-code-grant",
      reason: "redirect_uri_missing"
    });
    if (redirectUri && !isValidRedirectUri(redirectUri, clientInfo.redirectUris)) return this.createErrorResponse("invalid_grant", { description: "Invalid redirect URI" }, {
      category: "authorization-code-grant",
      reason: "redirect_uri_invalid"
    });
    if (redirectUri && grantData.redirectUri !== void 0 && redirectUri !== grantData.redirectUri) return this.createErrorResponse("invalid_grant", { description: "redirect_uri does not match the authorization request" }, {
      category: "authorization-code-grant",
      reason: "redirect_uri_mismatch"
    });
    if (!isPkceEnabled && codeVerifier) return this.createErrorResponse("invalid_request", { description: "code_verifier provided for a flow that did not use PKCE" }, {
      category: "authorization-code-grant",
      reason: "unexpected_code_verifier"
    });
    if (isPkceEnabled) {
      if (!codeVerifier) return this.createErrorResponse("invalid_request", { description: "code_verifier is required for PKCE" }, {
        category: "authorization-code-grant",
        reason: "code_verifier_missing"
      });
      const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
      if (base64UrlEncode(String.fromCharCode(...new Uint8Array(hashBuffer))) !== grantData.codeChallenge) return this.createErrorResponse("invalid_grant", { description: "Invalid PKCE code_verifier" }, {
        category: "authorization-code-grant",
        reason: "code_verifier_mismatch"
      });
    }
    const resourceResolution = this.resolveTokenResource(body.resource, grantData);
    const audience = resourceResolution.audience;
    let accessTokenTTL = this.options.accessTokenTTL;
    let refreshTokenTTL = this.options.refreshTokenTTL;
    const encryptionKey = await unwrapKeyWithToken(code, grantData.authCodeWrappedKey);
    let grantEncryptionKey = encryptionKey;
    let accessTokenEncryptionKey = encryptionKey;
    let encryptedAccessTokenProps = grantData.encryptedProps;
    let tokenScopes = this.downscope(body.scope, grantData.scope);
    if (grantsNoneOfTheRequestedScopes(body.scope, tokenScopes)) return this.createErrorResponse("invalid_scope", { description: "None of the requested scopes were granted" }, {
      category: "authorization-code-grant",
      reason: "scope_not_granted"
    });
    if (this.options.tokenExchangeCallback) {
      const decryptedProps = await decryptProps(encryptionKey, grantData.encryptedProps);
      let grantProps = decryptedProps;
      let accessTokenProps = decryptedProps;
      const callbackOptions = {
        grantType: GrantType.AUTHORIZATION_CODE,
        clientId: clientInfo.clientId,
        subjectClientId: grantData.clientId,
        userId,
        grantId,
        scope: grantData.scope,
        requestedScope: tokenScopes,
        resource: audience,
        props: decryptedProps
      };
      const callbackResult = await this.callTokenExchangeCallback(callbackOptions, env);
      if (callbackResult) {
        if (callbackResult.newProps) {
          grantProps = callbackResult.newProps;
          if (!callbackResult.accessTokenProps) accessTokenProps = callbackResult.newProps;
        }
        if (callbackResult.accessTokenProps) accessTokenProps = callbackResult.accessTokenProps;
        if (callbackResult.accessTokenTTL !== void 0) accessTokenTTL = callbackResult.accessTokenTTL;
        if (callbackResult.refreshTokenTTL !== void 0) {
          if (!isValidRefreshTokenTTL(callbackResult.refreshTokenTTL)) return this.createErrorResponse("invalid_request", { description: `refreshTokenTTL must be 0 (no refresh token) or an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds` }, {
            category: "authorization-code-grant",
            reason: "refresh_token_ttl_invalid"
          });
          refreshTokenTTL = callbackResult.refreshTokenTTL;
        }
        if (callbackResult.accessTokenScope) tokenScopes = this.downscope(callbackResult.accessTokenScope, grantData.scope);
      }
      const grantResult = await encryptProps(grantProps);
      grantData.encryptedProps = grantResult.encryptedData;
      grantEncryptionKey = grantResult.key;
      if (accessTokenProps !== grantProps) {
        const tokenResult = await encryptProps(accessTokenProps);
        encryptedAccessTokenProps = tokenResult.encryptedData;
        accessTokenEncryptionKey = tokenResult.key;
      } else {
        encryptedAccessTokenProps = grantData.encryptedProps;
        accessTokenEncryptionKey = grantEncryptionKey;
      }
    }
    if (!isValidAccessTokenTTL(accessTokenTTL)) return this.createErrorResponse("invalid_request", { description: "Requested token lifetime must be at least 60 seconds" }, {
      category: "authorization-code-grant",
      reason: "requested_ttl_too_short"
    });
    const now = Math.floor(Date.now() / 1e3);
    const useRefreshToken = refreshTokenTTL !== 0;
    delete grantData.codeChallenge;
    delete grantData.codeChallengeMethod;
    delete grantData.authCodeWrappedKey;
    let refreshToken;
    if (useRefreshToken) {
      refreshToken = `${userId}:${grantId}:${generateRandomString(TOKEN_LENGTH)}`;
      const refreshTokenId = await generateTokenId(refreshToken);
      const refreshTokenWrappedKey = await wrapKeyWithToken(refreshToken, grantEncryptionKey);
      const expiresAt = refreshTokenTTL !== void 0 ? now + refreshTokenTTL : void 0;
      grantData.refreshTokenId = refreshTokenId;
      grantData.refreshTokenWrappedKey = refreshTokenWrappedKey;
      grantData.previousRefreshTokenId = void 0;
      grantData.previousRefreshTokenWrappedKey = void 0;
      grantData.expiresAt = expiresAt;
    } else grantData.expiresAt = now + accessTokenTTL;
    if (resourceResolution.grantResourceBackfill) grantData.resource = resourceResolution.grantResourceBackfill;
    await this.saveGrantWithTTL(env, grantKey, grantData, now);
    const tokenResponse = {
      access_token: await this.createAccessToken({
        userId,
        grantId,
        clientId: grantData.clientId,
        scope: tokenScopes,
        encryptedProps: encryptedAccessTokenProps,
        encryptionKey: accessTokenEncryptionKey,
        expiresIn: accessTokenTTL,
        audience,
        env
      }),
      token_type: "bearer",
      expires_in: accessTokenTTL,
      scope: tokenScopes.join(" "),
      resource: audience
    };
    if (refreshToken) tokenResponse.refresh_token = refreshToken;
    return new Response(JSON.stringify(tokenResponse), { headers: {
      "Content-Type": "application/json",
      ...NO_CACHE_HEADERS
    } });
  }
  /**
  * Handles the refresh token grant type
  * Issues a new access token using a refresh token
  * @param body - The parsed request body
  * @param clientInfo - The authenticated client information
  * @param env - Cloudflare Worker environment variables
  * @returns Response with token data or error
  */
  async handleRefreshTokenGrant(body, clientInfo, env) {
    const refreshToken = body.refresh_token;
    if (!refreshToken) return this.createErrorResponse("invalid_request", { description: "Refresh token is required" }, {
      category: "refresh-token-grant",
      reason: "refresh_token_missing"
    });
    const tokenParts = refreshToken.split(":");
    if (tokenParts.length !== 3) return this.createErrorResponse("invalid_grant", { description: "Invalid token format" }, {
      category: "refresh-token-grant",
      reason: "refresh_token_malformed"
    });
    const [userId, grantId, _] = tokenParts;
    const providedTokenHash = await generateTokenId(refreshToken);
    const grantKey = `grant:${userId}:${grantId}`;
    const grantData = await env.OAUTH_KV.get(grantKey, { type: "json" });
    if (!grantData) return this.createErrorResponse("invalid_grant", { description: "Grant not found" }, {
      category: "refresh-token-grant",
      reason: "grant_not_found"
    });
    const isCurrentToken = grantData.refreshTokenId === providedTokenHash;
    const isPreviousToken = grantData.previousRefreshTokenId === providedTokenHash;
    if (!isCurrentToken && !isPreviousToken) return this.createErrorResponse("invalid_grant", { description: "Invalid refresh token" }, {
      category: "refresh-token-grant",
      reason: "refresh_token_mismatch"
    });
    if (grantData.clientId !== clientInfo.clientId) return this.createErrorResponse("invalid_grant", { description: "Client ID mismatch" }, {
      category: "refresh-token-grant",
      reason: "client_mismatch"
    });
    if (grantData.expiresAt !== void 0) {
      const now$1 = Math.floor(Date.now() / 1e3);
      if (grantData.expiresAt - now$1 < KV_MIN_EXPIRATION_TTL_SECONDS) return this.createErrorResponse("invalid_grant", { description: "Refresh token has expired" }, {
        category: "refresh-token-grant",
        reason: "refresh_token_expired"
      });
    }
    const resourceResolution = this.resolveTokenResource(body.resource, grantData);
    const audience = resourceResolution.audience;
    const newAccessToken = `${userId}:${grantId}:${generateRandomString(TOKEN_LENGTH)}`;
    const accessTokenId = await generateTokenId(newAccessToken);
    let accessTokenTTL = this.options.accessTokenTTL;
    let refreshTokenIdleTTL = this.options.refreshTokenIdleTTL;
    let wrappedKeyToUse;
    if (isCurrentToken) wrappedKeyToUse = grantData.refreshTokenWrappedKey;
    else wrappedKeyToUse = grantData.previousRefreshTokenWrappedKey;
    const encryptionKey = await unwrapKeyWithToken(refreshToken, wrappedKeyToUse);
    let grantEncryptionKey = encryptionKey;
    let accessTokenEncryptionKey = encryptionKey;
    let encryptedAccessTokenProps = grantData.encryptedProps;
    let tokenScopes = this.downscope(body.scope, grantData.scope);
    if (grantsNoneOfTheRequestedScopes(body.scope, tokenScopes)) return this.createErrorResponse("invalid_scope", { description: "None of the requested scopes were granted" }, {
      category: "refresh-token-grant",
      reason: "scope_not_granted"
    });
    let grantPropsChanged = false;
    if (this.options.tokenExchangeCallback) {
      const decryptedProps = await decryptProps(encryptionKey, grantData.encryptedProps);
      let grantProps = decryptedProps;
      let accessTokenProps = decryptedProps;
      const callbackOptions = {
        grantType: GrantType.REFRESH_TOKEN,
        clientId: clientInfo.clientId,
        subjectClientId: grantData.clientId,
        userId,
        grantId,
        scope: grantData.scope,
        requestedScope: tokenScopes,
        resource: audience,
        props: decryptedProps
      };
      const callbackResult = await this.callTokenExchangeCallback(callbackOptions, env);
      if (callbackResult) {
        if (callbackResult.newProps) {
          grantProps = callbackResult.newProps;
          grantPropsChanged = true;
          if (!callbackResult.accessTokenProps) accessTokenProps = callbackResult.newProps;
        }
        if (callbackResult.accessTokenProps) accessTokenProps = callbackResult.accessTokenProps;
        if (callbackResult.accessTokenTTL !== void 0) accessTokenTTL = callbackResult.accessTokenTTL;
        if (callbackResult.refreshTokenIdleTTL !== void 0) {
          if (!isValidAccessTokenTTL(callbackResult.refreshTokenIdleTTL)) return this.createErrorResponse("invalid_request", { description: `refreshTokenIdleTTL must be an integer of at least ${KV_MIN_EXPIRATION_TTL_SECONDS} seconds` }, {
            category: "refresh-token-grant",
            reason: "refresh_token_idle_ttl_invalid"
          });
          refreshTokenIdleTTL = callbackResult.refreshTokenIdleTTL;
        }
        if (callbackResult.accessTokenScope) tokenScopes = this.downscope(callbackResult.accessTokenScope, grantData.scope);
      }
      if (grantPropsChanged) {
        const grantResult = await encryptProps(grantProps);
        grantData.encryptedProps = grantResult.encryptedData;
        if (grantResult.key !== encryptionKey) {
          grantEncryptionKey = grantResult.key;
          wrappedKeyToUse = await wrapKeyWithToken(refreshToken, grantEncryptionKey);
        } else grantEncryptionKey = grantResult.key;
      }
      if (accessTokenProps !== grantProps) {
        const tokenResult = await encryptProps(accessTokenProps);
        encryptedAccessTokenProps = tokenResult.encryptedData;
        accessTokenEncryptionKey = tokenResult.key;
      } else {
        encryptedAccessTokenProps = grantData.encryptedProps;
        accessTokenEncryptionKey = grantEncryptionKey;
      }
    }
    const now = Math.floor(Date.now() / 1e3);
    if (grantData.expiresAt !== void 0 && grantData.expiresAt - now < KV_MIN_EXPIRATION_TTL_SECONDS) return this.createErrorResponse("invalid_grant", { description: "Refresh token has expired" }, {
      category: "refresh-token-grant",
      reason: "refresh_token_expired"
    });
    if (refreshTokenIdleTTL !== void 0) grantData.expiresAt = now + refreshTokenIdleTTL;
    if (grantData.expiresAt !== void 0) {
      const remainingRefreshTokenLifetime = grantData.expiresAt - now;
      if (remainingRefreshTokenLifetime > 0) accessTokenTTL = Math.min(accessTokenTTL, remainingRefreshTokenLifetime);
    }
    if (!isValidAccessTokenTTL(accessTokenTTL)) return this.createErrorResponse("invalid_request", { description: "Requested token lifetime must be at least 60 seconds" }, {
      category: "refresh-token-grant",
      reason: "requested_ttl_too_short"
    });
    const accessTokenExpiresAt = now + accessTokenTTL;
    const accessTokenWrappedKey = await wrapKeyWithToken(newAccessToken, accessTokenEncryptionKey);
    const newRefreshToken = `${userId}:${grantId}:${generateRandomString(TOKEN_LENGTH)}`;
    const newRefreshTokenId = await generateTokenId(newRefreshToken);
    const newRefreshTokenWrappedKey = await wrapKeyWithToken(newRefreshToken, grantEncryptionKey);
    grantData.previousRefreshTokenId = providedTokenHash;
    grantData.previousRefreshTokenWrappedKey = wrappedKeyToUse;
    grantData.refreshTokenId = newRefreshTokenId;
    grantData.refreshTokenWrappedKey = newRefreshTokenWrappedKey;
    if (resourceResolution.grantResourceBackfill) grantData.resource = resourceResolution.grantResourceBackfill;
    await this.saveGrantWithTTL(env, grantKey, grantData, now);
    const accessTokenData = {
      id: accessTokenId,
      grantId,
      userId,
      createdAt: now,
      expiresAt: accessTokenExpiresAt,
      audience,
      scope: tokenScopes,
      wrappedEncryptionKey: accessTokenWrappedKey,
      grant: {
        clientId: grantData.clientId,
        scope: grantData.scope,
        encryptedProps: encryptedAccessTokenProps
      }
    };
    try {
      await env.OAUTH_KV.put(`token:${userId}:${grantId}:${accessTokenId}`, JSON.stringify(accessTokenData), { expirationTtl: accessTokenTTL });
    } catch (error) {
      this.throwRetryableTokenStorageErrorIfKvRateLimited(error);
      throw error;
    }
    const tokenResponse = {
      access_token: newAccessToken,
      token_type: "bearer",
      expires_in: accessTokenTTL,
      refresh_token: newRefreshToken,
      scope: tokenScopes.join(" "),
      resource: audience
    };
    return new Response(JSON.stringify(tokenResponse), { headers: {
      "Content-Type": "application/json",
      ...NO_CACHE_HEADERS
    } });
  }
  /**
  * Core token exchange logic (RFC 8693)
  * Performs the actual token exchange operation
  * This method is not private because `OAuthHelpers` needs to call it. Note that since
  * `OAuthProviderImpl` is not exposed outside this module, this is still effectively
  * module-private.
  * @param subjectToken - The subject token to exchange
  * @param requestedScopes - Optional requested scopes, limited to the subject token's scopes
  * @param requestedResource - Optional resource/audience; when present, it must match the configured canonical resource
  * @param expiresIn - Optional TTL override in seconds
  * @param clientInfo - The client making the exchange request
  * @param env - Cloudflare Worker environment variables
  * @returns Promise resolving to token response
  * @throws OAuthError with OAuth error code and description
  */
  async exchangeToken(subjectToken, requestedScopes, requestedResource, expiresIn, clientInfo, env) {
    const tokenSummary = await this.unwrapToken(subjectToken, env);
    if (!tokenSummary) throw new OAuthError("invalid_request", {
      description: "Invalid or expired subject token",
      internal: {
        category: "token-exchange-grant",
        reason: "subject_token_invalid"
      }
    });
    const grantKey = `grant:${tokenSummary.userId}:${tokenSummary.grantId}`;
    const grantData = await env.OAUTH_KV.get(grantKey, { type: "json" });
    if (!grantData) throw new OAuthError("invalid_request", {
      description: "Grant not found",
      internal: {
        category: "token-exchange-grant",
        reason: "grant_not_found"
      }
    });
    const crossClientExchange = grantData.clientId !== clientInfo.clientId;
    const crossClientRejection = /* @__PURE__ */ __name(() => new OAuthError("invalid_request", {
      description: "The subject token was issued to a different client",
      internal: {
        category: "token-exchange-grant",
        reason: "cross_client_subject_token"
      }
    }), "crossClientRejection");
    if (crossClientExchange && !this.options.tokenExchangeCallback) throw crossClientRejection();
    let tokenScopes = this.downscope(requestedScopes, tokenSummary.scope);
    if (grantsNoneOfTheRequestedScopes(requestedScopes, tokenScopes)) throw new OAuthError("invalid_scope", {
      description: "None of the requested scopes were granted",
      internal: {
        category: "token-exchange-grant",
        reason: "scope_not_granted"
      }
    });
    const newAudience = this.resolveTokenExchangeResource(requestedResource, tokenSummary.audience);
    const now = Math.floor(Date.now() / 1e3);
    const subjectTokenRemainingLifetime = tokenSummary.expiresAt - now;
    if (subjectTokenRemainingLifetime < KV_MIN_EXPIRATION_TTL_SECONDS) throw new OAuthError("invalid_request", {
      description: "Subject token is too close to expiry to exchange",
      internal: {
        category: "token-exchange-grant",
        reason: "subject_token_near_expiry"
      }
    });
    let accessTokenTTL = this.options.accessTokenTTL ?? DEFAULT_ACCESS_TOKEN_TTL;
    if (expiresIn !== void 0) {
      if (expiresIn <= 0) throw new OAuthError("invalid_request", {
        description: "Invalid expires_in parameter",
        internal: {
          category: "token-exchange-grant",
          reason: "expires_in_invalid"
        }
      });
      accessTokenTTL = Math.min(expiresIn, subjectTokenRemainingLifetime);
    } else accessTokenTTL = Math.min(accessTokenTTL, subjectTokenRemainingLifetime);
    const subjectTokenData = await env.OAUTH_KV.get(`token:${tokenSummary.userId}:${tokenSummary.grantId}:${tokenSummary.id}`, { type: "json" });
    if (!subjectTokenData) throw new OAuthError("invalid_request", {
      description: "Subject token data not found",
      internal: {
        category: "token-exchange-grant",
        reason: "subject_token_data_missing"
      }
    });
    const encryptionKey = await unwrapKeyWithToken(subjectToken, subjectTokenData.wrappedEncryptionKey);
    let accessTokenEncryptionKey = encryptionKey;
    let encryptedAccessTokenProps = subjectTokenData.grant.encryptedProps;
    if (this.options.tokenExchangeCallback) {
      const decryptedProps = await decryptProps(encryptionKey, subjectTokenData.grant.encryptedProps);
      const callbackOptions = {
        grantType: GrantType.TOKEN_EXCHANGE,
        clientId: clientInfo.clientId,
        subjectClientId: grantData.clientId,
        userId: tokenSummary.userId,
        grantId: tokenSummary.grantId,
        scope: tokenSummary.grant.scope,
        requestedScope: tokenScopes,
        resource: newAudience,
        props: decryptedProps
      };
      const callbackResult = await this.callTokenExchangeCallback(callbackOptions, env);
      if (crossClientExchange && callbackResult?.allowCrossClientExchange !== true) throw crossClientRejection();
      if (callbackResult) {
        let accessTokenProps = decryptedProps;
        if (callbackResult.newProps) {
          if (!callbackResult.accessTokenProps) accessTokenProps = callbackResult.newProps;
        }
        if (callbackResult.accessTokenProps) accessTokenProps = callbackResult.accessTokenProps;
        if (callbackResult.accessTokenTTL !== void 0) accessTokenTTL = Math.min(callbackResult.accessTokenTTL, subjectTokenRemainingLifetime);
        if (accessTokenProps !== decryptedProps) {
          const tokenResult = await encryptProps(accessTokenProps);
          encryptedAccessTokenProps = tokenResult.encryptedData;
          accessTokenEncryptionKey = tokenResult.key;
        }
        if (callbackResult.accessTokenScope) tokenScopes = this.downscope(callbackResult.accessTokenScope, tokenSummary.scope);
      }
    }
    if (!isValidAccessTokenTTL(accessTokenTTL)) throw new OAuthError("invalid_request", {
      description: "Requested token lifetime must be at least 60 seconds",
      internal: {
        category: "token-exchange-grant",
        reason: "requested_ttl_too_short"
      }
    });
    return {
      access_token: await this.createAccessToken({
        userId: tokenSummary.userId,
        grantId: tokenSummary.grantId,
        clientId: clientInfo.clientId,
        scope: tokenScopes,
        encryptedProps: encryptedAccessTokenProps,
        encryptionKey: accessTokenEncryptionKey,
        expiresIn: accessTokenTTL,
        audience: newAudience,
        env
      }),
      issued_token_type: "urn:ietf:params:oauth:token-type:access_token",
      token_type: "bearer",
      expires_in: accessTokenTTL,
      scope: tokenScopes.join(" "),
      resource: newAudience
    };
  }
  /**
  * Handles OAuth 2.0 token exchange requests (RFC 8693)
  * Exchanges an existing access token for a new one with modified characteristics
  * @param body - The parsed request body
  * @param clientInfo - The authenticated client information
  * @param env - Cloudflare Worker environment variables
  * @returns Response with new token data or error
  */
  async handleTokenExchangeGrant(body, clientInfo, env) {
    const subjectToken = body.subject_token;
    const subjectTokenType = body.subject_token_type;
    const requestedTokenType = body.requested_token_type || "urn:ietf:params:oauth:token-type:access_token";
    const requestedScope = body.scope;
    const requestedResource = body.resource;
    if (!subjectToken) return this.createErrorResponse("invalid_request", { description: "subject_token is required" }, {
      category: "token-exchange-grant",
      reason: "subject_token_missing"
    });
    if (!subjectTokenType) return this.createErrorResponse("invalid_request", { description: "subject_token_type is required" }, {
      category: "token-exchange-grant",
      reason: "subject_token_type_missing"
    });
    if (subjectTokenType !== "urn:ietf:params:oauth:token-type:access_token") return this.createErrorResponse("invalid_request", { description: "Only access_token subject_token_type is supported" }, {
      category: "token-exchange-grant",
      reason: "subject_token_type_unsupported"
    });
    if (requestedTokenType !== "urn:ietf:params:oauth:token-type:access_token") return this.createErrorResponse("invalid_request", { description: "Only access_token requested_token_type is supported" }, {
      category: "token-exchange-grant",
      reason: "requested_token_type_unsupported"
    });
    let requestedScopes;
    if (requestedScope) if (typeof requestedScope === "string") requestedScopes = requestedScope.split(" ").filter(Boolean);
    else if (Array.isArray(requestedScope)) requestedScopes = requestedScope;
    else return this.createErrorResponse("invalid_request", { description: "Invalid scope parameter format" }, {
      category: "token-exchange-grant",
      reason: "scope_malformed"
    });
    let expiresIn;
    if (body.expires_in !== void 0) {
      const requestedTTL = parseInt(body.expires_in, 10);
      if (isNaN(requestedTTL) || requestedTTL <= 0) return this.createErrorResponse("invalid_request", { description: "Invalid expires_in parameter" }, {
        category: "token-exchange-grant",
        reason: "expires_in_invalid"
      });
      expiresIn = requestedTTL;
    }
    try {
      const tokenResponse = await this.exchangeToken(subjectToken, requestedScopes, requestedResource, expiresIn, clientInfo, env);
      return new Response(JSON.stringify(tokenResponse), { headers: {
        "Content-Type": "application/json",
        ...NO_CACHE_HEADERS
      } });
    } catch (error) {
      const response = this.createOAuthErrorResponse(error);
      if (response) return response;
      throw error;
    }
  }
  /**
  * Handles the MCP Enterprise-Managed Authorization JWT-bearer grant.
  *
  * Acts as a thin shell around `runEmaPipeline`: gate non-EMA traffic, run
  * the pipeline, translate the typed `EmaValidationError` Result back to a
  * standard OAuth wire response. All validation logic lives in pure
  * functions in `src/ema/`.
  */
  async handleJwtBearerGrant(body, clientInfo, clientAuthMethod, env, requestUrl, request) {
    const enterpriseOptions = this.options.enterpriseManagedAuthorization;
    if (!enterpriseOptions) return this.createErrorResponse("unsupported_grant_type", { description: "Grant type not supported" }, {
      category: "enterprise-managed-authorization",
      reason: "grant_disabled"
    });
    if (clientAuthMethod === "none" && !enterpriseOptions.allowPublicClients) return this.createErrorResponse("invalid_client", {
      description: "Enterprise-managed authorization requires client authentication",
      statusCode: 401
    }, {
      category: "enterprise-managed-authorization",
      reason: "client_authentication_required"
    });
    const result = await this.runEmaPipeline({
      body,
      clientInfo,
      env,
      requestUrl,
      request,
      enterpriseOptions
    });
    if (!result.ok) {
      const wire = emaErrorToWire(result.error);
      return this.createErrorResponse(wire.code, { description: wire.message }, {
        category: "enterprise-managed-authorization",
        reason: result.error.reason,
        detail: result.error
      });
    }
    return new Response(JSON.stringify(result.value), { headers: {
      "Content-Type": "application/json",
      ...NO_CACHE_HEADERS
    } });
  }
  /**
  * Runs the full EMA token-request pipeline as a chain of pure validators
  * and adapter calls. Each step short-circuits on the first failure.
  *
  * Sequence:
  *   parse → validate header → trust issuer → fetch JWKS → select key →
  *   verify signature → validate claims → record jti → parse scope →
  *   run mapper → validate mapper result → compute TTL → mint token.
  */
  async runEmaPipeline(args) {
    const { body, clientInfo, env, requestUrl, request, enterpriseOptions } = args;
    const { jwksProvider, jtiStore } = this;
    const configuredResource = this.resolveNewTokenResource(body.resource);
    if (!jwksProvider || !jtiStore) throw new Error("EMA pipeline invoked without configured adapters");
    const now = Math.floor(Date.now() / 1e3);
    const parsed = parseIdJag(body.assertion, EMA_MAX_JWT_BYTES);
    if (!parsed.ok) return parsed;
    const header = validateIdJagHeader(parsed.value.header, EMA_ID_JAG_JWT_TYPE, EMA_SUPPORTED_JWT_ALGORITHMS);
    if (!header.ok) return header;
    const alg = header.value.alg;
    const trustedIssuer = await resolveTrustedIssuer({
      iss: parsed.value.rawClaims.iss,
      alg,
      resolver: enterpriseOptions.trustedIssuers,
      env,
      request,
      clientInfo
    });
    if (!trustedIssuer.ok) return trustedIssuer;
    const verified = await this.verifyAssertionSignature({
      parsed: parsed.value,
      header: header.value,
      trustedIssuer: trustedIssuer.value,
      jwksProvider,
      now
    });
    if (!verified.ok) return verified;
    const claims = validateIdJagClaims({
      rawClaims: parsed.value.rawClaims,
      trustedIssuer: trustedIssuer.value,
      expectedAudience: trustedIssuer.value.audience ?? this.getAuthorizationServerIssuer(requestUrl),
      clientId: clientInfo.clientId,
      configuredResource,
      now,
      clockSkewSeconds: enterpriseOptions.clockSkewSeconds ?? EMA_DEFAULT_CLOCK_SKEW_SECONDS,
      maxAssertionLifetimeSeconds: enterpriseOptions.maxAssertionLifetimeSeconds ?? EMA_DEFAULT_MAX_ASSERTION_LIFETIME_SECONDS
    });
    if (!claims.ok) return claims;
    const markNow = Math.floor(Date.now() / 1e3);
    const replay = await jtiStore.markUsed({
      issuer: claims.value.claims.iss,
      jti: claims.value.claims.jti,
      exp: claims.value.claims.exp,
      now: markNow,
      env
    });
    if (!replay.ok) return replay;
    const requestedScope = parseEmaScopeParam(body.scope, claims.value.assertionScopes);
    if (!requestedScope.ok) return requestedScope;
    let mapperOutput;
    try {
      mapperOutput = await enterpriseOptions.mapClaims({
        claims: claims.value.claims,
        clientInfo,
        resource: configuredResource,
        requestedScope: requestedScope.value,
        request: args.request,
        env
      });
    } catch {
      return err({ reason: "mapper_threw" });
    }
    const mapped = validateEmaMapperResult(mapperOutput);
    if (!mapped.ok) return mapped;
    const issueNow = Math.floor(Date.now() / 1e3);
    const ttl = computeEmaAccessTokenTTL({
      configuredDefaultSeconds: this.options.accessTokenTTL ?? DEFAULT_ACCESS_TOKEN_TTL,
      assertionExp: claims.value.claims.exp,
      mapperTtl: mapped.value.accessTokenTTL,
      now: issueNow,
      minTtlSeconds: KV_MIN_EXPIRATION_TTL_SECONDS
    });
    if (!ttl.ok) return ttl;
    return ok(await this.issueEmaAccessToken({
      clientId: clientInfo.clientId,
      userId: mapped.value.userId,
      mapperScope: mapped.value.scope,
      mapperProps: mapped.value.props,
      mapperMetadata: mapped.value.metadata,
      assertionScopes: claims.value.assertionScopes,
      resource: configuredResource,
      accessTokenTTLSeconds: ttl.value,
      env,
      now: issueNow
    }));
  }
  /**
  * Verifies the ID-JAG signature against the trusted issuer's JWKS,
  * force-refreshing once on a `kid` miss to accommodate IdP key rotation.
  * Uses the in-memory cached JWKS fetcher with anti-DoS cool-down.
  */
  async verifyAssertionSignature(args) {
    const alg = args.header.alg;
    const { jwksProvider } = args;
    const initialJwks = await jwksProvider.fetch(args.trustedIssuer, {
      forceRefresh: false,
      now: args.now
    });
    if (!initialJwks.ok) return initialJwks;
    let jwk = selectJwk(initialJwks.value, alg, args.header.kid);
    if (!jwk.ok && args.header.kid) {
      const refreshed = await jwksProvider.fetch(args.trustedIssuer, {
        forceRefresh: true,
        now: args.now
      });
      if (!refreshed.ok) return refreshed;
      jwk = selectJwk(refreshed.value, alg, args.header.kid);
    }
    if (!jwk.ok) return jwk;
    if (!await verifyIdJagSignature({
      alg,
      jwk: jwk.value,
      signingInput: args.parsed.signingInput,
      signature: args.parsed.signature
    })) return err({ reason: "signature_failed" });
    return ok(void 0);
  }
  /**
  * Mints the access token for an authorized EMA request.
  *
  * Uses the same grant + access-token machinery as the authorization-code
  * grant: encrypt the props, persist the grant under `grant:userId:grantId`,
  * and create an opaque access token bound to the resource as audience.
  */
  async issueEmaAccessToken(args) {
    const tokenScopes = args.assertionScopes.length > 0 ? this.downscope(args.mapperScope, args.assertionScopes) : args.mapperScope;
    const grantId = generateRandomString(16);
    const { encryptedData, key: encryptionKey } = await encryptProps(args.mapperProps);
    const grant = {
      id: grantId,
      clientId: args.clientId,
      userId: args.userId,
      scope: tokenScopes,
      metadata: args.mapperMetadata ?? null,
      encryptedProps: encryptedData,
      createdAt: args.now,
      expiresAt: args.now + args.accessTokenTTLSeconds,
      resource: args.resource
    };
    await this.saveGrantWithTTL(args.env, `grant:${args.userId}:${grantId}`, grant, args.now);
    return {
      access_token: await this.createAccessToken({
        userId: args.userId,
        grantId,
        clientId: args.clientId,
        scope: tokenScopes,
        encryptedProps: encryptedData,
        encryptionKey,
        expiresIn: args.accessTokenTTLSeconds,
        audience: args.resource,
        env: args.env
      }),
      token_type: "bearer",
      expires_in: args.accessTokenTTLSeconds,
      scope: tokenScopes.join(" "),
      resource: args.resource
    };
  }
  /**
  * Handles an RFC 7009 revocation request from an authenticated client.
  * - Access tokens: Revokes only the specific token
  * - Refresh tokens: Revokes the entire grant (access + refresh tokens)
  * Per RFC 7009 §2.1, the server MUST verify the token was issued to the client making the request.
  * @param body - The parsed request body containing token parameter
  * @param clientInfo - The authenticated client information
  * @param env - Cloudflare Worker environment variables
  * @returns Response confirming revocation or error
  */
  async revokeToken(body, clientInfo, env) {
    const token = body.token;
    const tokenTypeHint = body.token_type_hint;
    if (!token) return this.createErrorResponse("invalid_request", { description: "Token parameter is required" }, {
      category: "token-revocation",
      reason: "token_missing"
    });
    const tokenParts = token.split(":");
    if (tokenParts.length !== 3) return new Response("", { status: 200 });
    const [userId, grantId, _] = tokenParts;
    const tokenId = await generateTokenId(token);
    if (tokenTypeHint === "refresh_token") {
      if (await this.revokeRefreshIfOwned(tokenId, userId, grantId, clientInfo, env)) return new Response("", { status: 200 });
      if (await this.revokeAccessIfOwned(tokenId, userId, grantId, clientInfo, env)) return new Response("", { status: 200 });
    } else {
      if (await this.revokeAccessIfOwned(tokenId, userId, grantId, clientInfo, env)) return new Response("", { status: 200 });
      if (await this.revokeRefreshIfOwned(tokenId, userId, grantId, clientInfo, env)) return new Response("", { status: 200 });
    }
    return new Response("", { status: 200 });
  }
  /** Revoke an access token if it exists and belongs to the requesting client. */
  async revokeAccessIfOwned(tokenId, userId, grantId, clientInfo, env) {
    const tokenData = await env.OAUTH_KV.get(`token:${userId}:${grantId}:${tokenId}`, { type: "json" });
    if (!tokenData) return false;
    const tokenClientId = tokenData.grant?.clientId;
    if (tokenClientId !== void 0) {
      if (tokenClientId !== clientInfo.clientId) return false;
    } else if ((await env.OAUTH_KV.get(`grant:${userId}:${grantId}`, { type: "json" }))?.clientId !== clientInfo.clientId) return false;
    await this.revokeSpecificAccessToken(tokenId, userId, grantId, env);
    return true;
  }
  /** Revoke a refresh token (and its grant) if it exists and belongs to the requesting client. */
  async revokeRefreshIfOwned(tokenId, userId, grantId, clientInfo, env) {
    const grantData = await env.OAUTH_KV.get(`grant:${userId}:${grantId}`, { type: "json" });
    if (!grantData) return false;
    if (!(grantData.refreshTokenId === tokenId || grantData.previousRefreshTokenId === tokenId)) return false;
    if (grantData.clientId !== clientInfo.clientId) return false;
    await this.createOAuthHelpers(env).revokeGrant(grantId, userId);
    return true;
  }
  /**
  * Revokes a specific access token without affecting the refresh token
  * @param tokenId - The hashed token ID
  * @param userId - The user ID extracted from the token
  * @param grantId - The grant ID extracted from the token
  * @param env - Cloudflare Worker environment variables
  */
  async revokeSpecificAccessToken(tokenId, userId, grantId, env) {
    const tokenKey = `token:${userId}:${grantId}:${tokenId}`;
    await env.OAUTH_KV.delete(tokenKey);
  }
  /**
  * Handles the dynamic client registration endpoint (RFC 7591)
  * @param request - The HTTP request
  * @param env - Cloudflare Worker environment variables
  * @returns Response with client registration data or error
  */
  async handleClientRegistration(request, env) {
    if (!this.options.clientRegistrationEndpoint) return this.createErrorResponse("not_implemented", {
      description: "Client registration is not enabled",
      statusCode: 501
    }, {
      category: "client-registration",
      reason: "registration_disabled"
    });
    if (request.method !== "POST") return this.createErrorResponse("invalid_request", {
      description: "Method not allowed",
      statusCode: 405,
      headers: { Allow: "POST, OPTIONS" }
    }, {
      category: "client-registration",
      reason: "method_not_allowed"
    });
    if (parseInt(request.headers.get("Content-Length") || "0", 10) > 1048576) return this.createErrorResponse("invalid_request", {
      description: "Request payload too large, must be under 1 MiB",
      statusCode: 413
    }, {
      category: "client-registration",
      reason: "declared_payload_too_large"
    });
    const callbackRequest = request.clone();
    let parsedJson;
    try {
      const text = await readTextWithLimit(request, 1048576);
      if (text === void 0) {
        callbackRequest.body?.cancel().catch(() => void 0);
        return this.createErrorResponse("invalid_request", {
          description: "Request payload too large, must be under 1 MiB",
          statusCode: 413
        }, {
          category: "client-registration",
          reason: "payload_too_large"
        });
      }
      parsedJson = JSON.parse(text);
    } catch {
      return this.createErrorResponse("invalid_request", {
        description: "Invalid JSON payload",
        statusCode: 400
      }, {
        category: "client-registration",
        reason: "json_malformed"
      });
    }
    let clientMetadata;
    let metadata;
    try {
      clientMetadata = requireJsonObject(parsedJson);
      const capabilities = this.options.disallowPublicClientRegistration ? {
        ...this.serverCapabilities,
        tokenEndpointAuthMethods: this.serverCapabilities.tokenEndpointAuthMethods.filter((method) => method !== "none")
      } : this.serverCapabilities;
      metadata = resolveDynamicClientRegistrationMetadata(clientMetadata, capabilities);
    } catch (error) {
      if (this.options.disallowPublicClientRegistration && wouldRegisterPublicClient(clientMetadata, this.serverCapabilities)) return this.createErrorResponse("invalid_client_metadata", { description: "Public client registration is not allowed" }, {
        category: "client-registration",
        reason: "public_client_forbidden"
      });
      return this.createErrorResponse("invalid_client_metadata", { description: error instanceof Error ? error.message : "Invalid client metadata" }, {
        category: "client-registration",
        reason: "metadata_invalid",
        detail: error
      });
    }
    const authMethod = metadata.tokenEndpointAuthMethod;
    const isPublicClient = authMethod === "none";
    const clientId = generateRandomString(16);
    let clientSecret;
    let hashedSecret;
    if (!isPublicClient) {
      clientSecret = generateRandomString(32);
      hashedSecret = await hashSecret(clientSecret);
    }
    const clientInfo = {
      clientId,
      redirectUris: metadata.redirectUris,
      clientName: metadata.clientName,
      logoUri: metadata.logoUri,
      clientUri: metadata.clientUri,
      policyUri: metadata.policyUri,
      tosUri: metadata.tosUri,
      jwksUri: metadata.jwksUri,
      i18n: metadata.i18n,
      contacts: metadata.contacts,
      grantTypes: metadata.grantTypes,
      responseTypes: metadata.responseTypes,
      registrationDate: Math.floor(Date.now() / 1e3),
      tokenEndpointAuthMethod: authMethod,
      ...metadata.authMethodExplicit ? { authMethodExplicit: true } : {},
      ...!isPublicClient && hashedSecret ? { clientSecret: hashedSecret } : {}
    };
    if (this.options.clientRegistrationCallback) {
      let callbackResult;
      try {
        callbackResult = await Promise.resolve(this.options.clientRegistrationCallback({
          clientMetadata,
          request: callbackRequest
        }));
      } catch (error) {
        return this.createErrorResponse("server_error", {
          description: "Client registration callback failed",
          statusCode: 500
        }, {
          category: "client-registration",
          reason: "callback_failed",
          detail: error
        });
      }
      if (callbackResult !== void 0) return this.createErrorResponse(callbackResult.code || "invalid_client_metadata", {
        description: callbackResult.description || "Client registration denied",
        statusCode: callbackResult.status ?? 400
      }, {
        category: "client-registration",
        reason: "callback_denied",
        detail: callbackResult
      });
    }
    await this.putRegisteredClient(env, clientInfo, clientInfo.registrationDate);
    const response = {
      client_id: clientInfo.clientId,
      redirect_uris: clientInfo.redirectUris,
      client_name: clientInfo.clientName,
      logo_uri: clientInfo.logoUri,
      client_uri: clientInfo.clientUri,
      policy_uri: clientInfo.policyUri,
      tos_uri: clientInfo.tosUri,
      jwks_uri: clientInfo.jwksUri,
      contacts: clientInfo.contacts,
      grant_types: clientInfo.grantTypes,
      response_types: clientInfo.responseTypes,
      token_endpoint_auth_method: clientInfo.tokenEndpointAuthMethod,
      client_id_issued_at: clientInfo.registrationDate
    };
    if (clientInfo.i18n) {
      for (const [key, value] of Object.entries(clientInfo.i18n)) if (!(key in response)) response[key] = value;
    }
    if (clientSecret) {
      response.client_secret = clientSecret;
      response.client_secret_expires_at = this.options.clientRegistrationTTL !== void 0 && clientInfo.registrationDate ? clientInfo.registrationDate + this.options.clientRegistrationTTL : 0;
      response.client_secret_issued_at = clientInfo.registrationDate;
    }
    return new Response(JSON.stringify(response), {
      status: 201,
      headers: {
        "Content-Type": "application/json",
        ...NO_CACHE_HEADERS
      }
    });
  }
  /**
  * Handles API requests by validating the access token and calling the API handler
  * @param request - The HTTP request
  * @param env - Cloudflare Worker environment variables
  * @param ctx - Cloudflare Worker execution context
  * @returns Response from the API handler or error
  */
  async handleApiRequest(request, env, ctx, apiRoute) {
    const url = new URL(request.url);
    const { resourceServer } = apiRoute;
    const configuredResource = resourceServer.resourceMetadata.resource;
    const externalTokenResolver = resourceServer.resolveExternalToken;
    const resourceMetadataUrl = this.getResourceMetadataUrlForRequest(url, resourceServer);
    const challenge = /* @__PURE__ */ __name((error, description, scopes = []) => this.buildWwwAuthenticateHeader(resourceMetadataUrl, error, description, scopes, resourceServer), "challenge");
    const authHeader = request.headers.get("Authorization");
    const bearerMatch = authHeader ? /^Bearer[\t ]+([^\s,]+)$/i.exec(authHeader) : null;
    if (!bearerMatch) return new Response(null, {
      status: 401,
      headers: {
        ...NO_CACHE_HEADERS,
        "WWW-Authenticate": challenge()
      }
    });
    const accessToken3 = bearerMatch[1];
    const parts = accessToken3.split(":");
    const isPossiblyInternalFormat = parts.length === 3;
    let tokenData = null;
    let userId = "";
    let grantId = "";
    if (isPossiblyInternalFormat) {
      [userId, grantId] = parts;
      const id = await generateTokenId(accessToken3);
      tokenData = await env.OAUTH_KV.get(`token:${userId}:${grantId}:${id}`, { type: "json" });
    }
    if (!tokenData && (!externalTokenResolver || isIssuedTokenFormat(accessToken3))) return this.createErrorResponse("invalid_token", {
      description: "Invalid access token",
      statusCode: 401,
      headers: { "WWW-Authenticate": challenge("invalid_token") }
    }, {
      category: "protected-resource",
      reason: "token_not_found"
    });
    if (tokenData) {
      const tokenAudience = this.resolveStoredTokenAudience(tokenData.audience);
      if (!isExactResource(tokenAudience, configuredResource)) return this.createErrorResponse("invalid_token", {
        description: "Access token is not bound to the configured resource",
        statusCode: 401,
        headers: { "WWW-Authenticate": challenge("invalid_token") }
      }, {
        category: "protected-resource",
        reason: "token_audience_unbound"
      });
      const now = Math.floor(Date.now() / 1e3);
      if (tokenData.expiresAt < now) return this.createErrorResponse("invalid_token", {
        description: "Access token expired",
        statusCode: 401,
        headers: { "WWW-Authenticate": challenge("invalid_token") }
      }, {
        category: "protected-resource",
        reason: "token_expired"
      });
      if (tokenAudience) {
        const requestUrl = new URL(request.url);
        const resourceServer$1 = `${requestUrl.protocol}//${requestUrl.host}${requestUrl.pathname}${requestUrl.search}`;
        if (!(Array.isArray(tokenAudience) ? tokenAudience : [tokenAudience]).some((aud) => audienceMatches(resourceServer$1, aud))) return this.createErrorResponse("invalid_token", {
          description: "Token audience does not match resource server",
          statusCode: 401,
          headers: { "WWW-Authenticate": challenge("invalid_token", "Invalid audience") }
        }, {
          category: "protected-resource",
          reason: "audience_mismatch"
        });
      }
      ctx.props = await decryptProps(await unwrapKeyWithToken(accessToken3, tokenData.wrappedEncryptionKey), tokenData.grant.encryptedProps);
      ctx.auth = {
        token: accessToken3,
        audience: configuredResource,
        expiresAt: tokenData.expiresAt,
        scope: [...tokenData.scope || tokenData.grant.scope],
        userId: tokenData.userId,
        clientId: tokenData.grant.clientId
      };
    } else if (externalTokenResolver) {
      let ext;
      try {
        ext = await externalTokenResolver({
          token: accessToken3,
          request,
          env
        });
      } catch (error) {
        const response = this.createExternalTokenErrorResponse(error, resourceMetadataUrl, resourceServer);
        if (response) return response;
        throw error;
      }
      if (!ext) return this.createErrorResponse("invalid_token", {
        description: "Invalid access token",
        statusCode: 401,
        headers: { "WWW-Authenticate": challenge("invalid_token") }
      }, {
        category: "protected-resource",
        reason: "external_token_rejected"
      });
      if (typeof ext.audience !== "string" || !isExactResource(ext.audience, configuredResource)) return this.createErrorResponse("invalid_token", {
        description: "External access token is not bound to the configured resource",
        statusCode: 401,
        headers: { "WWW-Authenticate": challenge("invalid_token") }
      }, {
        category: "protected-resource",
        reason: "external_audience_unbound"
      });
      if (ext.audience) {
        const requestUrl = new URL(request.url);
        const resourceServer$1 = `${requestUrl.protocol}//${requestUrl.host}${requestUrl.pathname}${requestUrl.search}`;
        if (!(Array.isArray(ext.audience) ? ext.audience : [ext.audience]).some((aud) => audienceMatches(resourceServer$1, aud))) return this.createErrorResponse("invalid_token", {
          description: "Token audience does not match resource server",
          statusCode: 401,
          headers: { "WWW-Authenticate": challenge("invalid_token", "Invalid audience") }
        }, {
          category: "protected-resource",
          reason: "external_audience_mismatch"
        });
      }
      ctx.props = ext.props;
      ctx.auth = {
        token: accessToken3,
        audience: configuredResource,
        scope: []
      };
    }
    if (!env.OAUTH_PROVIDER) env.OAUTH_PROVIDER = this.createOAuthHelpers(env);
    const apiHandler = apiRoute.handler;
    if (apiHandler.type === HandlerType.EXPORTED_HANDLER) return apiHandler.handler.fetch(request, env, ctx);
    else return new apiHandler.handler(ctx, env).fetch(request);
  }
  /**
  * Creates the helper methods object for OAuth operations
  * This is passed to the handler functions to allow them to interact with the OAuth system
  * @param env - Cloudflare Worker environment variables
  * @returns An instance of OAuthHelpers
  */
  createOAuthHelpers(env) {
    return new OAuthHelpersImpl(env, this);
  }
  /**
  * Saves a grant to KV with appropriate TTL based on expiration
  * @param env - The environment bindings
  * @param grantKey - The KV key for the grant
  * @param grantData - The grant data to save
  * @param now - Current timestamp in seconds
  */
  async saveGrantWithTTL(env, grantKey, grantData, now) {
    const minExpiration = now + KV_MIN_EXPIRATION_TTL_SECONDS + KV_EXPIRATION_CLAMP_MARGIN_SECONDS;
    const kvOptions = grantData.expiresAt !== void 0 ? { expiration: Math.max(grantData.expiresAt, minExpiration) } : {};
    try {
      await env.OAUTH_KV.put(grantKey, JSON.stringify(grantData), grantPutOptions(grantData, kvOptions));
    } catch (error) {
      this.throwRetryableTokenStorageErrorIfKvRateLimited(error);
      throw error;
    }
  }
  throwRetryableTokenStorageErrorIfKvRateLimited(error) {
    if (!this.isKvRateLimitError(error)) return;
    throw new OAuthError("temporarily_unavailable", {
      description: "Token issuance is temporarily unavailable; retry shortly",
      statusCode: 429,
      headers: { "Retry-After": "30" },
      internal: {
        category: "token-issuance",
        reason: "kv_rate_limited",
        detail: error
      }
    });
  }
  isKvRateLimitError(error) {
    if (!(error instanceof Error)) return false;
    return /KV .*failed: 429 Too Many Requests/i.test(error.message) || /429 Too Many Requests/i.test(error.message);
  }
  /**
  * Fetches client information from KV storage or via CIMD (Client ID Metadata Document)
  * This method is not private because `OAuthHelpers` needs to call it. Note that since
  * `OAuthProviderImpl` is not exposed outside this module, this is still effectively
  * module-private.
  *
  * Supports CIMD: If clientId is an HTTPS URL with a non-root path, the metadata
  * document will be fetched from that URL instead of looking up in KV storage.
  *
  * @param env - Cloudflare Worker environment variables
  * @param clientId - The client ID to look up (can be a regular ID or an HTTPS URL for CIMD)
  * @returns The client information, or null if the client does not exist. Null means
  * definitive absence; failures to determine the answer throw instead (KV errors
  * propagate, and a CIMD metadata fetch failure throws `CimdFetchError`), so an
  * upstream outage is distinguishable from an unregistered client.
  */
  /**
  * Write a client record that is subject to `clientRegistrationTTL`. The record carries
  * the expiry it was written with, so a later token request can tell a registration the
  * provider may renew from a permanent one without listing KV. With the TTL unset the
  * record is written to last, and any stamp from an earlier configuration is dropped.
  */
  async putRegisteredClient(env, client, now) {
    const ttl = this.options.clientRegistrationTTL;
    const { registrationExpiresAt: _previous, ...record } = client;
    if (ttl === void 0) {
      await env.OAUTH_KV.put(`client:${client.clientId}`, JSON.stringify(record));
      return;
    }
    await env.OAUTH_KV.put(`client:${client.clientId}`, JSON.stringify({
      ...record,
      registrationExpiresAt: now + ttl
    }), { expirationTtl: ttl });
  }
  /**
  * Renew a dynamically registered client whose registration has passed half of
  * `clientRegistrationTTL`, so a client still exchanging tokens does not vanish from
  * under its live grants. Without this, a grant that outlives its registration fails
  * every refresh with `invalid_client` although nothing was revoked. Only records
  * stamped with `registrationExpiresAt` qualify: CIMD clients are never stored,
  * `createClient()` records never expire, and a record from before the stamp existed
  * cannot be told from a permanent one, so it keeps its original schedule and
  * re-registers once. The half-life rule bounds this to one write per client per half
  * TTL. Best effort: the token response it follows has already been produced.
  *
  * KV has no compare-and-set, so a `deleteClient()` that lands between the read below and
  * the write is undone by it, as it would be by a concurrent `updateClient()`. The window
  * is one KV round trip, once per client per half TTL; closing it needs the serialised
  * storage of #237.
  */
  async renewClientRegistrationIfDue(env, client, now) {
    const ttl = this.options.clientRegistrationTTL;
    if (ttl === void 0 || client.registrationExpiresAt === void 0) return;
    if (client.registrationExpiresAt - now > ttl / 2) return;
    try {
      const current = await env.OAUTH_KV.get(`client:${client.clientId}`, { type: "json" });
      if (current) await this.putRegisteredClient(env, current, now);
    } catch (error) {
      console.warn(`Failed to renew client registration ${client.clientId}:`, error);
    }
  }
  async getClient(env, clientId) {
    if (isClientIdMetadataDocumentUrl(clientId)) {
      if (!this.options.clientIdMetadataDocumentEnabled) {
        const clientKey$1 = `client:${clientId}`;
        return env.OAUTH_KV.get(clientKey$1, { type: "json" });
      }
      if (!this.hasGlobalFetchStrictlyPublic()) throw new Error(`CIMD is enabled but 'global_fetch_strictly_public' compatibility flag is not set.`);
      try {
        return await fetchClientIdMetadataDocument(clientId, this.serverCapabilities, env.OAUTH_KV, this.options.clientIdMetadataDocumentFallback);
      } catch (error) {
        console.warn(`CIMD fetch failed for ${clientId}:`, error instanceof Error ? error.message : error);
        throw new CimdFetchError(clientId, error);
      }
    }
    const clientKey = `client:${clientId}`;
    return env.OAUTH_KV.get(clientKey, { type: "json" });
  }
  /** Resolve a value to the registry's canonical spelling, requiring one value. */
  /**
  * Resolve a stored grant or token resource. A 0.x record may hold an array; it resolves
  * when exactly one configured resource appears in it, so multi-audience grants for two
  * resources this server still hosts are ambiguous and fail closed.
  */
  findStoredConfiguredResource(value) {
    if (!Array.isArray(value)) return this.findConfiguredResource(value);
    const matches = /* @__PURE__ */ new Set();
    for (const entry of value) {
      const configured = this.findConfiguredResource(entry);
      if (configured) matches.add(configured);
    }
    return matches.size === 1 ? [...matches][0] : void 0;
  }
  findConfiguredResource(value) {
    const distinct = Array.isArray(value) ? [...new Set(value)] : [value];
    const singular = distinct.length === 1 ? distinct[0] : void 0;
    if (typeof singular !== "string" || !validateResourceUri(singular)) return void 0;
    return this.resourceServers.map((server) => server.resourceMetadata.resource).find((configured) => isExactResource(singular, configured));
  }
  /**
  * Resolve a client-supplied RFC 8707 resource indicator to a configured resource.
  *
  * An exact match wins. Otherwise a request may name the URL it uses at the resource
  * when that URL differs from a configured resource only by query parameters the
  * configured resource does not constrain, such as `https://mcp.example.com/mcp?mode=x`
  * for `https://mcp.example.com/mcp`. The resource server already treats that URL as
  * covered by the resource (its 401 points at the resource's metadata, and the
  * resource's tokens are accepted there), and RFC 8707 §2.2 lets the authorization
  * server map a requested value to a more general resource. The audience stays the
  * configured resource, so the token is no broader. See {@link findCoveringResource}.
  * Only client requests use this; stored audiences and configuration stay exact.
  */
  findRequestedResource(value) {
    const exact = this.findConfiguredResource(value);
    if (exact) return exact;
    const distinct = Array.isArray(value) ? [...new Set(value)] : [value];
    const singular = distinct.length === 1 ? distinct[0] : void 0;
    if (typeof singular !== "string" || !validateResourceUri(singular)) return void 0;
    return findCoveringResource(singular, this.resourceServers.map((server) => server.resourceMetadata.resource));
  }
  /** Select the audience for a new interactive authorization. */
  resolveAuthorizationRequestResource(requestedResource) {
    if (requestedResource === void 0) {
      const defaultResource = this.getDefaultAuthorizationResource();
      if (defaultResource) return defaultResource;
      throw new AuthorizationError("invalid_target", { description: "The resource parameter is required when the authorization server has multiple resources" });
    }
    const configured = this.findRequestedResource(requestedResource);
    if (!configured) throw new AuthorizationError("invalid_target", { description: "The resource parameter must name exactly one configured protected resource" });
    return configured;
  }
  /** Whether an existing grant belongs to the replacement bucket for a resource. */
  shouldReplaceGrantForResource(grantResource, resource) {
    if (grantResource === void 0) return this.getLegacyGrantResource() === resource;
    return isExactResource(grantResource, resource);
  }
  /** Select the audience for a new non-interactive grant such as EMA. */
  resolveNewTokenResource(requestedResource) {
    try {
      return this.resolveAuthorizationRequestResource(requestedResource);
    } catch (error) {
      if (error instanceof AuthorizationError) throw new OAuthError("invalid_target", {
        description: error.description,
        internal: {
          category: "resource-indicator",
          reason: "resource_invalid",
          detail: error
        }
      });
      throw error;
    }
  }
  /** Validate explicit resource syntax and configured-resource policy. */
  validateTokenRequestResourceIndicator(requestedResource) {
    if (requestedResource === void 0) return;
    if (!this.findRequestedResource(requestedResource)) throw new OAuthError("invalid_target", {
      description: "The resource parameter must name exactly one configured protected resource",
      internal: {
        category: "resource-indicator",
        reason: "resource_not_configured"
      }
    });
  }
  /** Resolve token exchange strictly within the subject token's audience ceiling. */
  resolveTokenExchangeResource(requestedResource, subjectResource) {
    const subjectAudience = this.findStoredConfiguredResource(this.resolveStoredTokenAudience(subjectResource));
    if (!subjectAudience) throw new OAuthError("invalid_target", {
      description: "Subject token is not bound to a configured resource",
      internal: {
        category: "resource-indicator",
        reason: "subject_token_audience_unbound"
      }
    });
    const resourceWasProvided = requestedResource !== void 0;
    const requestedAudience = resourceWasProvided ? this.findRequestedResource(requestedResource) : void 0;
    if (resourceWasProvided && (!requestedAudience || requestedAudience !== subjectAudience)) throw new OAuthError("invalid_target", {
      description: "The requested resource must exactly match the subject token audience",
      internal: {
        category: "resource-indicator",
        reason: "resource_subject_token_mismatch"
      }
    });
    return subjectAudience;
  }
  /**
  * Resolves an access-token audience from a token request and its authorization grant.
  * The configured canonical resource is inherited when omitted and cannot be overridden.
  *
  * The grant is checked before the request. A grant bound to a resource the server no longer
  * hosts fails with `invalid_grant` even when the request names that resource, as a client
  * repeating its grant's resource on refresh does: the grant is the defect, and `invalid_grant`
  * makes conformant clients discard their tokens and re-authorize, where `invalid_target`
  * would make them fail.
  */
  resolveTokenResource(requestedResource, grant) {
    const grantedResource = grant.resource;
    const resourceWasProvided = requestedResource !== void 0;
    const canonicalRequestedResource = resourceWasProvided ? this.findRequestedResource(requestedResource) : void 0;
    const binding = this.resolveGrantBinding(grantedResource);
    if (resourceWasProvided && !canonicalRequestedResource) throw new OAuthError("invalid_target", {
      description: "The resource parameter must name exactly one configured protected resource",
      internal: {
        category: "resource-indicator",
        reason: "resource_not_configured"
      }
    });
    if (resourceWasProvided && canonicalRequestedResource !== binding.resource) throw binding.legacy ? new OAuthError("invalid_target", {
      description: "The requested resource does not match the server legacy-grant migration policy",
      internal: {
        category: "resource-indicator",
        reason: "legacy_grant_resource_mismatch"
      }
    }) : new OAuthError("invalid_target", {
      description: "The requested resource does not match the authorization grant",
      internal: {
        category: "resource-indicator",
        reason: "resource_grant_mismatch"
      }
    });
    return {
      audience: binding.resource,
      ...grantedResource === binding.resource ? {} : { grantResourceBackfill: binding.resource }
    };
  }
  /**
  * The configured resource a stored grant belongs to: the one it is bound to, or for a grant
  * stored with no resource, the legacy-grant migration resource. Throws `invalid_grant` when
  * there is none, since only re-authorization can repair the grant.
  */
  resolveGrantBinding(grantedResource) {
    if (grantedResource !== void 0) {
      const resource$1 = this.findStoredConfiguredResource(grantedResource);
      if (!resource$1) throw new OAuthError("invalid_grant", {
        description: "The authorization grant is bound to a resource this server no longer serves. Authorize again.",
        internal: {
          category: "resource-indicator",
          reason: "grant_audience_unbound"
        }
      });
      return {
        resource: resource$1,
        legacy: false
      };
    }
    const resource = this.getLegacyGrantResource();
    if (!resource) throw new OAuthError("invalid_grant", {
      description: "This legacy authorization grant has no resource binding and must be reauthorized",
      internal: {
        category: "resource-indicator",
        reason: "legacy_grant_unbound"
      }
    });
    return {
      resource,
      legacy: true
    };
  }
  /**
  * Creates and stores an access token
  * @param params - Options for creating the access token
  * @returns The access token string
  */
  async createAccessToken(params) {
    const { userId, grantId, clientId, scope, encryptedProps, encryptionKey, expiresIn, audience, env } = params;
    if (!isValidAccessTokenTTL(expiresIn)) throw new OAuthError("invalid_request", {
      description: "Requested token lifetime must be at least 60 seconds",
      internal: {
        category: "token-issuance",
        reason: "requested_ttl_too_short"
      }
    });
    const accessToken3 = `${userId}:${grantId}:${generateRandomString(TOKEN_LENGTH)}`;
    const now = Math.floor(Date.now() / 1e3);
    const accessTokenId = await generateTokenId(accessToken3);
    const accessTokenData = {
      id: accessTokenId,
      grantId,
      userId,
      createdAt: now,
      expiresAt: now + expiresIn,
      audience,
      scope,
      wrappedEncryptionKey: await wrapKeyWithToken(accessToken3, encryptionKey),
      grant: {
        clientId,
        scope,
        encryptedProps
      }
    };
    try {
      await env.OAUTH_KV.put(`token:${userId}:${grantId}:${accessTokenId}`, JSON.stringify(accessTokenData), { expirationTtl: expiresIn });
    } catch (error) {
      this.throwRetryableTokenStorageErrorIfKvRateLimited(error);
      throw error;
    }
    return accessToken3;
  }
  /**
  * Restricts requested scopes to the scopes available for the current flow.
  * If no scope is requested, all available scopes are returned.
  * @param requestedScope - The scope parameter from the request (string or array)
  * @param allowedScopes - The maximum scopes available for the current flow
  * @returns The requested scopes that are included in the allowed scopes
  */
  downscope(requestedScope, allowedScopes) {
    if (!requestedScope) return allowedScopes;
    return (typeof requestedScope === "string" ? requestedScope.split(" ").filter(Boolean) : requestedScope).filter((scope) => allowedScopes.includes(scope));
  }
  /**
  * Checks if the global_fetch_strictly_public compatibility flag is enabled.
  * This flag is required for CIMD to prevent SSRF attacks.
  * See: https://developers.cloudflare.com/workers/configuration/compatibility-flags/#global-fetch-strictly-public
  */
  hasGlobalFetchStrictlyPublic() {
    return !!(typeof Cloudflare !== "undefined" && Cloudflare.compatibilityFlags ? Cloudflare.compatibilityFlags : null)?.global_fetch_strictly_public;
  }
  /**
  * Builds a WWW-Authenticate header value with resource_metadata per RFC 9728 §5.1
  */
  buildWwwAuthenticateHeader(resourceMetadataUrl, error, errorDescription, requiredScopes = [], resourceServer = this.resourceServers[0]) {
    let header = 'Bearer realm="OAuth"';
    if (resourceMetadataUrl) header += `, resource_metadata="${resourceMetadataUrl}"`;
    if (error) header += `, error="${error}"`;
    const challengeScopes = requiredScopes.length > 0 ? this.normalizeProtectedResourceScopes(requiredScopes) : this.getProtectedResourceScopes(resourceServer);
    if (challengeScopes.length > 0) header += `, scope="${challengeScopes.join(" ")}"`;
    if (errorDescription) header += `, error_description="${errorDescription}"`;
    return header;
  }
  /** Build the RFC 9728 well-known URL for the configured canonical resource. */
  getConfiguredResourceMetadataUrl(resource) {
    const authorityStart = resource.indexOf("://") + 3;
    const suffixOffset = resource.slice(authorityStart).search(/[/?]/);
    const suffixStart = suffixOffset === -1 ? resource.length : authorityStart + suffixOffset;
    let suffix = resource.slice(suffixStart);
    if (suffix === "/") suffix = "";
    if (suffix.startsWith("/?")) suffix = suffix.slice(1);
    return resource.slice(0, suffixStart) + PROTECTED_RESOURCE_WELL_KNOWN_PREFIX + suffix;
  }
  /**
  * RFC 9728 §3.3 requires metadata fetched from a challenge to identify the
  * original protected-resource URL. Descendant and alias routes can still use
  * a base audience, but must not advertise a document for a different URL.
  */
  getResourceMetadataUrlForRequest(requestUrl, resourceServer) {
    const configuredResource = resourceServer.resourceMetadata.resource;
    if (isExactResource(requestUrl.href, configuredResource)) return this.getConfiguredResourceMetadataUrl(configuredResource);
    const resourceUrl = new URL(configuredResource);
    if (requestUrl.origin === resourceUrl.origin && requestCarriesResourceQuery(requestUrl, resourceUrl) && isPathDescendant(requestUrl.pathname, resourceUrl.pathname)) return this.getConfiguredResourceMetadataUrl(configuredResource);
  }
  /**
  * Helper function to create OAuth error responses.
  *
  * `internal` (optional) carries a tagged, server-side-only reason. It is
  * forwarded to the deployer's `onError` hook but never placed on the wire,
  * so the public response stays RFC-compliant and free of information leak
  * while the deployer can still observe which check failed.
  */
  createErrorResponse(code, options, internal, request) {
    const { description } = options;
    const responseStatus = options.statusCode ?? 400;
    const responseHeaders = {
      ...NO_CACHE_HEADERS,
      ...options.headers ?? {}
    };
    const customErrorResponse = this.options.onError?.({
      code,
      description,
      status: responseStatus,
      headers: responseHeaders,
      internal,
      ...request ? { request } : {}
    });
    const body = JSON.stringify({
      error: code,
      error_description: description
    });
    const response = customErrorResponse ?? new Response(body, {
      status: responseStatus,
      headers: {
        "Content-Type": "application/json",
        ...responseHeaders
      }
    });
    this.errorResponses.add(response);
    return response;
  }
};
var ExternalTokenError = class extends Error {
  static {
    __name(this, "ExternalTokenError");
  }
  /**
  * Creates an intentional external-token validation error.
  * @param code - Standard OAuth error code to return
  * @param options - Public response details
  */
  constructor(code, options) {
    super(options.description);
    this.name = "ExternalTokenError";
    this.code = code;
    this.description = options.description;
    this.statusCode = options.statusCode;
    this.headers = options.headers;
    this.requiredScopes = options.requiredScopes;
  }
};
var CimdFetchError = class extends Error {
  static {
    __name(this, "CimdFetchError");
  }
  /**
  * Creates an error for a failed CIMD fetch or validation.
  * @param metadataUrl - The CIMD URL that could not be resolved
  * @param cause - The underlying fetch or validation failure
  */
  constructor(metadataUrl, cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    super(`CIMD fetch failed for ${metadataUrl}: ${detail}`);
    this.reason = "metadata_resolution_failed";
    this.name = "CimdFetchError";
    this.metadataUrl = metadataUrl;
    this.detail = detail;
  }
};
var DEFAULT_ACCESS_TOKEN_TTL = 3600;
var DEFAULT_REFRESH_TOKEN_TTL = 720 * 60 * 60;
var DEFAULT_CLIENT_REGISTRATION_TTL = 2160 * 60 * 60;
var KV_MIN_EXPIRATION_TTL_SECONDS = 60;
function wouldRegisterPublicClient(clientMetadata, server) {
  if (!clientMetadata) return false;
  try {
    return resolveDynamicClientRegistrationMetadata(clientMetadata, server).tokenEndpointAuthMethod === "none";
  } catch {
    return false;
  }
}
__name(wouldRegisterPublicClient, "wouldRegisterPublicClient");
function withRequiredScopes(metadata, requiredScopes) {
  if (!metadata || typeof metadata !== "object") return metadata;
  const { scopes_supported: deprecated, ...rest } = metadata;
  const scopes = resolveRequiredScopes(requiredScopes, deprecated);
  return scopes === void 0 ? rest : {
    ...rest,
    scopes_supported: scopes
  };
}
__name(withRequiredScopes, "withRequiredScopes");
function isValidRefreshTokenTTL(ttl) {
  return ttl === 0 || isValidAccessTokenTTL(ttl);
}
__name(isValidRefreshTokenTTL, "isValidRefreshTokenTTL");
function parsePurgeCursor(cursor) {
  if (cursor === void 0) return { phase: "grants" };
  const separator = cursor.indexOf(":");
  const phase = cursor.slice(0, separator);
  if (separator < 0 || phase !== "grants" && phase !== "tokens") throw new TypeError("Invalid purgeExpiredData cursor");
  const kvCursor = cursor.slice(separator + 1);
  return kvCursor ? {
    phase,
    kvCursor
  } : { phase };
}
__name(parsePurgeCursor, "parsePurgeCursor");
function grantsNoneOfTheRequestedScopes(requested, granted) {
  return (typeof requested === "string" ? requested.split(" ").filter(Boolean) : requested ?? []).length > 0 && granted.length === 0;
}
__name(grantsNoneOfTheRequestedScopes, "grantsNoneOfTheRequestedScopes");
async function readTextWithLimit(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let total = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      reader.cancel().catch(() => void 0);
      return;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
__name(readTextWithLimit, "readTextWithLimit");
function isValidAccessTokenTTL(value) {
  return Number.isInteger(value) && value >= KV_MIN_EXPIRATION_TTL_SECONDS;
}
__name(isValidAccessTokenTTL, "isValidAccessTokenTTL");
var KV_EXPIRATION_CLAMP_MARGIN_SECONDS = 5;
var DEFAULT_PURGE_BATCH_SIZE = 50;
var MAX_KV_LIST_LIMIT = 1e3;
var DEFAULT_REVOKE_EXISTING_GRANTS_BATCH_SIZE = 50;
var MAX_KV_METADATA_BYTES = 1024;
function grantKeyMetadata(grant) {
  const metadata = { clientId: grant.clientId };
  if (grant.resource !== void 0) metadata.resource = grant.resource;
  return new TextEncoder().encode(JSON.stringify(metadata)).byteLength <= MAX_KV_METADATA_BYTES ? metadata : void 0;
}
__name(grantKeyMetadata, "grantKeyMetadata");
function grantPutOptions(grant, expiry = {}) {
  const metadata = grantKeyMetadata(grant);
  return metadata ? {
    ...expiry,
    metadata
  } : expiry;
}
__name(grantPutOptions, "grantPutOptions");
function parseGrantKey(name) {
  const rest = name.slice(6);
  const separator = rest.lastIndexOf(":");
  if (!name.startsWith("grant:") || separator <= 0 || separator === rest.length - 1) return void 0;
  return {
    userId: rest.slice(0, separator),
    grantId: rest.slice(separator + 1)
  };
}
__name(parseGrantKey, "parseGrantKey");
function isGrantKeyMetadata(value) {
  if (typeof value !== "object" || value === null) return false;
  const { clientId, resource } = value;
  return typeof clientId === "string" && (resource === void 0 || typeof resource === "string" || Array.isArray(resource));
}
__name(isGrantKeyMetadata, "isGrantKeyMetadata");
var TOKEN_LENGTH = 32;
var ISSUED_GRANT_ID_PATTERN = /^[A-Za-z0-9_-]{16}$/;
var ISSUED_TOKEN_SECRET_PATTERN = /* @__PURE__ */ new RegExp(`^[A-Za-z0-9_-]{${TOKEN_LENGTH}}$`);
function audienceMatches(resourceServerUrl, audienceValue) {
  try {
    const resource = new URL(resourceServerUrl);
    const audience = new URL(audienceValue);
    if (resource.origin !== audience.origin) return false;
    if (!requestCarriesResourceQuery(resource, audience)) return false;
    if (audience.pathname === "/" || audience.pathname === "") return true;
    const descendantPrefix = audience.pathname.endsWith("/") ? audience.pathname : audience.pathname + "/";
    return resource.pathname === audience.pathname || resource.pathname.startsWith(descendantPrefix);
  } catch {
    return false;
  }
}
__name(audienceMatches, "audienceMatches");
function isExactResource(value, configuredResource) {
  if (Array.isArray(value)) return value.some((entry) => typeof entry === "string" && resourceMatches(entry, configuredResource));
  return typeof value === "string" && resourceMatches(value, configuredResource);
}
__name(isExactResource, "isExactResource");
function withoutBodyForHead(request, response) {
  if (request.method !== "HEAD") return response;
  return new Response(null, {
    status: response.status,
    headers: response.headers
  });
}
__name(withoutBodyForHead, "withoutBodyForHead");
function isPathDescendant(candidate, base) {
  if (base === "" || base === "/") return true;
  if (base.endsWith("/")) return candidate.startsWith(base);
  return candidate === base || candidate.startsWith(`${base}/`);
}
__name(isPathDescendant, "isPathDescendant");
async function hashSecret(secret) {
  return generateTokenId(secret);
}
__name(hashSecret, "hashSecret");
function parseBasicAuthorizationHeader(header) {
  if (!header) return { kind: "not-basic" };
  const schemeEnd = header.search(/[ \t]/);
  if ((schemeEnd === -1 ? header : header.slice(0, schemeEnd)).toLowerCase() !== "basic") return { kind: "not-basic" };
  if (schemeEnd === -1) return { kind: "malformed" };
  const encodedCredentials = header.slice(schemeEnd).trim();
  if (!encodedCredentials || /[ \t]/.test(encodedCredentials)) return { kind: "malformed" };
  try {
    const credentials = atob(encodedCredentials);
    const separatorIndex = credentials.indexOf(":");
    if (separatorIndex === -1) return { kind: "malformed" };
    return {
      kind: "credentials",
      clientId: decodeFormUrlEncodedComponent(credentials.slice(0, separatorIndex)),
      clientSecret: decodeFormUrlEncodedComponent(credentials.slice(separatorIndex + 1))
    };
  } catch {
    return { kind: "malformed" };
  }
}
__name(parseBasicAuthorizationHeader, "parseBasicAuthorizationHeader");
function decodeFormUrlEncodedComponent(value) {
  return decodeURIComponent(value.replace(/\+/g, " "));
}
__name(decodeFormUrlEncodedComponent, "decodeFormUrlEncodedComponent");
function isIssuedTokenFormat(token) {
  const parts = token.split(":");
  if (parts.length < 3) return false;
  const secret = parts[parts.length - 1];
  const grantId = parts[parts.length - 2];
  return parts.slice(0, -2).join(":").length > 0 && ISSUED_GRANT_ID_PATTERN.test(grantId) && ISSUED_TOKEN_SECRET_PATTERN.test(secret);
}
__name(isIssuedTokenFormat, "isIssuedTokenFormat");
function generateRandomString(length) {
  const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let result = "";
  const values = new Uint8Array(length);
  crypto.getRandomValues(values);
  for (let i = 0; i < length; i++) result += characters.charAt(values[i] % 64);
  return result;
}
__name(generateRandomString, "generateRandomString");
async function generateTokenId(token) {
  const data = new TextEncoder().encode(token);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(generateTokenId, "generateTokenId");
function isLoopbackUri(uri) {
  try {
    return isLoopbackHostname(new URL(uri).hostname);
  } catch {
    return false;
  }
}
__name(isLoopbackUri, "isLoopbackUri");
function isValidRedirectUri(requestUri, registeredUris) {
  return registeredUris.some((registered) => {
    if (isLoopbackUri(requestUri) && isLoopbackUri(registered)) try {
      const reqUrl = new URL(requestUri);
      const regUrl = new URL(registered);
      return reqUrl.protocol === regUrl.protocol && reqUrl.hostname === regUrl.hostname && reqUrl.pathname === regUrl.pathname && reqUrl.search === regUrl.search;
    } catch {
      return false;
    }
    return requestUri === registered;
  });
}
__name(isValidRedirectUri, "isValidRedirectUri");
function base64UrlEncode(str) {
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
__name(base64UrlEncode, "base64UrlEncode");
function arrayBufferToBase64(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)));
}
__name(arrayBufferToBase64, "arrayBufferToBase64");
function base64ToArrayBuffer(base64) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes.buffer;
}
__name(base64ToArrayBuffer, "base64ToArrayBuffer");
async function encryptProps(data) {
  const key = await crypto.subtle.generateKey({
    name: "AES-GCM",
    length: 256
  }, true, ["encrypt", "decrypt"]);
  const iv = new Uint8Array(12);
  const jsonData = JSON.stringify(data);
  const encodedData = new TextEncoder().encode(jsonData);
  return {
    encryptedData: arrayBufferToBase64(await crypto.subtle.encrypt({
      name: "AES-GCM",
      iv
    }, key, encodedData)),
    key
  };
}
__name(encryptProps, "encryptProps");
async function decryptProps(key, encryptedData) {
  const encryptedBuffer = base64ToArrayBuffer(encryptedData);
  const iv = new Uint8Array(12);
  const decryptedBuffer = await crypto.subtle.decrypt({
    name: "AES-GCM",
    iv
  }, key, encryptedBuffer);
  const jsonData = new TextDecoder().decode(decryptedBuffer);
  return JSON.parse(jsonData);
}
__name(decryptProps, "decryptProps");
var WRAPPING_KEY_HMAC_KEY = new Uint8Array([
  34,
  126,
  38,
  134,
  141,
  241,
  225,
  109,
  128,
  112,
  234,
  23,
  151,
  91,
  71,
  166,
  130,
  24,
  250,
  135,
  40,
  174,
  222,
  133,
  181,
  29,
  74,
  217,
  150,
  202,
  202,
  67
]);
async function deriveKeyFromToken(tokenStr) {
  const encoder = new TextEncoder();
  const hmacKey$1 = await crypto.subtle.importKey("raw", WRAPPING_KEY_HMAC_KEY, {
    name: "HMAC",
    hash: "SHA-256"
  }, false, ["sign"]);
  const hmacResult = await crypto.subtle.sign("HMAC", hmacKey$1, encoder.encode(tokenStr));
  return await crypto.subtle.importKey("raw", hmacResult, { name: "AES-KW" }, false, ["wrapKey", "unwrapKey"]);
}
__name(deriveKeyFromToken, "deriveKeyFromToken");
async function wrapKeyWithToken(tokenStr, keyToWrap) {
  const wrappingKey = await deriveKeyFromToken(tokenStr);
  return arrayBufferToBase64(await crypto.subtle.wrapKey("raw", keyToWrap, wrappingKey, { name: "AES-KW" }));
}
__name(wrapKeyWithToken, "wrapKeyWithToken");
async function unwrapKeyWithToken(tokenStr, wrappedKeyBase64) {
  const wrappingKey = await deriveKeyFromToken(tokenStr);
  const wrappedKeyBuffer = base64ToArrayBuffer(wrappedKeyBase64);
  return await crypto.subtle.unwrapKey("raw", wrappedKeyBuffer, wrappingKey, { name: "AES-KW" }, { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
}
__name(unwrapKeyWithToken, "unwrapKeyWithToken");
var OAuthHelpersImpl = class {
  static {
    __name(this, "OAuthHelpersImpl");
  }
  /**
  * Creates a new OAuthHelpers instance
  * @param env - Cloudflare Worker environment variables
  * @param provider - Reference to the parent provider instance
  */
  constructor(env, provider2) {
    this.env = env;
    this.provider = provider2;
  }
  /**
  * Parses an OAuth authorization request from the HTTP request
  * @param request - The HTTP request containing OAuth parameters
  * @returns The parsed authorization request parameters
  * @throws AuthorizationError for expected authorization-request validation failures
  * @throws CimdFetchError when the client ID is a CIMD URL whose document cannot be resolved
  */
  async parseAuthRequest(request) {
    const url = new URL(request.url);
    if (this.provider.hasExplicitIssuer && !this.provider.isAuthorizationEndpointRequest(url)) throw new AuthorizationError("invalid_request", { description: "Authorization request was sent to an unconfigured endpoint" });
    const responseType = url.searchParams.get("response_type") || "";
    const clientId = url.searchParams.get("client_id") || "";
    const redirectUri = url.searchParams.get("redirect_uri") || "";
    const scope = (url.searchParams.get("scope") || "").split(" ").filter(Boolean);
    const state = url.searchParams.get("state") || "";
    const codeChallenge = url.searchParams.get("code_challenge") || void 0;
    const codeChallengeMethod = url.searchParams.get("code_challenge_method") || void 0;
    const issuer = this.provider.getAuthorizationServerIssuer(url);
    const resourceParams = url.searchParams.getAll("resource");
    const resourceParam = resourceParams.length > 0 ? resourceParams.length === 1 ? resourceParams[0] : resourceParams : void 0;
    if (!clientId) throw new AuthorizationError("invalid_request", { description: "client_id is required" });
    const clientInfo = await this.lookupClient(clientId);
    if (!clientInfo) throw new AuthorizationError("invalid_request", { description: "Invalid client_id" });
    try {
      validateRedirectUri(redirectUri, this.provider.serverCapabilities);
    } catch {
      throw new AuthorizationError("invalid_request", { description: "Invalid redirect URI" });
    }
    if (!redirectUri || !isValidRedirectUri(redirectUri, clientInfo.redirectUris)) throw new AuthorizationError("invalid_request", { description: "Invalid redirect URI" });
    const withRedirect = /* @__PURE__ */ __name((error) => {
      throw withAuthorizationRedirect(error, redirectUri, state || void 0, issuer);
    }, "withRedirect");
    let resource;
    try {
      resource = this.provider.resolveAuthorizationRequestResource(resourceParam);
    } catch (error) {
      if (error instanceof AuthorizationError) withRedirect(error);
      throw error;
    }
    try {
      validateAuthorizationResponseType(this.provider.serverCapabilities, responseType, clientInfo.responseTypes);
      validateAuthorizationPkce(this.provider.serverCapabilities, {
        responseType,
        codeChallenge,
        codeChallengeMethod
      }, clientInfo);
    } catch (error) {
      if (error instanceof AuthorizationError) withRedirect(error);
      throw error;
    }
    return {
      responseType,
      clientId,
      redirectUri,
      scope,
      state,
      codeChallenge,
      codeChallengeMethod,
      resource,
      issuer
    };
  }
  /**
  * Looks up a client by its client ID
  * @param clientId - The client ID to look up
  * @returns A Promise resolving to the client info, or null if the client does not
  * exist. Null means definitive absence; failures to determine the answer throw
  * instead (KV errors propagate, and a CIMD metadata fetch failure throws
  * `CimdFetchError`), so an upstream outage cannot masquerade as an unregistered
  * client.
  * @throws CimdFetchError when the client ID is a CIMD URL and fetching or
  * validating the metadata document fails.
  */
  async lookupClient(clientId) {
    const client = await this.provider.getClient(this.env, clientId);
    return client ? toPublicClientInfo(client) : null;
  }
  /**
  * Completes an authorization request by creating a grant and an authorization code.
  * @param options - Options specifying the grant details
  * @returns A Promise resolving to an object containing the redirect URL
  * @throws Error when the request's response type is not permitted
  * @throws CimdFetchError when the client ID is a CIMD URL whose document cannot be resolved
  */
  async completeAuthorization(options) {
    const { clientId, redirectUri } = options.request;
    if (!clientId || !redirectUri) throw new Error("Client ID and Redirect URI are required in the authorization request.");
    if (typeof options.userId !== "string" || options.userId.length === 0 || options.userId.includes(":")) throw new TypeError('userId must be a non-empty string without ":"');
    const clientInfo = await this.lookupClient(clientId);
    if (!clientInfo || !isValidRedirectUri(redirectUri, clientInfo.redirectUris)) throw new Error("Invalid redirect URI. The redirect URI provided does not match any registered URI for this client.");
    try {
      validateRedirectUri(redirectUri, this.provider.serverCapabilities);
    } catch {
      throw new AuthorizationError("invalid_request", { description: "Invalid redirect URI" });
    }
    validateAuthorizationResponseType(this.provider.serverCapabilities, options.request.responseType, clientInfo.responseTypes);
    const effectiveResource = this.provider.resolveAuthorizationRequestResource(options.request.resource);
    validateAuthorizationPkce(this.provider.serverCapabilities, options.request, clientInfo);
    let grantsToRevoke = [];
    const isCimdClient = !!this.provider.options.clientIdMetadataDocumentEnabled && isClientIdMetadataDocumentUrl(clientId);
    if (options.revokeExistingGrants ?? !isCimdClient) {
      const readConcurrency = DEFAULT_REVOKE_EXISTING_GRANTS_BATCH_SIZE;
      grantsToRevoke = await this.findGrantIds(options.userId, (grant$1) => grant$1.clientId === clientId && this.provider.shouldReplaceGrantForResource(grant$1.resource, effectiveResource), readConcurrency);
    }
    const grantId = generateRandomString(16);
    const { encryptedData, key: encryptionKey } = await encryptProps(options.props);
    const now = Math.floor(Date.now() / 1e3);
    const authCodeSecret = generateRandomString(32);
    const authCode = `${options.userId}:${grantId}:${authCodeSecret}`;
    const authCodeId = await hashSecret(authCode);
    const authCodeWrappedKey = await wrapKeyWithToken(authCode, encryptionKey);
    const grant = {
      id: grantId,
      clientId: options.request.clientId,
      userId: options.userId,
      scope: options.scope,
      metadata: options.metadata,
      encryptedProps: encryptedData,
      createdAt: now,
      authCodeId,
      authCodeWrappedKey,
      codeChallenge: options.request.codeChallenge,
      codeChallengeMethod: options.request.codeChallengeMethod,
      resource: effectiveResource,
      redirectUri: options.request.redirectUri
    };
    const grantKey = `grant:${options.userId}:${grantId}`;
    await this.env.OAUTH_KV.put(grantKey, JSON.stringify(grant), grantPutOptions(grant, { expirationTtl: 600 }));
    const redirectUrl = new URL(options.request.redirectUri);
    redirectUrl.searchParams.set("code", authCode);
    if (options.request.state) redirectUrl.searchParams.set("state", options.request.state);
    if (options.request.issuer) redirectUrl.searchParams.set("iss", options.request.issuer);
    try {
      await Promise.allSettled(grantsToRevoke.map((oldGrantId) => this.revokeGrant(oldGrantId, options.userId)));
    } catch {
    }
    return { redirectTo: redirectUrl.toString() };
  }
  /**
  * IDs of the user's grants that satisfy `matches`, judged from KV key metadata
  * wherever a grant carries it. Only grants written without metadata, by a version
  * before 1.0 or because theirs would not fit, are read, `readConcurrency` at a time.
  *
  * This runs on the interactive authorization path, where the pre-metadata cost of one
  * `get()` per grant broke re-authorization for a user with more grants than a Worker
  * has subrequests. The cost is now one `list()` per thousand grants plus one `get()`
  * per legacy grant, and every refresh rewrites its grant with metadata, so the legacy
  * share shrinks on its own.
  */
  async findGrantIds(userId, matches, readConcurrency) {
    const grantIds = [];
    for await (const grants of this.findGrants(userId, matches, readConcurrency)) grantIds.push(...grants.map((grant) => grant.grantId));
    return grantIds;
  }
  /**
  * Finds grants matching `matches`, for one user or, with `userId` undefined, for every user.
  * Metadata-carrying keys are matched without a read; legacy grants are read,
  * `readConcurrency` at a time. Matches are yielded as they are found (each page's metadata
  * matches, then each batch of reads), so a caller can act on them before the scan goes on.
  */
  async *findGrants(userId, matches, readConcurrency) {
    const prefix = userId === void 0 ? "grant:" : `grant:${userId}:`;
    let cursor;
    do {
      const page = await this.env.OAUTH_KV.list({
        prefix,
        limit: MAX_KV_LIST_LIMIT,
        cursor
      });
      const toRead = [];
      const found = [];
      for (const key of page.keys) {
        const owner = parseGrantKey(key.name);
        if (!owner || userId !== void 0 && owner.userId !== userId) continue;
        if (isGrantKeyMetadata(key.metadata)) {
          if (matches(key.metadata)) found.push(owner);
        } else toRead.push({
          name: key.name,
          ...owner
        });
      }
      if (found.length > 0) yield found;
      for (let start = 0; start < toRead.length; start += readConcurrency) {
        const batch = toRead.slice(start, start + readConcurrency);
        const grants = await Promise.all(batch.map(({ name }) => this.env.OAUTH_KV.get(name, { type: "json" })));
        const read = batch.filter((_, index) => {
          const grant = grants[index];
          return grant !== null && matches(grant);
        });
        if (read.length > 0) yield read.map(({ userId: userId$1, grantId }) => ({
          userId: userId$1,
          grantId
        }));
      }
      cursor = page.list_complete ? void 0 : page.cursor;
    } while (cursor);
  }
  /**
  * Creates a new OAuth client
  * @param clientInfo - Partial client information to create the client with
  * @returns A Promise resolving to the created client info
  */
  async createClient(clientInfo) {
    const clientId = generateRandomString(16);
    const authMethodWasExplicit = clientInfo.tokenEndpointAuthMethod !== void 0;
    const tokenEndpointAuthMethod = clientInfo.tokenEndpointAuthMethod || "client_secret_basic";
    const isPublicClient = tokenEndpointAuthMethod === "none";
    const newClient = {
      clientId,
      redirectUris: clientInfo.redirectUris || [],
      clientName: clientInfo.clientName,
      logoUri: clientInfo.logoUri,
      clientUri: clientInfo.clientUri,
      policyUri: clientInfo.policyUri,
      tosUri: clientInfo.tosUri,
      jwksUri: clientInfo.jwksUri,
      i18n: clientInfo.i18n,
      contacts: clientInfo.contacts,
      grantTypes: clientInfo.grantTypes || [
        GrantType.AUTHORIZATION_CODE,
        GrantType.REFRESH_TOKEN,
        ...this.provider.options.allowTokenExchangeGrant ? [GrantType.TOKEN_EXCHANGE] : []
      ],
      responseTypes: clientInfo.responseTypes || ["code"],
      registrationDate: Math.floor(Date.now() / 1e3),
      tokenEndpointAuthMethod,
      ...authMethodWasExplicit ? { authMethodExplicit: true } : {}
    };
    validateRegisteredRedirectUris(newClient.redirectUris, this.provider.serverCapabilities);
    validateClientCapabilities(this.provider.serverCapabilities, {
      grantTypes: newClient.grantTypes,
      responseTypes: newClient.responseTypes,
      tokenEndpointAuthMethod
    });
    let clientSecret;
    if (!isPublicClient) {
      clientSecret = generateRandomString(32);
      newClient.clientSecret = await hashSecret(clientSecret);
    }
    await this.env.OAUTH_KV.put(`client:${clientId}`, JSON.stringify(newClient));
    const clientResponse = toPublicClientInfo(newClient);
    if (!isPublicClient && clientSecret) clientResponse.clientSecret = clientSecret;
    return clientResponse;
  }
  /**
  * Lists all registered OAuth clients with pagination support
  * @param options - Optional pagination parameters (limit and cursor)
  * @returns A Promise resolving to the list result with items and optional cursor
  */
  async listClients(options) {
    const listOptions = { prefix: "client:" };
    if (options?.limit !== void 0) listOptions.limit = options.limit;
    if (options?.cursor !== void 0) listOptions.cursor = options.cursor;
    const response = await this.env.OAUTH_KV.list(listOptions);
    const clients = [];
    const promises = response.keys.map(async (key) => {
      const clientId = key.name.substring(7);
      const client = await this.provider.getClient(this.env, clientId);
      if (client) clients.push(toPublicClientInfo(client));
    });
    await Promise.all(promises);
    return {
      items: clients,
      cursor: response.list_complete ? void 0 : response.cursor
    };
  }
  /**
  * Updates an existing OAuth client
  * @param clientId - The ID of the client to update
  * @param updates - Partial client information with fields to update
  * @returns A Promise resolving to the updated client info, or null if not found
  */
  async updateClient(clientId, updates) {
    if (this.provider.options.clientIdMetadataDocumentEnabled && isClientIdMetadataDocumentUrl(clientId)) throw new TypeError("Client ID Metadata Document clients are updated by changing their document");
    const client = await this.provider.getClient(this.env, clientId);
    if (!client) return null;
    if (updates.redirectUris !== void 0) {
      if (!Array.isArray(updates.redirectUris) || updates.redirectUris.length === 0) throw new Error("redirectUris must not be empty");
      validateRegisteredRedirectUris(updates.redirectUris, this.provider.serverCapabilities);
    }
    const authMethodWasExplicit = updates.tokenEndpointAuthMethod !== void 0;
    const authMethod = updates.tokenEndpointAuthMethod || client.tokenEndpointAuthMethod || "client_secret_basic";
    const isPublicClient = authMethod === "none";
    let secretToStore = client.clientSecret;
    let originalSecret = void 0;
    if (isPublicClient) secretToStore = void 0;
    else if (updates.clientSecret) {
      originalSecret = updates.clientSecret;
      secretToStore = await hashSecret(updates.clientSecret);
    }
    const updatedClient = {
      ...client,
      ...updates,
      clientId: client.clientId,
      tokenEndpointAuthMethod: authMethod,
      authMethodExplicit: authMethodWasExplicit ? true : client.authMethodExplicit
    };
    if (updates.grantTypes !== void 0 || updates.responseTypes !== void 0 || updates.tokenEndpointAuthMethod !== void 0) validateClientCapabilities(this.provider.serverCapabilities, {
      grantTypes: updatedClient.grantTypes ?? [GrantType.AUTHORIZATION_CODE, GrantType.REFRESH_TOKEN],
      responseTypes: updatedClient.responseTypes ?? ["code"],
      tokenEndpointAuthMethod: authMethod
    });
    if (!isPublicClient && secretToStore) updatedClient.clientSecret = secretToStore;
    else delete updatedClient.clientSecret;
    if (client.registrationExpiresAt === void 0) await this.env.OAUTH_KV.put(`client:${updatedClient.clientId}`, JSON.stringify(updatedClient));
    else await this.provider.putRegisteredClient(this.env, updatedClient, Math.floor(Date.now() / 1e3));
    const response = toPublicClientInfo(updatedClient);
    if (!isPublicClient && originalSecret) response.clientSecret = originalSecret;
    return response;
  }
  /**
  * Deletes an OAuth client and revokes all associated grants across all users.
  * @param clientId - The ID of the client to delete
  * @returns A Promise resolving when the deletion is confirmed.
  */
  async deleteClient(clientId) {
    await this.env.OAUTH_KV.delete(`client:${clientId}`);
    const grants = this.findGrants(void 0, (grant) => grant.clientId === clientId, DEFAULT_REVOKE_EXISTING_GRANTS_BATCH_SIZE);
    for await (const found of grants) for (const { userId, grantId } of found) await this.revokeGrant(grantId, userId);
  }
  /**
  * Lists all authorization grants for a specific user with pagination support
  * Returns a summary of each grant without sensitive information
  * @param userId - The ID of the user whose grants to list
  * @param options - Optional pagination parameters (limit and cursor)
  * @returns A Promise resolving to the list result with grant summaries and optional cursor
  */
  async listUserGrants(userId, options) {
    const listOptions = { prefix: `grant:${userId}:` };
    if (options?.limit !== void 0) listOptions.limit = options.limit;
    if (options?.cursor !== void 0) listOptions.cursor = options.cursor;
    const isOwn = /* @__PURE__ */ __name((key) => !key.name.slice(listOptions.prefix.length).includes(":"), "isOwn");
    let response = await this.env.OAUTH_KV.list(listOptions);
    let ownKeys = response.keys.filter(isOwn);
    while (ownKeys.length === 0 && !response.list_complete) {
      response = await this.env.OAUTH_KV.list({
        ...listOptions,
        cursor: response.cursor
      });
      ownKeys = response.keys.filter(isOwn);
    }
    const grantSummaries = [];
    const promises = ownKeys.map(async (key) => {
      const grantData = await this.env.OAUTH_KV.get(key.name, { type: "json" });
      if (grantData) {
        const summary = {
          id: grantData.id,
          clientId: grantData.clientId,
          userId: grantData.userId,
          scope: grantData.scope,
          metadata: grantData.metadata,
          createdAt: grantData.createdAt,
          expiresAt: grantData.expiresAt,
          redirectUri: grantData.redirectUri,
          resource: grantData.resource
        };
        grantSummaries.push(summary);
      }
    });
    await Promise.all(promises);
    return {
      items: grantSummaries,
      cursor: response.list_complete ? void 0 : response.cursor
    };
  }
  /**
  * Revokes an authorization grant and all its associated access tokens
  * @param grantId - The ID of the grant to revoke
  * @param userId - The ID of the user who owns the grant
  * @returns A Promise resolving when the revocation is confirmed.
  */
  /** {@inheritDoc OAuthHelpers.describeConsent} */
  async describeConsent(authRequest) {
    const client = await this.lookupClient(authRequest.clientId);
    const isCimd = !!this.provider.options.clientIdMetadataDocumentEnabled && isClientIdMetadataDocumentUrl(authRequest.clientId);
    return describeConsent(client, authRequest, isCimd);
  }
  /** {@inheritDoc OAuthHelpers.isConsentRemembered} */
  isConsentRemembered(request, authRequest, remember) {
    return isConsentRemembered(this.provider.consentCookies, request, authRequest, remember);
  }
  /** {@inheritDoc OAuthHelpers.beginConsent} */
  beginConsent(authRequest) {
    return beginConsent(this.env.OAUTH_KV, this.provider.consentCookies, authRequest);
  }
  /** {@inheritDoc OAuthHelpers.approveConsent} */
  approveConsent(request, handle2, options) {
    return approveConsent(this.env.OAUTH_KV, this.provider.consentCookies, this.provider.options.scopesSupported, request, handle2, options);
  }
  /** {@inheritDoc OAuthHelpers.denyConsent} */
  denyConsent(request, handle2, options) {
    return denyConsent(this.env.OAUTH_KV, this.provider.consentCookies, request, handle2, options);
  }
  /** {@inheritDoc OAuthHelpers.beginUpstream} */
  beginUpstream(authRequest, options) {
    return beginUpstream(this.env.OAUTH_KV, this.provider.consentCookies, authRequest, options);
  }
  /** {@inheritDoc OAuthHelpers.finishUpstream} */
  finishUpstream(request) {
    return finishUpstream(this.env.OAUTH_KV, this.provider.consentCookies, request);
  }
  async revokeGrant(grantId, userId) {
    const grantKey = `grant:${userId}:${grantId}`;
    const tokenPrefix = `token:${userId}:${grantId}:`;
    let cursor;
    let allTokensDeleted = false;
    while (!allTokensDeleted) {
      const listOptions = { prefix: tokenPrefix };
      if (cursor) listOptions.cursor = cursor;
      const result = await this.env.OAUTH_KV.list(listOptions);
      if (result.keys.length > 0) await Promise.all(result.keys.map((key) => {
        return this.env.OAUTH_KV.delete(key.name);
      }));
      if (result.list_complete) allTokensDeleted = true;
      else cursor = result.cursor;
    }
    await this.env.OAUTH_KV.delete(grantKey);
  }
  /**
  * Decodes a token and returns token data with decrypted props
  * @param token - The token
  * @returns Promise resolving to token data with decrypted props, or null if token is invalid
  */
  async unwrapToken(token) {
    return await this.provider.unwrapToken(token, this.env);
  }
  /**
  * Exchanges an existing access token for a new one with modified characteristics
  * Implements OAuth 2.0 Token Exchange (RFC 8693)
  * @param options - Options for token exchange including subject token and optional modifications
  * @returns Promise resolving to token response with new access token
  * @throws CimdFetchError when the grant's client ID is a CIMD URL whose document cannot be resolved
  */
  async exchangeToken(options) {
    const tokenSummary = await this.unwrapToken(options.subjectToken);
    if (!tokenSummary) throw new Error("Invalid or expired subject token");
    const clientInfo = await this.lookupClient(tokenSummary.grant.clientId);
    if (!clientInfo) throw new Error("Client not found");
    return await this.provider.exchangeToken(options.subjectToken, options.scope, options.aud, options.expiresIn, clientInfo, this.env);
  }
  async purgeExpiredData(options) {
    const batchSize = options?.batchSize ?? DEFAULT_PURGE_BATCH_SIZE;
    const purgeOrphanedGrants = options?.purgeOrphanedGrants !== false;
    const purgeExpiredGrants = options?.purgeExpiredGrants !== false;
    const purgeOrphanedTokens = options?.purgeOrphanedTokens !== false;
    const start = parsePurgeCursor(options?.cursor);
    const now = Math.floor(Date.now() / 1e3);
    const result = {
      grantsChecked: 0,
      grantsPurged: 0,
      tokensChecked: 0,
      tokensPurged: 0,
      done: false
    };
    if (start.phase === "grants" && (purgeOrphanedGrants || purgeExpiredGrants)) {
      const knownGoodClients = /* @__PURE__ */ new Set();
      const knownMissingClients = /* @__PURE__ */ new Set();
      let grantCursor = start.kvCursor;
      let grantsDone = false;
      while (!grantsDone && result.grantsChecked < batchSize) {
        const listOptions = {
          prefix: "grant:",
          limit: Math.min(1e3, batchSize - result.grantsChecked)
        };
        if (grantCursor) listOptions.cursor = grantCursor;
        const page = await this.env.OAUTH_KV.list(listOptions);
        for (const key of page.keys) {
          if (result.grantsChecked >= batchSize) break;
          result.grantsChecked++;
          const grantData = await this.env.OAUTH_KV.get(key.name, { type: "json" });
          if (!grantData) continue;
          let shouldPurge = false;
          if (purgeExpiredGrants && grantData.expiresAt !== void 0 && now >= grantData.expiresAt) shouldPurge = true;
          if (!shouldPurge && purgeOrphanedGrants && !isClientIdMetadataDocumentUrl(grantData.clientId)) {
            if (knownMissingClients.has(grantData.clientId)) shouldPurge = true;
            else if (!knownGoodClients.has(grantData.clientId)) if (await this.env.OAUTH_KV.get(`client:${grantData.clientId}`, { type: "json" })) knownGoodClients.add(grantData.clientId);
            else {
              knownMissingClients.add(grantData.clientId);
              shouldPurge = true;
            }
          }
          if (shouldPurge) {
            await this.revokeGrant(grantData.id, grantData.userId);
            result.grantsPurged++;
          }
        }
        if (page.list_complete) grantsDone = true;
        else grantCursor = page.cursor;
      }
      if (!grantsDone) return {
        ...result,
        cursor: `grants:${grantCursor ?? ""}`
      };
    }
    if (purgeOrphanedTokens) {
      const knownGoodGrants = /* @__PURE__ */ new Set();
      const knownMissingGrants = /* @__PURE__ */ new Set();
      let tokenCursor = start.phase === "tokens" ? start.kvCursor : void 0;
      let tokensDone = false;
      while (!tokensDone && result.tokensChecked < batchSize) {
        const listOptions = {
          prefix: "token:",
          limit: Math.min(1e3, batchSize - result.tokensChecked)
        };
        if (tokenCursor) listOptions.cursor = tokenCursor;
        const page = await this.env.OAUTH_KV.list(listOptions);
        for (const key of page.keys) {
          if (result.tokensChecked >= batchSize) break;
          result.tokensChecked++;
          const tokenData = await this.env.OAUTH_KV.get(key.name, { type: "json" });
          if (!tokenData) continue;
          const grantKey = `grant:${tokenData.userId}:${tokenData.grantId}`;
          if (knownMissingGrants.has(grantKey)) {
            await this.env.OAUTH_KV.delete(key.name);
            result.tokensPurged++;
          } else if (!knownGoodGrants.has(grantKey)) if (await this.env.OAUTH_KV.get(grantKey)) knownGoodGrants.add(grantKey);
          else {
            knownMissingGrants.add(grantKey);
            await this.env.OAUTH_KV.delete(key.name);
            result.tokensPurged++;
          }
        }
        if (page.list_complete) tokensDone = true;
        else tokenCursor = page.cursor;
      }
      if (!tokensDone) return {
        ...result,
        cursor: `tokens:${tokenCursor ?? ""}`
      };
    }
    result.done = true;
    return result;
  }
};
var oauth_provider_default = OAuthProvider;

// src/firestore.ts
function saCreds(env) {
  const raw = (env.FIREBASE_SA_KEY || "").trim();
  if (raw.startsWith("{")) {
    const j = JSON.parse(raw);
    return { email: env.FIREBASE_SA_EMAIL || j.client_email, key: j.private_key };
  }
  return { email: env.FIREBASE_SA_EMAIL || "", key: raw.replace(/^"|"$/g, "") };
}
__name(saCreds, "saCreds");
var cached = null;
var b64url = /* @__PURE__ */ __name((buf) => {
  const bytes = typeof buf === "string" ? new TextEncoder().encode(buf) : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}, "b64url");
async function importKey(pem) {
  const body = pem.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}
__name(importKey, "importKey");
async function accessToken(env) {
  const now = Math.floor(Date.now() / 1e3);
  if (cached && cached.exp - 120 > now) return cached.token;
  const sa = saCreds(env);
  if (!sa.email || !sa.key) throw new Error("\u041D\u0435\u043C\u0430\u0454 \u043A\u043B\u044E\u0447\u0430 \u0434\u043E \u0431\u0430\u0437\u0438: \u0434\u043E\u0434\u0430\u0439 \u0441\u0435\u043A\u0440\u0435\u0442 FIREBASE_SA_KEY \u0443 Cloudflare");
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: sa.email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));
  const key = await importKey(sa.key);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` })
  });
  if (!r.ok) throw new Error("Google token " + r.status + ": " + (await r.text()).slice(0, 200));
  const j = await r.json();
  cached = { token: j.access_token, exp: now + (j.expires_in || 3600) };
  return cached.token;
}
__name(accessToken, "accessToken");
function fromValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("referenceValue" in v) return v.referenceValue;
  if ("geoPointValue" in v) return v.geoPointValue;
  if ("bytesValue" in v) return "[bytes]";
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields || {});
  return null;
}
__name(fromValue, "fromValue");
var fromFields = /* @__PURE__ */ __name((f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)])), "fromFields");
function toValue(x) {
  if (x === null || x === void 0) return { nullValue: null };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === "string") return { stringValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  if (typeof x === "object") return { mapValue: { fields: toFields(x) } };
  return { stringValue: String(x) };
}
__name(toValue, "toValue");
var toFields = /* @__PURE__ */ __name((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== void 0).map(([k, v]) => [k, toValue(v)])), "toFields");
var docId = /* @__PURE__ */ __name((name) => name.split("/").pop(), "docId");
var DICT = /* @__PURE__ */ new Set(["people", "sites", "duo_sites", "partners", "tools"]);
var DICT_TTL = 6e4;
var shared = /* @__PURE__ */ new Map();
var DELTA = /* @__PURE__ */ new Set(["tools", "people", "partners", "sites", "fin", "fops", "clients", "docs", "contracts", "tasks", "inbox", "moves", "duo_sites", "duo_fin", "duo_docs", "duo_contracts", "duo_tasks"]);
var stamp = /* @__PURE__ */ __name((col2, d) => DELTA.has(col2) ? { ...d, _u: Date.now() } : d, "stamp");
var unstamp = /* @__PURE__ */ __name((x) => {
  if (x && "_u" in x) delete x._u;
  return x;
}, "unstamp");
var Fs = class {
  constructor(env) {
    this.env = env;
  }
  env;
  static {
    __name(this, "Fs");
  }
  reads = 0;
  memo = /* @__PURE__ */ new Map();
  get base() {
    return `https://firestore.googleapis.com/v1/projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  }
  async call(url, init = {}) {
    const tok = await accessToken(this.env);
    const r = await fetch(url, { ...init, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", ...init.headers || {} } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("Firestore " + r.status + ": " + (await r.text()).slice(0, 300));
    return r.json();
  }
  async get(col2, id) {
    const d = await this.call(`${this.base}/${col2}/${encodeURIComponent(id)}`);
    this.reads++;
    return d ? unstamp({ id: docId(d.name), ...fromFields(d.fields) }) : null;
  }
  // запит з фільтрами (поле, оператор, значення): оператори EQUAL, NOT_EQUAL, GREATER_THAN_OR_EQUAL, LESS_THAN_OR_EQUAL, ...
  // orderBy — [поле, "DESCENDING" | "ASCENDING"]. Firestore рахує читання за кожен повернутий документ, тож фільтруємо на сервері.
  async query(col2, where = [], limit = 500, orderBy) {
    const filters = where.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op, value: toValue(value) } }));
    const structuredQuery = { from: [{ collectionId: col2 }], limit };
    if (filters.length === 1) structuredQuery.where = filters[0];
    else if (filters.length > 1) structuredQuery.where = { compositeFilter: { op: "AND", filters } };
    if (orderBy) structuredQuery.orderBy = [{ field: { fieldPath: orderBy[0] }, direction: orderBy[1] }];
    const res = await this.call(`${this.base}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery }) });
    const rows = (res || []).filter((x) => x.document).map((x) => unstamp({ id: docId(x.document.name), ...fromFields(x.document.fields) }));
    this.reads += Math.max(1, rows.length);
    return rows;
  }
  // уся невелика колекція-довідник (люди, об'єкти, партнери): одне читання на виклик дії і коротка пам'ять між викликами
  async all(col2) {
    const hit = this.memo.get(col2);
    if (hit) return hit;
    const g = DICT.has(col2) ? shared.get(col2) : void 0;
    if (g && g.exp > Date.now()) {
      this.memo.set(col2, g.rows);
      return g.rows;
    }
    const rows = await this.query(col2, [], 5e3);
    this.memo.set(col2, rows);
    if (DICT.has(col2)) shared.set(col2, { rows, exp: Date.now() + DICT_TTL });
    return rows;
  }
  touched(col2) {
    this.memo.delete(col2);
    shared.delete(col2);
  }
  async add(col2, data) {
    this.touched(col2);
    data = stamp(col2, data);
    const d = await this.call(`${this.base}/${col2}`, { method: "POST", body: JSON.stringify({ fields: toFields(data) }) });
    return docId(d.name);
  }
  // оновлює лише вказані поля; документ має існувати
  async update(col2, id, data) {
    this.touched(col2);
    data = stamp(col2, data);
    const mask = Object.keys(data).map((k) => "updateMask.fieldPaths=" + encodeURIComponent("`" + k.replace(/`/g, "") + "`")).join("&");
    const d = await this.call(`${this.base}/${col2}/${encodeURIComponent(id)}?${mask}&currentDocument.exists=true`, { method: "PATCH", body: JSON.stringify({ fields: toFields(data) }) });
    if (!d) throw new Error("\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E: " + col2 + "/" + id);
    return true;
  }
  // створює або повністю перезаписує документ із заданим id
  async set(col2, id, data) {
    this.touched(col2);
    data = stamp(col2, data);
    await this.call(`${this.base}/${col2}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ fields: toFields(data) }) });
    return true;
  }
  async delete(col2, id) {
    this.touched(col2);
    if (DELTA.has(col2)) {
      const tomb = col2.startsWith("duo_") ? "duo_tomb" : "tomb";
      const name = /* @__PURE__ */ __name((c, i) => `${this.base.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, "")}/${c}/${i}`, "name");
      await this.call(`${this.base}:commit`, { method: "POST", body: JSON.stringify({ writes: [
        { delete: name(col2, id) },
        { update: { name: name(tomb, col2 + "__" + id), fields: toFields({ col: col2, id, _u: Date.now() }) } }
      ] }) });
      return true;
    }
    await this.call(`${this.base}/${col2}/${encodeURIComponent(id)}`, { method: "DELETE" });
    return true;
  }
};

// src/ownerbot.ts
var list = /* @__PURE__ */ __name((s) => String(s || "").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean), "list");
var fold = /* @__PURE__ */ __name((s) => String(s || "").toLowerCase().replace(/ё/g, "\u0435").replace(/[’'`ʼ]/g, "").replace(/[іїы]/g, "\u0438").replace(/[єэ]/g, "\u0435").replace(/ґ/g, "\u0433").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim(), "fold");
var wm = /* @__PURE__ */ __name((q, w) => q.length >= 3 && w.length >= 3 && (q.length < 4 || w.length < 4 ? w.startsWith(q) || q.startsWith(w) : q.slice(0, 4) === w.slice(0, 4)), "wm");
var score = /* @__PURE__ */ __name((tokens2, name) => {
  const ws = fold(name).split(" ");
  return tokens2.filter((t) => ws.some((w) => wm(t, w))).length;
}, "score");
var money = /* @__PURE__ */ __name((n) => {
  const r = Math.round((+n || 0) * 100) / 100;
  const [i, d] = Math.abs(r).toFixed(2).split(".");
  return (r < 0 ? "\u2212" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (d !== "00" ? "," + d : "") + " \u0433\u0440\u043D";
}, "money");
var OWNER_HELP = `\u042F \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0430\u044E \u043E\u0434\u0440\u0430\u0437\u0443 \u043D\u0430 \u0442\u0430\u043A\u0456 \u043F\u0438\u0442\u0430\u043D\u043D\u044F:
\u2022 \u043C\u0456\u0439 \u0434\u0435\u043D\u044C \u2014 \u0441\u043F\u0440\u0430\u0432\u0438 \u043D\u0430 \u0441\u044C\u043E\u0433\u043E\u0434\u043D\u0456 \u0439 \u043F\u0440\u043E\u0441\u0442\u0440\u043E\u0447\u0435\u043D\u0456
\u2022 \u0437\u0430\u0432\u0442\u0440\u0430 \u2014 \u0441\u043F\u0440\u0430\u0432\u0438 \u043D\u0430 \u0437\u0430\u0432\u0442\u0440\u0430
\u2022 \u0431\u043E\u0440\u0433\u0438 \u2014 \u043A\u043E\u043C\u0443 \u043C\u0438 \u0432\u0438\u043D\u043D\u0456
\u2022 \u0431\u043E\u0440\u0433 \u0416\u0435\u043D\u044F \u2014 \u0440\u043E\u0437\u0440\u0430\u0445\u0443\u043D\u043E\u043A \u0437 \u043B\u044E\u0434\u0438\u043D\u043E\u044E (\u043C\u043E\u0436\u043D\u0430 \u0437 \u043E\u0431'\u0454\u043A\u0442\u043E\u043C: \u0431\u043E\u0440\u0433 \u0416\u0435\u043D\u044F \u041C\u0435\u0434\u0438\u043E\u043D)
\u2022 \u0434\u0435 \u0431\u043E\u043B\u0433\u0430\u0440\u043A\u0430 \u2014 \u0443 \u043A\u043E\u0433\u043E \u0456\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442
\u2022 \u043E\u0431'\u0454\u043A\u0442 \u041F\u043E\u0441\u0430\u0434 \u2014 \u043A\u0430\u0440\u0442\u043A\u0430 \u043E\u0431'\u0454\u043A\u0442\u0430
\u2022 \u0446\u0456\u043D\u0438 \u041F\u043E\u0441\u0430\u0434 \u2014 \u043F\u043E\u0433\u043E\u0434\u0436\u0435\u043D\u0456 \u0446\u0456\u043D\u0438 \u043F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443
\u2022 \u0434\u043E\u0433\u043E\u0432\u0456\u0440 \u041F\u043E\u0441\u0430\u0434 \u2014 \u0434\u043E\u0433\u043E\u0432\u0456\u0440 \u043F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443
\u2022 \u0441\u0442\u0432\u043E\u0440\u0438 \u0437\u0430\u0434\u0430\u0447\u0443 \u2026 \u2014 \u043D\u043E\u0432\u0430 \u0441\u043F\u0440\u0430\u0432\u0430 \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB, \u043D\u0430\u043F\u0440.: \xAB\u0441\u0442\u0432\u043E\u0440\u0438 \u0437\u0430\u0434\u0430\u0447\u0443 \u0416\u0435\u043D\u0456 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438 \u043A\u043B\u0435\u0439 \u043D\u0430 \u041C\u0435\u0434\u0438\u043E\u043D \u0437\u0430\u0432\u0442\u0440\u0430 \u043E 9\xBB
\u2022 \u043D\u0430\u0433\u0430\u0434\u0430\u0439 \u2026 \u2014 \u0441\u043F\u0440\u0430\u0432\u0430 \u0442\u043E\u0431\u0456, \u043D\u0430\u043F\u0440.: \xAB\u043D\u0430\u0433\u0430\u0434\u0430\u0439 \u0443 \u043F'\u044F\u0442\u043D\u0438\u0446\u044E \u043F\u043E\u0434\u0437\u0432\u043E\u043D\u0438\u0442\u0438 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0443\xBB
\u2022 \u0441\u043A\u0430\u0441\u0443\u0439 \u0437\u0430\u0434\u0430\u0447\u0443 \u2014 \u043F\u0440\u0438\u0431\u0440\u0430\u0442\u0438 \u0449\u043E\u0439\u043D\u043E \u0441\u0442\u0432\u043E\u0440\u0435\u043D\u0443
\u2022 \u{1F4CD} \u043D\u0430\u0434\u0456\u0448\u043B\u0438 \u043C\u0456\u0441\u0446\u0435 (\u0441\u043A\u0440\u0456\u043F\u043A\u0430 \u2192 \u0413\u0435\u043E\u043F\u043E\u0437\u0438\u0446\u0456\u044F) \u2014 \u0441\u043A\u0430\u0436\u0443, \u0449\u043E \u0432\u0456\u0434\u043A\u0440\u0438\u0442\u043E \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456, \u0434\u0435 \u0442\u0438; \xAB\u0422\u0440\u0430\u043D\u0441\u043B\u044E\u0432\u0430\u0442\u0438 \u0433\u0435\u043E\u043F\u043E\u0437\u0438\u0446\u0456\u044E\xBB \u2014 \u0441\u0430\u043C \u043D\u0430\u043F\u0438\u0448\u0443, \u0449\u043E\u0439\u043D\u043E \u043F\u0440\u0438\u0457\u0434\u0435\u0448
\u0423\u0441\u0435 \u0456\u043D\u0448\u0435 \u044F \u0437\u0430\u043F\u0438\u0441\u0443\u044E, \u0456 Claude \u0440\u043E\u0437\u0431\u0435\u0440\u0435 \u0439 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0441\u0442\u044C.`;
var run = /* @__PURE__ */ __name((name, a, c) => {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(name);
  return t.run(a, c);
}, "run");
async function findSite(c, q) {
  const toks = fold(q).split(" ").filter(Boolean);
  let all = await run("oblik_find_sites", { active_only: false }, c);
  all = all.filter((s) => !s.test).map((s) => ({ ...s, sc: score(toks, s.name + " " + (s.customer || "")) })).filter((s) => s.sc > 0);
  if (!all.length) return {};
  const best = Math.max(...all.map((s) => s.sc));
  let top = all.filter((s) => s.sc === best);
  if (top.length > 1) {
    const act = top.filter((s) => s.active);
    if (act.length) top = act;
  }
  if (top.length > 1) {
    const exact = top.filter((s) => fold(s.name) === fold(q));
    if (exact.length === 1) top = exact;
  }
  return top.length === 1 ? { one: top[0] } : { many: top.slice(0, 8) };
}
__name(findSite, "findSite");
var pickList = /* @__PURE__ */ __name((what, xs) => `\u0417\u043D\u0430\u0439\u0448\u043E\u0432 \u043A\u0456\u043B\u044C\u043A\u0430 ${what}, \u0443\u0442\u043E\u0447\u043D\u0438 \u043D\u0430\u0437\u0432\u0443:
` + xs.map((x) => "\u2022 " + x.name).join("\n"), "pickList");
async function day(c, me2, tomorrow) {
  const td = todayKyiv(tomorrow ? 1 : 0);
  const d = await run("oblik_my_day", { date: td }, c);
  const rows = d.tasks.filter((t) => !t.done);
  const line = /* @__PURE__ */ __name((t) => `\u2022 ${t.date < td ? "\u23F0 " + t.date.slice(8, 10) + "." + t.date.slice(5, 7) + " " : ""}${t.time ? t.time + " " : ""}${t.title}${t.site ? " \u2014 " + t.site : ""}${t.who ? " (" + t.who + ")" : ""}`, "line");
  const mine = rows.filter((t) => t.who === me2), other = rows.filter((t) => t.who !== me2);
  const sort = /* @__PURE__ */ __name((a) => a.sort((x, y) => (x.date || "").localeCompare(y.date || "") || (x.time || "").localeCompare(y.time || "")), "sort");
  let out = `${tomorrow ? "\u0417\u0430\u0432\u0442\u0440\u0430" : "\u0421\u044C\u043E\u0433\u043E\u0434\u043D\u0456"}, ${td.slice(8, 10)}.${td.slice(5, 7)}:`;
  if (!rows.length) out += "\n\u041D\u0435\u0432\u0438\u043A\u043E\u043D\u0430\u043D\u0438\u0445 \u0441\u043F\u0440\u0430\u0432 \u043D\u0435\u043C\u0430\u0454.";
  if (mine.length) out += "\n\u0422\u0432\u043E\u0457:\n" + sort(mine).slice(0, 15).map(line).join("\n");
  if (other.length) out += "\n\u0406\u043D\u0448\u0456:\n" + sort(other).slice(0, 15).map(line).join("\n") + (other.length > 15 ? `
\u2026\u0456 \u0449\u0435 ${other.length - 15}` : "");
  if (!tomorrow && d.deliver?.length) out += "\n\u0422\u0440\u0435\u0431\u0430 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438: " + d.deliver.slice(0, 6).map((x) => `${x.site} (${x.items.length})`).join(", ");
  return out;
}
__name(day, "day");
async function debts(c) {
  const rows = (await run("oblik_worker_balance", {}, c)).filter((x) => x.debt > 0.5);
  if (!rows.length) return "\u0411\u043E\u0440\u0433\u0456\u0432 \u043F\u0435\u0440\u0435\u0434 \u043B\u044E\u0434\u044C\u043C\u0438 \u043D\u0435\u043C\u0430\u0454.";
  const sum = rows.reduce((s, x) => s + x.debt, 0);
  return "\u041C\u0438 \u0432\u0438\u043D\u043D\u0456:\n" + rows.slice(0, 25).map((x) => `\u2022 ${x.name} \u2014 ${money(x.debt)}`).join("\n") + `
\u0420\u0430\u0437\u043E\u043C: ${money(sum)}`;
}
__name(debts, "debts");
async function debt(c, q) {
  const toks = fold(q).split(" ").filter(Boolean);
  const people = (await c.fs.all("people")).filter((p2) => p2.role !== "owner" && !p2.test).map((p2) => ({ ...p2, sc: score(toks, p2.name) })).filter((p2) => p2.sc > 0);
  if (!people.length) return `\u041D\u0435 \u0437\u043D\u0430\u0439\u0448\u043E\u0432 \u043B\u044E\u0434\u0438\u043D\u0443 \xAB${q}\xBB. \u041D\u0430\u043F\u0438\u0448\u0438 \u0456\u043C'\u044F, \u044F\u043A \u0443 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB.`;
  const best = Math.max(...people.map((p2) => p2.sc));
  const top = people.filter((p2) => p2.sc === best);
  if (top.length > 1) return pickList("\u043B\u044E\u0434\u0435\u0439", top);
  const p = top[0];
  const nameWords = fold(p.name).split(" ");
  const rest = toks.filter((t) => !nameWords.some((w) => wm(t, w)));
  const b = await run("oblik_worker_balance", { worker_id: p.id, last: 200 }, c);
  let out = `${p.name}: \u043D\u0430\u0440\u0430\u0445\u043E\u0432\u0430\u043D\u043E ${money(b.accrued)}, \u0432\u0438\u043F\u043B\u0430\u0447\u0435\u043D\u043E ${money(b.paid)}. ` + (b.debt > 0.5 ? `\u041C\u0438 \u0432\u0438\u043D\u043D\u0456 ${money(b.debt)}.` : b.debt < -0.5 ? `\u041C\u0430\u0454 \u0430\u0432\u0430\u043D\u0441 ${money(-b.debt)}.` : "\u0411\u043E\u0440\u0433\u0443 \u043D\u0435\u043C\u0430\u0454.");
  if (rest.length) {
    const s = await findSite(c, rest.join(" "));
    if (s.many) return out + "\n" + pickList("\u043E\u0431'\u0454\u043A\u0442\u0456\u0432", s.many);
    if (s.one) {
      let acc = 0, paid = 0;
      for (const f of b.records) if (f.site === s.one.name) {
        const v = +f.amount || 0;
        if (f.type === "accrual") {
          if (v < 0) paid -= v;
          else acc += v;
        } else if (f.type === "out") paid += v;
      }
      out += `
\u041F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443 ${s.one.name}: \u043D\u0430\u0440\u0430\u0445\u043E\u0432\u0430\u043D\u043E ${money(acc)}, \u0432\u0438\u043F\u043B\u0430\u0447\u0435\u043D\u043E ${money(paid)}, \u0440\u0456\u0437\u043D\u0438\u0446\u044F ${money(acc - paid)}.`;
    }
  }
  return out;
}
__name(debt, "debt");
async function tools(c, q) {
  const all = await run("oblik_find_tools", { limit: 300 }, c);
  const toks = fold(q).split(" ").filter(Boolean);
  const hit = all.map((t) => ({ ...t, sc: score(toks, `${t.name} ${t.brand} ${t.inv}`) })).filter((t) => t.sc === toks.length || toks.length > 2 && t.sc >= toks.length - 1);
  if (!hit.length) return `\u0406\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442 \xAB${q}\xBB \u043D\u0435 \u0437\u043D\u0430\u0439\u0448\u043E\u0432.`;
  return hit.slice(0, 12).map((t) => `\u2022 ${t.name}${t.brand ? " " + t.brand : ""}${t.qty > 1 ? " (" + t.qty + " \u0448\u0442)" : ""} \u2014 ${t.holder || "\u0431\u0435\u0437 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0430\u043B\u044C\u043D\u043E\u0433\u043E"}${t.site ? ", " + (t.site === "\u{1F91D}" ? "\u043E\u0431'\u0454\u043A\u0442 \u0456\u043D\u0448\u043E\u0457 \u0431\u0430\u0437\u0438" : t.site) : ""}${t.status && t.status !== "ok" ? " [" + t.status + "]" : ""}`).join("\n") + (hit.length > 12 ? `
\u2026\u0456 \u0449\u0435 ${hit.length - 12}` : "");
}
__name(tools, "tools");
async function site(c, q, what) {
  const f = await findSite(c, q);
  if (f.many) return pickList("\u043E\u0431'\u0454\u043A\u0442\u0456\u0432", f.many);
  if (!f.one) return `\u041E\u0431'\u0454\u043A\u0442 \xAB${q}\xBB \u043D\u0435 \u0437\u043D\u0430\u0439\u0448\u043E\u0432.`;
  const s = await run("oblik_get_site", { site_id: f.one.id, base: f.one.base }, c);
  if (what === "card") {
    const lines = [`\u{1F3D7} ${s.name}${s.active === false ? " (\u043D\u0435 \u0430\u043A\u0442\u0438\u0432\u043D\u0438\u0439)" : ""}`];
    if (s.customer) lines.push("\u0417\u0430\u043C\u043E\u0432\u043D\u0438\u043A: " + s.customer + (s.custPhone ? ", " + s.custPhone : ""));
    for (const k of (s.contacts || []).slice(0, 3)) lines.push("\u041A\u043E\u043D\u0442\u0430\u043A\u0442: " + [k.name, k.phone].filter(Boolean).join(", "));
    if (+s.contract) lines.push("\u0421\u0443\u043C\u0430 \u0437\u0430 \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u043E\u043C: " + money(s.contract));
    if (s.open_tasks?.length) lines.push("\u0412\u0456\u0434\u043A\u0440\u0438\u0442\u0456 \u0441\u043F\u0440\u0430\u0432\u0438:\n" + s.open_tasks.slice(0, 8).map((t) => `\u2022 ${t.date ? t.date.slice(8, 10) + "." + t.date.slice(5, 7) + " " : ""}${t.title}${t.who ? " (" + t.who + ")" : ""}`).join("\n"));
    const need = (s.needs || []).filter((n) => !n.done);
    if (need.length) lines.push("\u0422\u0440\u0435\u0431\u0430 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438: " + need.slice(0, 10).map((n) => `${n.name}${n.qty ? " " + n.qty + (n.unit ? " " + n.unit : "") : ""}`).join(", "));
    return lines.join("\n");
  }
  const contracts = await run("oblik_query", { collection: "contracts", field: "site", equals: s.id, base: f.one.base, limit: 10 }, c) || [];
  if (what === "prices") {
    const items = s.approved?.items?.length ? s.approved.items : contracts.flatMap((k) => k.items || []);
    if (!items.length) return `\u041F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443 ${s.name} \u043F\u043E\u0433\u043E\u0434\u0436\u0435\u043D\u0438\u0445 \u0446\u0456\u043D \u0443 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB \u043D\u0435\u043C\u0430\u0454.`;
    const src = s.approved?.items?.length ? `\u0437\u0430 \u043F\u043E\u0433\u043E\u0434\u0436\u0435\u043D\u0438\u043C \u041A\u041F${s.approved.no ? " \u2116 " + s.approved.no : ""}` : "\u0437\u0430 \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u043E\u043C";
    return `\u0426\u0456\u043D\u0438 \u0434\u043B\u044F \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430, ${s.name}, ${src}:
` + items.slice(0, 40).map((i) => `\u2022 ${String(i.name || "").trim()} \u2014 ${money(i.price)}/${i.unit || "\u043E\u0434"}`).join("\n") + (items.length > 40 ? `
\u2026\u0456 \u0449\u0435 ${items.length - 40}` : "");
  }
  if (!contracts.length) return `\u0414\u043E\u0433\u043E\u0432\u043E\u0440\u0443 \u043F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443 ${s.name} \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB \u043D\u0435\u043C\u0430\u0454.` + (+s.contract ? ` \u0421\u0443\u043C\u0430 \u0437\u0430 \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u043E\u043C: ${money(s.contract)}.` : "");
  return contracts.slice(0, 3).map((k) => {
    const its = k.items || [];
    const sum = +k.total || its.reduce((a, i) => a + (+i.qty || 0) * (+i.price || 0), 0);
    return `\u{1F4C4} \u0414\u043E\u0433\u043E\u0432\u0456\u0440 \u2116 ${k.no || "\u2014"} \u0432\u0456\u0434 ${k.date || "\u2014"}${k.until ? ", \u0434\u043E " + k.until : ""}
${s.name}${k.addr ? ", " + k.addr : ""}
\u0421\u0443\u043C\u0430: ${money(sum)}${k.prepay ? `, \u0430\u0432\u0430\u043D\u0441 ${k.prepay}%` : ""}${k.days ? `, \u0441\u0442\u0440\u043E\u043A ${k.days} \u0434\u043D\u0456\u0432` : ""}` + (its.length ? "\n" + its.slice(0, 15).map((i) => `\u2022 ${i.name} \u2014 ${i.qty} ${i.unit || ""} \xD7 ${money(i.price)}`).join("\n") : "") + (k.orig?.name ? `
\u0424\u0430\u0439\u043B \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443: ${k.orig.name}` : "");
  }).join("\n\n");
}
__name(site, "site");
async function ownerAnswer(text, c, me2) {
  const t = fold(text);
  if (!t) return null;
  if (/^(start|help|допомога|помощь|команди|команды|меню|що (ти )?вмие(ш)?|что (ты )?умееш(ь)?|що вмие бот|что умеет бот)$/.test(t) || text.trim() === "?") return OWNER_HELP;
  if (/^(мий|мои|мой|моя) (день|справи|дела)$|^(справи|дела|задачи|сьогодни|сегодня)$/.test(t)) return day(c, me2, false);
  if (/^(завтра|справи на завтра|дела на завтра)$/.test(t)) return day(c, me2, true);
  if (/^(борги|долги|хто винен|кому (ми )?винни|кому (мы )?должны)$/.test(t)) return debts(c);
  let m = /^(борг|долг|скильки (ми )?винни|сколько (мы )?должны|розрахунок|расчет)\s+(.+)$/.exec(t);
  if (m) return debt(c, m[m.length - 1]);
  m = /^(де|где|инструмент)\s+(.+)$/.exec(t);
  if (m) return tools(c, m[2]);
  m = /^(обект|объект)\s+(.+)$/.exec(t);
  if (m) return site(c, m[2], "card");
  m = /^(цини|цина|цены|цена|прайс)\s+(.+)$/.exec(t);
  if (m) return site(c, m[2], "prices");
  m = /^(договир|договор)\s+(.+)$/.exec(t);
  if (m) return site(c, m[2], "contract");
  return null;
}
__name(ownerAnswer, "ownerAnswer");
function ownerCtx(fs, p, env) {
  const emails = list(p.email);
  const first = list(env.ALLOWED_EMAILS)[0];
  const e = { ...env };
  if (!(first && emails.includes(first))) delete e.OWNER_UID;
  return { fs, props: { email: emails[0] || "", name: p.name || "", duo: isDuoPerson(p, env) }, env: e };
}
__name(ownerCtx, "ownerCtx");

// src/ownertask.ts
var PEND_TTL = 1800;
var LAST_TTL = 1800;
var run2 = /* @__PURE__ */ __name((name, a, c) => {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(name);
  return t.run(a, c);
}, "run");
var END = String.raw`(?=$|[\s,.;:!?)»"])`;
var TRIGGER = new RegExp(String.raw`^\s*(?:(?:створи|створити|створіть|створюй|додай|додати|постав|поставити|запиши|записати|зроби|нова|нове|новая|новое|создай|создать|добавь|добавить|поставь|сделай)\s+)?(?:задачу|задача|задачі|завдання|справу|справа|задание|дело)${END}[\s:,.\-—–]*`, "i");
var REMIND = new RegExp(String.raw`^\s*(?:нагадай|нагадати|напомни|напомнить)(?:\s+(?:мені|мне|собі|себе))?${END}[\s:,.\-—–]*`, "i");
var UNDO = /^(скасуй|скасувати|видали|видалити|отмени|отменить|удали|удалить) (останню )?(последнюю )?(задачу|справу|задачи|задание)( останню| последнюю)?$/;
var MONTHS = [
  [/^(січ|янв)/, 1],
  [/^(лют|фев)/, 2],
  [/^(берез|март|марта)/, 3],
  [/^(квіт|апрел)/, 4],
  [/^(трав|мая|май)/, 5],
  [/^(черв|июн)/, 6],
  [/^(лип|июл)/, 7],
  [/^(серп|август)/, 8],
  [/^(верес|сентяб)/, 9],
  [/^(жовт|октяб)/, 10],
  [/^(листоп|нояб)/, 11],
  [/^(груд|декаб)/, 12]
];
var WEEKDAYS = [
  [/^(понеділок|понеділка|понедельник|понедельника)$/i, 1],
  [/^(вівторок|вівторка|вторник|вторника)$/i, 2],
  [/^(середу|середа|середи|среду|среда|среды)$/i, 3],
  [/^(четвер|четверга|четверг)$/i, 4],
  [/^(п['’ʼ`]?ятницю|п['’ʼ`]?ятниця|п['’ʼ`]?ятниці|пятницу|пятница|пятницы)$/i, 5],
  [/^(суботу|субота|суботи|субботу|суббота|субботы)$/i, 6],
  [/^(неділю|неділя|неділі|воскресенье|воскресенья)$/i, 0]
];
var WD_NAMES = ["\u043D\u0434", "\u043F\u043D", "\u0432\u0442", "\u0441\u0440", "\u0447\u0442", "\u043F\u0442", "\u0441\u0431"];
var addDays = /* @__PURE__ */ __name((iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), "addDays");
var wdOf = /* @__PURE__ */ __name((iso) => (/* @__PURE__ */ new Date(iso + "T12:00:00Z")).getUTCDay(), "wdOf");
var pad = /* @__PURE__ */ __name((n) => String(n).padStart(2, "0"), "pad");
var hm = /* @__PURE__ */ __name((h, m = 0) => h >= 0 && h <= 23 && m >= 0 && m <= 59 ? `${pad(h)}:${pad(m)}` : "", "hm");
var validDate = /* @__PURE__ */ __name((y, m, d) => {
  const x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
}, "validDate");
function dayMonth(today, d, m, y) {
  let yy = y ? y < 100 ? 2e3 + y : y : +today.slice(0, 4);
  if (!validDate(yy, m, d)) return "";
  let iso = `${yy}-${pad(m)}-${pad(d)}`;
  if (!y && iso < addDays(today, -7)) {
    yy++;
    if (!validDate(yy, m, d)) return "";
    iso = `${yy}-${pad(m)}-${pad(d)}`;
  }
  return iso;
}
__name(dayMonth, "dayMonth");
function parseWhen(src, today) {
  let s = " " + src.replace(/\s+/g, " ") + " ";
  let date = "", from = "", to = "";
  const cut = /* @__PURE__ */ __name((re, f) => {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    let m;
    while (m = g.exec(s)) {
      if (f(m)) {
        s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length);
        return;
      }
      g.lastIndex = m.index + 1;
    }
  }, "cut");
  const P = String.raw`(?:на|до|к|у|в|во|з|с|по)\s+`;
  const HS = String.raw`(?:\s*(?:год\S*|час\S*|ранку|утра|вечора|вечера|дня))?`;
  const pm = /* @__PURE__ */ __name((h, tail) => /вечор|вечер/i.test(tail || "") && h < 12 ? h + 12 : h, "pm");
  cut(
    new RegExp(String.raw`\s(?:з|с|от)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(?:до|по|-|–|—)\s*(\d{1,2})(?:[:.](\d{2}))?(${HS})` + END, "i"),
    (m) => {
      const a = hm(+m[1], +(m[2] || 0)), b = hm(pm(+m[3], m[5]), +(m[4] || 0));
      if (!a || !b || a >= b) return false;
      from = a;
      to = b;
      return true;
    }
  );
  if (!from) cut(
    new RegExp(String.raw`\sдо\s+(\d{1,2})(?::(\d{2})|(\s*(?:год\S*|час\S*|ранку|утра|вечора|вечера)))` + END, "i"),
    (m) => {
      const t = hm(pm(+m[1], m[3]), +(m[2] || 0));
      if (!t) return false;
      to = t;
      return true;
    }
  );
  if (!from && !to) cut(
    new RegExp(String.raw`\s(?:о|об)\s+(\d{1,2})(?:[:.](\d{2}))?(${HS})` + END, "i"),
    (m) => {
      const t = hm(pm(+m[1], m[3]), +(m[2] || 0));
      if (!t) return false;
      from = t;
      return true;
    }
  );
  if (!from && !to) cut(
    new RegExp(String.raw`\s(?:в|во|на|к)\s+(\d{1,2})(?::(\d{2})(${HS})|(\s*(?:год\S*|час\S*|ранку|утра|вечора|вечера)))` + END, "i"),
    (m) => {
      const t = hm(pm(+m[1], m[3] || m[4]), +(m[2] || 0));
      if (!t) return false;
      from = t;
      return true;
    }
  );
  if (!from && !to) cut(/\s(\d{1,2}):(\d{2})(?=$|[\s,.;!?])/, (m) => {
    const t = hm(+m[1], +m[2]);
    if (!t) return false;
    from = t;
    return true;
  });
  cut(new RegExp(String.raw`\s(?:${P})?(післязавтра|послезавтра|позавтра)` + END, "i"), () => {
    date = addDays(today, 2);
    return true;
  });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?(завтра)` + END, "i"), () => {
    date = addDays(today, 1);
    return true;
  });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?(сьогодні|сегодня|сьогодня)` + END, "i"), () => {
    date = today;
    return true;
  });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?через\s+(\d{1,2}|один|одну|два|дві|две|три|чотири|четыре|п['’ʼ]?ять|пять|тиждень|неделю)\s*(дн\S*|день|тиж\S*|нед\S*)?` + END, "i"), (m) => {
    const words = { \u043E\u0434\u0438\u043D: 1, \u043E\u0434\u043D\u0443: 1, \u0434\u0432\u0430: 2, \u0434\u0432\u0456: 2, \u0434\u0432\u0435: 2, \u0442\u0440\u0438: 3, \u0447\u043E\u0442\u0438\u0440\u0438: 4, \u0447\u0435\u0442\u044B\u0440\u0435: 4, \u043F\u044F\u0442\u044C: 5, "\u043F\u02BC\u044F\u0442\u044C": 5, "\u043F'\u044F\u0442\u044C": 5, "\u043F\u2019\u044F\u0442\u044C": 5 };
    let n = /^\d+$/.test(m[1]) ? +m[1] : /^(тиждень|неделю)$/i.test(m[1]) ? 7 : words[m[1].toLowerCase()] || 0;
    if (/^(тиж|нед)/i.test(m[2] || "") && !/^(тиждень|неделю)$/i.test(m[1])) n *= 7;
    if (!(n > 0 && n <= 120)) return false;
    date = addDays(today, n);
    return true;
  });
  if (!date) cut(new RegExp(String.raw`\s(${P})?(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?` + END, "i"), (m) => {
    if (!m[1] && !m[4] && m[3].length < 2) return false;
    const d = dayMonth(today, +m[2], +m[3], m[4] ? +m[4] : void 0);
    if (!d) return false;
    date = d;
    return true;
  });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?(\d{1,2})\s+([а-яіїєґё]+)(?:\s+(\d{4}))?` + END, "i"), (m) => {
    const mo = MONTHS.find(([re]) => re.test(m[2].toLowerCase()));
    if (!mo) return false;
    const d = dayMonth(today, +m[1], mo[1], m[3] ? +m[3] : void 0);
    if (!d) return false;
    date = d;
    return true;
  });
  if (!date) cut(new RegExp(String.raw`\s(?:(?:на|до|к|у|в|во|в\s+цю|в\s+эту|у\s+цю|наступн\S*|следующ\S*)\s+)*([а-яіїєґё'’ʼ]+)` + END, "i"), (m) => {
    const wd = WEEKDAYS.find(([re]) => re.test(m[1]));
    if (!wd) return false;
    let n = (wd[1] - wdOf(today) + 7) % 7;
    if (n === 0) n = 7;
    date = addDays(today, n);
    return true;
  });
  const title = s.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,.;:\-—–]+|[\s,;:\-—–]+$/g, "").trim();
  return { title, date: date || today, from, to, rest: s };
}
__name(parseWhen, "parseWhen");
var ALIAS = {
  \u0435\u0432\u0433\u0435\u043D: ["\u0436\u0435\u043D\u044F", "\u0436\u0435\u043A\u0430", "\u0435\u0432\u0433\u0435\u043D\u0438\u0439"],
  \u043E\u043B\u0435\u043A\u0441\u0430\u043D\u0434\u0440: ["\u0441\u0430\u0448\u0430", "\u0441\u0430\u0448\u043A\u043E", "\u0430\u043B\u0435\u043A\u0441\u0430\u043D\u0434\u0440", "\u0448\u0443\u0440\u0430"],
  \u043E\u043B\u0435\u043A\u0441\u0438\u0439: ["\u043B\u0435\u0448\u0430", "\u043B\u044C\u043E\u0448\u0430", "\u0430\u043B\u0435\u043A\u0441\u0435\u0439", "\u043E\u043B\u0435\u043A\u0441\u0430"],
  \u0432\u043E\u043B\u043E\u0434\u0438\u043C\u0438\u0440: ["\u0432\u043E\u0432\u0430", "\u0432\u043E\u043B\u043E\u0434\u044F", "\u0432\u043B\u0430\u0434\u0438\u043C\u0438\u0440"],
  \u0434\u043C\u0438\u0442\u0440\u043E: ["\u0434\u0438\u043C\u0430", "\u0434\u043C\u0438\u0442\u0440\u0438\u0439", "\u043C\u0438\u0442\u044F"],
  \u0441\u0435\u0440\u0433\u0438\u0439: ["\u0441\u0435\u0440\u0435\u0433\u0430", "\u0441\u0435\u0440\u044C\u043E\u0436\u0430", "\u0441\u0435\u0440\u0435\u0436\u0430", "\u0441\u0435\u0440\u0433\u0435\u0439"],
  \u043D\u0430\u0442\u0430\u043B\u0438\u044F: ["\u043D\u0430\u0442\u0430\u0448\u0430", "\u043D\u0430\u0442\u0430\u043B\u044C\u044F", "\u043D\u0430\u0442\u0430\u043B\u0438"],
  \u043D\u0430\u0442\u0430\u043B\u0438: ["\u043D\u0430\u0442\u0430\u0448\u0430"],
  \u0430\u043D\u0430\u0442\u043E\u043B\u0438\u0439: ["\u0442\u043E\u043B\u044F", "\u0442\u043E\u043B\u0438\u043A", "\u0430\u043D\u0430\u0442\u043E\u043B\u0438\u0447"],
  \u043C\u0430\u043A\u0441\u0438\u043C: ["\u043C\u0430\u043A\u0441"],
  \u043C\u0438\u043A\u043E\u043B\u0430: ["\u043A\u043E\u043B\u044F", "\u043D\u0438\u043A\u043E\u043B\u0430\u0439", "\u043C\u0438\u043A\u043E\u043B\u0430\u0439"],
  \u0438\u0432\u0430\u043D: ["\u0432\u0430\u043D\u044F"],
  \u0430\u043D\u0434\u0440\u0438\u0439: ["\u0430\u043D\u0434\u0440\u0435\u0439", "\u0430\u043D\u0434\u0440\u044E\u0445\u0430"],
  \u0432\u0438\u0442\u0430\u043B\u0438\u0439: ["\u0432\u0438\u0442\u0430\u043B\u0438\u043A", "\u0432\u0438\u0442\u044F"],
  \u0432\u0438\u043A\u0442\u043E\u0440: ["\u0432\u0438\u0442\u044F"],
  \u044E\u0440\u0438\u0439: ["\u044E\u0440\u0430"],
  \u0431\u043E\u0433\u0434\u0430\u043D: ["\u0431\u043E\u0433\u0434\u0430\u043D"],
  \u044F\u0440\u043E\u0441\u043B\u0430\u0432: ["\u044F\u0440\u0438\u043A", "\u0441\u043B\u0430\u0432\u0430"],
  \u0432\u043B\u0430\u0434\u0438\u0441\u043B\u0430\u0432: ["\u0432\u043B\u0430\u0434", "\u0441\u043B\u0430\u0432\u0430"],
  \u0432\u0430\u0441\u0438\u043B\u044C: ["\u0432\u0430\u0441\u044F", "\u0432\u0430\u0441\u0438\u043B\u0438\u0439"],
  \u043F\u0435\u0442\u0440\u043E: ["\u043F\u0435\u0442\u044F", "\u043F\u0435\u0442\u0440"],
  \u043C\u0438\u0445\u0430\u0439\u043B\u043E: ["\u043C\u0438\u0448\u0430", "\u043C\u0438\u0445\u0430\u0438\u043B"],
  \u0440\u043E\u043C\u0430\u043D: ["\u0440\u043E\u043C\u0430"],
  \u0440\u0443\u0441\u043B\u0430\u043D: ["\u0440\u0443\u0441\u044F"],
  \u043E\u043B\u0435\u0433: ["\u043E\u043B\u0435\u0436\u043A\u0430"],
  \u043F\u0430\u0432\u043B\u043E: ["\u043F\u0430\u0448\u0430", "\u043F\u0430\u0432\u0435\u043B"],
  \u0442\u0430\u0440\u0430\u0441: ["\u0442\u0430\u0440\u0430\u0441"],
  \u0438\u0440\u0438\u043D\u0430: ["\u0438\u0440\u0430"],
  \u043E\u043B\u0435\u043D\u0430: ["\u043B\u0435\u043D\u0430", "\u0435\u043B\u0435\u043D\u0430"],
  \u043E\u043A\u0441\u0430\u043D\u0430: ["\u043E\u043A\u0441\u0430\u043D\u0430"],
  \u0442\u0435\u0442\u044F\u043D\u0430: ["\u0442\u0430\u043D\u044F", "\u0442\u0430\u0442\u044C\u044F\u043D\u0430"],
  \u043B\u044E\u0434\u043C\u0438\u043B\u0430: ["\u043B\u044E\u0434\u0430"],
  \u0432\u0430\u043B\u0435\u043D\u0442\u0438\u043D\u0430: ["\u0432\u0430\u043B\u044F"]
};
var stemOf = /* @__PURE__ */ __name((w) => {
  const s = w.replace(/[аеиоуюяй]+$/, "");
  return s.length >= 3 ? s : w.slice(0, 3);
}, "stemOf");
var nmatch = /* @__PURE__ */ __name((t, k) => {
  if (t.length < 3 || k.length < 3) return false;
  const st = stemOf(k);
  return t.startsWith(st) && t.length - st.length <= 3;
}, "nmatch");
var wmatch = /* @__PURE__ */ __name((t, w) => {
  if (t.length < 3 || w.length < 3) return false;
  if (w.length <= 4) return t.slice(0, 3) === w.slice(0, 3) && t.length <= w.length + 3;
  return t.slice(0, 4) === w.slice(0, 4) && Math.abs(t.length - w.length) <= 4;
}, "wmatch");
var nameKeys = /* @__PURE__ */ __name((name) => {
  const w = fold(name).split(" ").filter(Boolean)[0] || "";
  return w.length >= 3 ? [w, ...ALIAS[w] || []] : [];
}, "nameKeys");
var nameRest = /* @__PURE__ */ __name((name) => fold(name).split(" ").filter(Boolean).slice(1).filter((w) => w.length >= 3), "nameRest");
var SITE_PREP = /^(на|в|у|во|по|з|зи|из|с|со|обект|объект|обекти|обекте|обекту|обекта)$/;
var STOP = /* @__PURE__ */ new Set(["\u043E\u0431\u0435\u043A\u0442", "\u043E\u0431\u044A\u0435\u043A\u0442", "\u043E\u0431\u0435\u043A\u0442\u0438", "\u043E\u0431\u0435\u043A\u0442\u0435", "\u043E\u0431\u0435\u043A\u0442\u0443", "\u043E\u0431\u0435\u043A\u0442\u0430", "\u0441\u043A\u043B\u0430\u0434", "\u0441\u043A\u043B\u0430\u0434\u0443", "\u0441\u043A\u043B\u0430\u0434\u0456", "\u0441\u043A\u043B\u0430\u0434\u0435"]);
function sitePhrases(tokens2) {
  const out = [];
  tokens2.forEach((t, i) => {
    if (SITE_PREP.test(t)) {
      const idx = [];
      for (let j = i + 1; j < tokens2.length && idx.length < 3; j++) {
        if (SITE_PREP.test(tokens2[j]) && !STOP.has(tokens2[j])) break;
        if (!STOP.has(tokens2[j])) idx.push(j);
      }
      if (idx.length) out.push(idx);
    }
  });
  return out;
}
__name(sitePhrases, "sitePhrases");
async function findSiteIn(c, tokens2) {
  const phrases = sitePhrases(tokens2);
  if (!phrases.length) return {};
  const all = (await run2("oblik_find_sites", { active_only: true }, c)).filter((s) => !s.test);
  let best = [];
  for (const s of all) {
    const ws = fold(s.name).split(" ").filter((w) => w.length >= 3);
    if (!ws.length) continue;
    for (const ph of phrases) {
      const used = ph.filter((i) => ws.some((w) => wmatch(tokens2[i], w)));
      if (!used.length || used[0] !== ph[0]) continue;
      const sc = used.length / ws.length + used.length;
      best.push({ s, sc, used });
    }
  }
  if (!best.length) return {};
  const top = Math.max(...best.map((x) => x.sc));
  best = best.filter((x) => x.sc === top);
  const uniq = /* @__PURE__ */ new Map();
  for (const x of best) uniq.set(x.s.base + ":" + x.s.id, x);
  let list4 = [...uniq.values()];
  if (list4.length === 1) {
    const x = list4[0];
    return { one: { id: x.s.id, name: x.s.name, base: x.s.base, used: x.used } };
  }
  return { many: list4.slice(0, 8).map((x) => ({ id: x.s.id, name: x.s.name, base: x.s.base })) };
}
__name(findSiteIn, "findSiteIn");
var SELF = /^(мени|мне|меня|себе|соби|я)$/;
async function findWho(c, tokens2, skip, meId) {
  const people = (await c.fs.all("people")).filter((p) => !p.test && p.active !== false && (p.role === "owner" || p.role === "worker" || !p.role));
  const free = tokens2.map((t, i) => skip.has(i) ? "" : t);
  const self = free.some((t) => SELF.test(t));
  const hits = people.filter((p) => nameKeys(p.name).some((k) => free.some((t) => t && nmatch(t, k)))).map((p) => ({ p, sc: 1 + nameRest(p.name).filter((w) => free.some((t) => t && nmatch(t, w))).length }));
  if (!hits.length) return self ? { self: true } : {};
  const top = Math.max(...hits.map((x) => x.sc));
  let list4 = hits.filter((x) => x.sc === top);
  if (list4.length > 1 && top === 1) {
    const own = list4.filter((x) => x.p.role === "owner");
    if (own.length === 1) list4 = own;
  }
  if (list4.length === 1) return { one: { id: list4[0].p.id, name: list4[0].p.name } };
  return { many: list4.slice(0, 8).map((x) => ({ id: x.p.id, name: x.p.name })) };
}
__name(findWho, "findWho");
var fmtDate = /* @__PURE__ */ __name((iso, today) => `${iso.slice(8, 10)}.${iso.slice(5, 7)} (${WD_NAMES[wdOf(iso)]})${iso === today ? ", \u0441\u044C\u043E\u0433\u043E\u0434\u043D\u0456" : iso === addDays(today, 1) ? ", \u0437\u0430\u0432\u0442\u0440\u0430" : ""}`, "fmtDate");
var optKb = /* @__PURE__ */ __name((opts, none) => [...opts.map((o, i) => [`${i + 1}. ${o.name}`]), [none, "\u0421\u043A\u0430\u0441\u0443\u0432\u0430\u0442\u0438"]], "optKb");
async function create(c, d, me2, chatId) {
  if (d.base === "duo" && !c.props.duo) throw new Error("\u041D\u0435\u043C\u0430\u0454 \u0434\u043E\u0441\u0442\u0443\u043F\u0443 \u0434\u043E \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445.");
  const coll = d.base === "duo" ? "duo_tasks" : "tasks";
  const now = Date.now();
  const data = {
    title: d.title.slice(0, 2e3),
    tools: "",
    mats: "",
    date: d.date,
    from: d.from,
    to: d.to,
    who: d.who,
    site: d.site,
    priv: "",
    done: false,
    by: "tgbot",
    byName: `${me2.name} (Telegram)`,
    viaTelegram: true,
    createdAt: now,
    updatedAt: now
  };
  const id = await c.fs.add(coll, data);
  try {
    await c.fs.add(d.base === "duo" ? "duo_claude_log" : "claude_log", { action: "tg create_task", ref: id, data: JSON.stringify(data).slice(0, 4e3), who: c.props.email, at: now });
  } catch (_) {
  }
  await c.env.OAUTH_KV?.put("tg:last:" + chatId, JSON.stringify({ id, base: d.base, at: now }), { expirationTtl: LAST_TTL });
  const today = todayKyiv();
  const time = d.from && d.to ? `, ${d.from}\u2013${d.to}` : d.from ? `, \u0437 ${d.from}` : d.to ? `, \u0434\u043E ${d.to}` : "";
  const lines = ["\u2705 \u0417\u0430\u0434\u0430\u0447\u0443 \u0441\u0442\u0432\u043E\u0440\u0435\u043D\u043E \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB:", `\u{1F4DD} ${d.title}`, `\u{1F4C5} ${fmtDate(d.date, today)}${time}`];
  lines.push(`\u{1F3D7} ${d.siteName || "\u0431\u0435\u0437 \u043E\u0431'\u0454\u043A\u0442\u0430"}`);
  lines.push(`\u{1F464} ${d.whoName || "\u0431\u0435\u0437 \u0432\u0438\u043A\u043E\u043D\u0430\u0432\u0446\u044F"}`);
  lines.push("\u0429\u043E\u0431 \u043F\u0440\u0438\u0431\u0440\u0430\u0442\u0438 \u0457\u0457, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u0441\u043A\u0430\u0441\u0443\u0439 \u0437\u0430\u0434\u0430\u0447\u0443\xBB \u043F\u0440\u043E\u0442\u044F\u0433\u043E\u043C 30 \u0445\u0432.");
  return { text: lines.join("\n"), remove_kb: true, task_id: id };
}
__name(create, "create");
async function askOrCreate(c, d, whoOpts, me2, chatId) {
  if (whoOpts?.length) {
    await c.env.OAUTH_KV?.put("tg:pend:" + chatId, JSON.stringify({ draft: d, ask: "who", opts: whoOpts, at: Date.now() }), { expirationTtl: PEND_TTL });
    return { text: `\u041A\u043E\u043C\u0443 \u0437\u0430\u0434\u0430\u0447\u0430 \xAB${d.title}\xBB? \u0417\u043D\u0430\u0439\u0448\u043E\u0432 \u043A\u0456\u043B\u044C\u043A\u043E\u0445 \u043B\u044E\u0434\u0435\u0439 \u2014 \u0432\u0438\u0431\u0435\u0440\u0438 \u043A\u043D\u043E\u043F\u043A\u043E\u044E \u0430\u0431\u043E \u043D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440:
` + whoOpts.map((o, i) => `${i + 1}. ${o.name}`).join("\n"), kb: optKb(whoOpts, "\u0411\u0435\u0437 \u0432\u0438\u043A\u043E\u043D\u0430\u0432\u0446\u044F") };
  }
  return create(c, d, me2, chatId);
}
__name(askOrCreate, "askOrCreate");
var pick = /* @__PURE__ */ __name((text, opts) => {
  const t = fold(text);
  if (/^(скасувати|скасуй|отмена|отменить|отмени|ни|нет|не треба|не надо)$/.test(t)) return "cancel";
  if (/^(0|без обекта|без объекта|без виконавця|без исполнителя|без людини|ниякого|никакого)$/.test(t)) return "none";
  const n = /^(\d{1,2})\b/.exec(t);
  if (n && +n[1] >= 1 && +n[1] <= opts.length) return opts[+n[1] - 1];
  const byName = opts.filter((o) => fold(o.name) === t || fold(o.name).startsWith(t) && t.length >= 3);
  return byName.length === 1 ? byName[0] : null;
}, "pick");
async function ownerTask(text, c, me2, chatId) {
  const kv = c.env.OAUTH_KV;
  const raw = String(text || "").trim();
  if (!raw) return null;
  const pendRaw = kv && await kv.get("tg:pend:" + chatId);
  if (pendRaw) {
    const P = JSON.parse(pendRaw);
    const ch = pick(raw, P.opts);
    if (ch) {
      await kv.delete("tg:pend:" + chatId);
      if (ch === "cancel") return { text: "\u0414\u043E\u0431\u0440\u0435, \u0437\u0430\u0434\u0430\u0447\u0443 \u043D\u0435 \u0441\u0442\u0432\u043E\u0440\u044E\u044E.", remove_kb: true };
      const d2 = { ...P.draft };
      if (P.ask === "site") {
        if (ch !== "none") {
          d2.site = ch.id;
          d2.siteName = ch.name;
          d2.base = ch.base || "trio";
        }
        return askOrCreate(c, d2, P.whoOpts, me2, chatId);
      }
      if (ch !== "none") {
        d2.who = ch.id;
        d2.whoName = ch.name;
      } else {
        d2.who = "";
        d2.whoName = "";
      }
      return create(c, d2, me2, chatId);
    }
    await kv.delete("tg:pend:" + chatId);
  }
  const f = fold(raw);
  if (UNDO.test(f)) {
    const last = kv && await kv.get("tg:last:" + chatId);
    if (!last) return { text: "\u041D\u0435\u0449\u043E\u0434\u0430\u0432\u043D\u043E \u0441\u0442\u0432\u043E\u0440\u0435\u043D\u0438\u0445 \u0447\u0435\u0440\u0435\u0437 \u0431\u043E\u0442\u0430 \u0437\u0430\u0434\u0430\u0447 \u043D\u0435\u043C\u0430\u0454 (\u0441\u043A\u0430\u0441\u0443\u0432\u0430\u0442\u0438 \u043C\u043E\u0436\u043D\u0430 \u043F\u0440\u043E\u0442\u044F\u0433\u043E\u043C 30 \u0445\u0432). \u0420\u0435\u0448\u0442\u0443 \u0432\u0438\u0434\u0430\u043B\u044F\u0439 \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443.", remove_kb: true };
    const L = JSON.parse(last);
    if (L.base === "duo" && !c.props.duo) return null;
    const coll = L.base === "duo" ? "duo_tasks" : "tasks";
    const t = await c.fs.get(coll, L.id).catch(() => null);
    await kv.delete("tg:last:" + chatId);
    if (!t) return { text: "\u0426\u0456\u0454\u0457 \u0437\u0430\u0434\u0430\u0447\u0456 \u0432\u0436\u0435 \u043D\u0435\u043C\u0430\u0454 \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB.", remove_kb: true };
    await c.fs.delete(coll, L.id);
    try {
      await c.fs.add(L.base === "duo" ? "duo_claude_log" : "claude_log", { action: "tg undo_task", ref: L.id, data: JSON.stringify(t).slice(0, 4e3), who: c.props.email, at: Date.now() });
    } catch (_) {
    }
    return { text: `\u{1F5D1} \u0417\u0430\u0434\u0430\u0447\u0443 \xAB${t.title}\xBB \u043F\u0440\u0438\u0431\u0440\u0430\u0432 \u0437 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB.`, remove_kb: true };
  }
  const tm = TRIGGER.exec(raw), rm = tm ? null : REMIND.exec(raw);
  if (!tm && !rm) return null;
  const body = raw.slice((tm || rm)[0].length).trim();
  if (!body) return { text: "\u041D\u0430\u043F\u0438\u0448\u0438, \u0449\u043E \u0437\u0440\u043E\u0431\u0438\u0442\u0438, \u043E\u0434\u043D\u0438\u043C \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F\u043C. \u041D\u0430\u043F\u0440\u0438\u043A\u043B\u0430\u0434:\n\xAB\u0441\u0442\u0432\u043E\u0440\u0438 \u0437\u0430\u0434\u0430\u0447\u0443 \u0416\u0435\u043D\u0456 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438 \u043A\u043B\u0435\u0439 \u043D\u0430 \u041C\u0435\u0434\u0438\u043E\u043D \u0437\u0430\u0432\u0442\u0440\u0430 \u043E 9\xBB\n\xAB\u043D\u0430\u0433\u0430\u0434\u0430\u0439 \u0443 \u043F'\u044F\u0442\u043D\u0438\u0446\u044E \u043F\u043E\u0434\u0437\u0432\u043E\u043D\u0438\u0442\u0438 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0443 \u041F\u043E\u0441\u0430\u0434\u0443\xBB" };
  const today = todayKyiv();
  const p = parseWhen(body, today);
  const tokens2 = fold(p.rest).split(" ").filter(Boolean);
  const site2 = await findSiteIn(c, tokens2);
  const who2 = rm ? { one: me2.id ? { id: me2.id, name: me2.name } : void 0 } : await findWho(c, tokens2, new Set(site2.one?.used || []), me2.id);
  let title = p.title.replace(/^(мені|мне|собі|себе)\s+/i, "") || body;
  title = title.charAt(0).toUpperCase() + title.slice(1);
  const d = {
    title,
    date: p.date,
    from: p.from,
    to: p.to,
    site: site2.one?.id || "",
    siteName: site2.one?.name || "",
    base: site2.one?.base || "trio",
    who: who2.one?.id || (who2.many ? "" : me2.id),
    whoName: who2.one?.name || (who2.many ? "" : me2.name)
  };
  if (site2.many) {
    await kv?.put("tg:pend:" + chatId, JSON.stringify({ draft: d, ask: "site", opts: site2.many, whoOpts: who2.many, at: Date.now() }), { expirationTtl: PEND_TTL });
    return { text: `\u041D\u0430 \u044F\u043A\u0438\u0439 \u043E\u0431'\u0454\u043A\u0442 \u0437\u0430\u0434\u0430\u0447\u0430 \xAB${d.title}\xBB? \u0417\u043D\u0430\u0439\u0448\u043E\u0432 \u043A\u0456\u043B\u044C\u043A\u0430 \u2014 \u0432\u0438\u0431\u0435\u0440\u0438 \u043A\u043D\u043E\u043F\u043A\u043E\u044E \u0430\u0431\u043E \u043D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440:
` + site2.many.map((o, i) => `${i + 1}. ${o.name}`).join("\n"), kb: optKb(site2.many, "\u0411\u0435\u0437 \u043E\u0431'\u0454\u043A\u0442\u0430") };
  }
  return askOrCreate(c, d, who2.many, me2, chatId);
}
__name(ownerTask, "ownerTask");

// src/geo.ts
var CACHE_S = 600;
var COOLDOWN_S = 3 * 3600;
var MAX_ACC = 800;
var geoDist = /* @__PURE__ */ __name((a, b) => {
  const R = 6371e3, t = /* @__PURE__ */ __name((x) => x * Math.PI / 180, "t"), dLa = t(b.lat - a.lat), dLo = t(b.lon - a.lon);
  const q = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(q));
}, "geoDist");
var geoR = /* @__PURE__ */ __name((r, acc) => r > 0 ? Math.max(r, Math.min(acc || 0, 150)) : Math.min(500, Math.max(200, 150 + (acc || 0))), "geoR");
var basesOf = /* @__PURE__ */ __name((c) => c.props.duo ? ["trio", "duo"] : ["trio"], "basesOf");
var colOf = /* @__PURE__ */ __name((name, b) => b === "duo" ? "duo_" + name : name, "colOf");
async function geoSites(c, fresh) {
  const out = [];
  for (const b of basesOf(c)) {
    const k = "geo:sites:v1:" + b;
    const cached2 = !fresh && await c.env.OAUTH_KV?.get(k);
    if (cached2) {
      out.push(...JSON.parse(cached2));
      continue;
    }
    const l = [];
    for (const s of await c.fs.all(colOf("sites", b))) {
      const g = s.geo;
      if (!g || !isFinite(+g.lat) || !isFinite(+g.lon) || s.test || s.active === false && s.type !== "warehouse") continue;
      l.push({ id: s.id, base: b, name: String(s.name || ""), type: s.type || "site", lat: +g.lat, lon: +g.lon, r: +g.r || 0, parent: s.parent || "" });
    }
    try {
      await c.env.OAUTH_KV?.put(k, JSON.stringify(l), { expirationTtl: CACHE_S });
    } catch (_) {
    }
    out.push(...l);
  }
  return out;
}
__name(geoSites, "geoSites");
function nearest(sites, p) {
  let best = null, near = null;
  for (const s of sites) {
    const d = geoDist(p, s);
    if (!near || d < near.d) near = { ...s, d };
    if (p.acc <= MAX_ACC && d <= geoR(s.r, p.acc) && (!best || d < best.d)) best = { ...s, d };
  }
  return { hit: best, near };
}
__name(nearest, "nearest");
var dm = /* @__PURE__ */ __name((iso) => iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) : "", "dm");
var timeOf = /* @__PURE__ */ __name((t) => t.from && t.to ? `${t.from}\u2013${t.to}` : t.to ? "\u0434\u043E " + t.to : t.from ? "\u0437 " + t.from : "", "timeOf");
async function hereText(c, s) {
  const b = s.base, td = todayKyiv();
  const all = await c.fs.all(colOf("sites", b));
  const byId = new Map(all.map((x) => [x.id, x]));
  const ids = [s.id, ...all.filter((x) => x.parent === s.id && x.id !== s.id).map((x) => x.id)];
  const people = new Map((await c.fs.all("people")).map((p) => [p.id, String(p.name || "")]));
  const vis = /* @__PURE__ */ __name((t) => !t.priv || !!c.env.OWNER_UID && t.priv === c.env.OWNER_UID, "vis");
  const tasks = [];
  for (const id of ids) for (const t of await c.fs.query(colOf("tasks", b), [["site", "EQUAL", id]], 300)) if (!t.done && vis(t)) tasks.push(t);
  tasks.sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")) || String(x.to || x.from || "99").localeCompare(String(y.to || y.from || "99")));
  const wh = s.type === "warehouse";
  let out = `\u{1F4CD} \u0422\u0438 ${wh ? "\u043D\u0430 \u0441\u043A\u043B\u0430\u0434\u0456" : "\u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456"} \xAB${s.name}\xBB`;
  if (tasks.length) {
    out += `
\u0421\u043F\u0440\u0430\u0432\u0438 \u0442\u0443\u0442 (${tasks.length}):
` + tasks.slice(0, 8).map((t) => {
      const late = t.date && t.date < td, kid = t.site !== s.id ? byId.get(t.site)?.name : "";
      return `\u2022 ${late ? "\u23F0 " + dm(t.date) + " " : t.date && t.date !== td ? dm(t.date) + " " : ""}${timeOf(t) ? timeOf(t) + " " : ""}${String(t.title || "").split("\n")[0].slice(0, 120)}${kid ? " \u2014 " + kid : ""}${t.who && people.get(t.who) ? " (" + people.get(t.who) + ")" : ""}`;
    }).join("\n") + (tasks.length > 8 ? `
\u2026\u0456 \u0449\u0435 ${tasks.length - 8}` : "");
  }
  const left = /* @__PURE__ */ __name((n) => !n.done && !(n.kind === "material" && (+n.got || 0) >= (+n.qty || 1)), "left");
  if (!wh) {
    const needs = ids.flatMap((id) => (byId.get(id)?.needs || []).filter(left));
    if (needs.length) out += `
\u0422\u0440\u0435\u0431\u0430 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438 (${needs.length}): ` + needs.slice(0, 6).map((n) => `${n.name}${(+n.qty || 1) > 1 ? " " + +n.qty + (n.kind === "material" ? " " + (n.unit || "\u0448\u0442") : " \u0448\u0442") : ""}`).join(", ") + (needs.length > 6 ? "\u2026" : "");
    if (!tasks.length && !needs.length) out += "\n\u0412\u0456\u0434\u043A\u0440\u0438\u0442\u0438\u0445 \u0441\u043F\u0440\u0430\u0432 \u0456 \u043F\u043E\u0442\u0440\u0435\u0431 \u0442\u0443\u0442 \u043D\u0435\u043C\u0430\u0454 \u{1F44D}";
  } else {
    const wait = all.filter((x) => x.type !== "warehouse" && x.active !== false && !x.test).map((x) => ({ name: x.name, n: (x.needs || []).filter(left).length })).filter((x) => x.n).sort((a, b2) => b2.n - a.n);
    if (wait.length) out += "\n\u0427\u0435\u043A\u0430\u044E\u0442\u044C \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0430\u0445: " + wait.slice(0, 6).map((x) => `${x.name} \u2014 ${x.n}`).join(", ");
    if (!tasks.length && !wait.length) out += "\n\u0412\u0456\u0434\u043A\u0440\u0438\u0442\u0438\u0445 \u0441\u043F\u0440\u0430\u0432 \u0442\u0443\u0442 \u043D\u0435\u043C\u0430\u0454 \u{1F44D}";
  }
  return out;
}
__name(hereText, "hereText");
var fmtD = /* @__PURE__ */ __name((m) => m < 1e3 ? Math.round(m / 10) * 10 + " \u043C" : (Math.round(m / 100) / 10).toString().replace(".", ",") + " \u043A\u043C", "fmtD");
async function ownerLocation(c, chatId, loc, opt) {
  const p = { lat: +loc.latitude, lon: +loc.longitude, acc: +loc.horizontal_accuracy || 50 };
  if (!isFinite(p.lat) || !isFinite(p.lon)) return null;
  const kv = c.env.OAUTH_KV;
  const live = opt.edited || +loc.live_period > 0;
  const stK = "geo:st:" + chatId;
  const st = live && !opt.edited ? {} : JSON.parse(kv && await kv.get(stK) || "{}");
  const sites = await geoSites(c, !live);
  const { hit, near } = nearest(sites, p);
  if (!live) {
    if (hit) {
      if (kv) await kv.put(stK, JSON.stringify({ site: hit.id, at: Date.now() }), { expirationTtl: 86400 });
      return await hereText(c, hit);
    }
    return "\u{1F4CD} \u041F\u043E\u0440\u0443\u0447 \u043D\u0435\u043C\u0430\u0454 \u043E\u0431'\u0454\u043A\u0442\u0430 \u0447\u0438 \u0441\u043A\u043B\u0430\u0434\u0443 \u0437 \u043C\u0456\u0441\u0446\u0435\u043C \u0443 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB." + (near ? ` \u041D\u0430\u0439\u0431\u043B\u0438\u0436\u0447\u0438\u0439 \u2014 \xAB${near.name}\xBB, ${fmtD(near.d)}.` : "") + "\n\u0429\u043E\u0431 \u0431\u043E\u0442 \u0456 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043E\u043A \u0432\u043F\u0456\u0437\u043D\u0430\u0432\u0430\u043B\u0438 \u043C\u0456\u0441\u0446\u0435: \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB \u0432\u0456\u0434\u043A\u0440\u0438\u0439 \u043E\u0431'\u0454\u043A\u0442 \u2192 \u2699\uFE0F \u0414\u0430\u043D\u0456 \u2192 \xAB\u{1F4CD} \u042F \u0437\u0430\u0440\u0430\u0437 \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456 \u2014 \u0437\u0430\u043F\u0430\u043C'\u044F\u0442\u0430\u0442\u0438 \u043C\u0456\u0441\u0446\u0435\xBB.";
  }
  let intro = "";
  if (!opt.edited) intro = "\u{1F4E1} \u0411\u0430\u0447\u0443 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0456\u044E \u0433\u0435\u043E\u043F\u043E\u0437\u0438\u0446\u0456\u0457. \u041D\u0430\u043F\u0438\u0448\u0443, \u0449\u043E\u0439\u043D\u043E \u043F\u0440\u0438\u0457\u0434\u0435\u0448 \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442 \u0447\u0438 \u0441\u043A\u043B\u0430\u0434, \u0434\u0435 \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB \u0437\u0431\u0435\u0440\u0435\u0436\u0435\u043D\u0435 \u043C\u0456\u0441\u0446\u0435." + (sites.length ? "" : "\n\u041F\u043E\u043A\u0438 \u043C\u0456\u0441\u0446\u0435 \u043D\u0435 \u0437\u0431\u0435\u0440\u0435\u0436\u0435\u043D\u0435 \u0432 \u0436\u043E\u0434\u043D\u043E\u0433\u043E \u043E\u0431'\u0454\u043A\u0442\u0430: \u0432\u0456\u0434\u043A\u0440\u0438\u0439 \u043E\u0431'\u0454\u043A\u0442 \u2192 \u2699\uFE0F \u0414\u0430\u043D\u0456 \u2192 \xAB\u{1F4CD} \u042F \u0437\u0430\u0440\u0430\u0437 \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456\xBB.");
  if (hit) {
    if (st.site === hit.id) return intro || null;
    if (kv) await kv.put(stK, JSON.stringify({ site: hit.id, at: Date.now() }), { expirationTtl: 86400 });
    const cdK = "geo:cd:" + chatId + ":" + hit.id;
    if (kv && await kv.get(cdK)) return intro || null;
    if (kv) await kv.put(cdK, "1", { expirationTtl: COOLDOWN_S });
    return (intro ? intro + "\n\n" : "") + await hereText(c, hit);
  }
  if (st.site) {
    const was = sites.find((s) => s.id === st.site);
    if (!was || geoDist(p, was) > geoR(was.r, p.acc) + 200) {
      if (kv) await kv.put(stK, JSON.stringify({ site: "", at: Date.now() }), { expirationTtl: 86400 });
    }
  }
  return intro || null;
}
__name(ownerLocation, "ownerLocation");

// src/telegram.ts
var CHATS = "tg_chats";
var LINK_TTL = 14 * 864e5;
var list2 = /* @__PURE__ */ __name((s) => String(s || "").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean), "list");
async function tgSecret(token) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("oblik-tg:" + token));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}
__name(tgSecret, "tgSecret");
async function tgApi(env, method, body = {}) {
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) throw new Error("\u0411\u043E\u0442 \u0449\u0435 \u043D\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u043D\u0438\u0439: \u0434\u043E\u0434\u0430\u0439\u0442\u0435 \u0441\u0435\u043A\u0440\u0435\u0442 TELEGRAM_BOT_TOKEN \u0443 Cloudflare (Settings \u2192 Variables and Secrets).");
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j = null;
  try {
    j = await r.json();
  } catch (_) {
  }
  if (!j?.ok) {
    const d = String(j?.description || r.status);
    if (r.status === 401) throw new Error("Telegram \u043D\u0435 \u043F\u0440\u0438\u0439\u043D\u044F\u0432 \u0442\u043E\u043A\u0435\u043D \u0431\u043E\u0442\u0430 (TELEGRAM_BOT_TOKEN). \u041F\u0435\u0440\u0435\u0432\u0456\u0440\u0442\u0435, \u0449\u043E \u0432\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u043E \u0432\u0435\u0441\u044C \u0442\u043E\u043A\u0435\u043D \u0432\u0456\u0434 @BotFather.");
    if (/blocked by the user|user is deactivated|chat not found/i.test(d)) throw new Error("\u041B\u044E\u0434\u0438\u043D\u0430 \u0437\u0430\u0431\u043B\u043E\u043A\u0443\u0432\u0430\u043B\u0430 \u0431\u043E\u0442\u0430 \u0430\u0431\u043E \u0432\u0438\u0434\u0430\u043B\u0438\u043B\u0430 \u0447\u0430\u0442. \u041F\u043E\u0442\u0440\u0456\u0431\u043D\u0435 \u043D\u043E\u0432\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F (oblik_tg_link). Telegram: " + d);
    throw new Error("Telegram: " + d);
  }
  return j.result;
}
__name(tgApi, "tgApi");
async function botInfo(env) {
  const k = "tg:me:" + (await tgSecret(env.TELEGRAM_BOT_TOKEN || "")).slice(0, 12);
  const cached2 = await env.OAUTH_KV.get(k);
  if (cached2) return JSON.parse(cached2);
  const me2 = await tgApi(env, "getMe");
  const info = { username: me2.username, name: me2.first_name };
  await env.OAUTH_KV.put(k, JSON.stringify(info), { expirationTtl: 86400 });
  return info;
}
__name(botInfo, "botInfo");
async function ensureWebhook(env, origin) {
  if (!origin) return { ok: false, note: "\u043D\u0435\u0432\u0456\u0434\u043E\u043C\u0430 \u0430\u0434\u0440\u0435\u0441\u0430 \u043A\u043E\u043D\u0435\u043A\u0442\u043E\u0440\u0430" };
  const url = origin + "/tg";
  const secret = await tgSecret(env.TELEGRAM_BOT_TOKEN || "");
  const k = "tg:hook2:" + secret.slice(0, 12);
  if (await env.OAUTH_KV.get(k) === url) return { ok: true, url };
  const info = await tgApi(env, "getWebhookInfo");
  if (info.url !== url || !(info.allowed_updates || []).includes("edited_message")) await tgApi(env, "setWebhook", { url, secret_token: secret, allowed_updates: ["message", "edited_message"] });
  await env.OAUTH_KV.put(k, url, { expirationTtl: 7 * 86400 });
  return { ok: true, url };
}
__name(ensureWebhook, "ensureWebhook");
var randCode = /* @__PURE__ */ __name(() => {
  const b = crypto.getRandomValues(new Uint8Array(12));
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}, "randCode");
var isExt = /* @__PURE__ */ __name((id) => /^ext_[a-z0-9]{6,}$/.test(String(id || "")), "isExt");
async function makeLink(env, origin, person) {
  const me2 = await botInfo(env);
  await ensureWebhook(env, origin);
  const code = randCode();
  await env.OAUTH_KV.put("tg:link:" + code, JSON.stringify({ pid: person.id, at: Date.now(), ...person.ext ? { ext: true, name: person.name, duo: !!person.duo } : {} }), { expirationTtl: Math.round(LINK_TTL / 1e3) });
  return { bot: "@" + me2.username, link: `https://t.me/${me2.username}?start=${code}`, valid_days: 14 };
}
__name(makeLink, "makeLink");
var isDuoPerson = /* @__PURE__ */ __name((p, env) => p?.role === "owner" && list2(p.email).some((e) => list2(env.DUO_EMAILS).includes(e)), "isDuoPerson");
async function tgWebhook(request, env) {
  const ok2 = /* @__PURE__ */ __name(() => new Response("ok"), "ok");
  if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) return new Response("not configured", { status: 404 });
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== await tgSecret(token)) return new Response("forbidden", { status: 403 });
  let u;
  try {
    u = await request.json();
  } catch {
    return ok2();
  }
  try {
    await ensureWebhook(env, new URL(request.url).origin);
  } catch (_) {
  }
  const edited = !u?.message && !!u?.edited_message;
  const m = u?.message || (u?.edited_message?.location ? u.edited_message : null);
  if (!m?.chat || m.chat.type !== "private" || m.from?.is_bot) return ok2();
  const chatId = String(m.chat.id);
  const fs = new Fs(env);
  const say = /* @__PURE__ */ __name((text2) => tgApi(env, "sendMessage", { chat_id: chatId, text: text2 }).catch(() => {
  }), "say");
  const text = String(m.text || m.caption || "").trim();
  try {
    const st = /^\/start(?:@\w+)?(?:\s+(\S+))?/.exec(m.text || "");
    if (st) {
      const code = st[1] || "";
      const raw = code && await env.OAUTH_KV.get("tg:link:" + code);
      if (!raw) {
        const known = (await fs.query(CHATS, [["chat_id", "EQUAL", chatId]], 1))[0];
        await say(known ? `\u0412\u0456\u0442\u0430\u044E, ${known.name}! \u0412\u0438 \u0432\u0436\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u043D\u0456 \u2014 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0432\u0456\u0434 \u0444\u0456\u0440\u043C\u0438 \u043F\u0440\u0438\u0445\u043E\u0434\u0438\u0442\u0438\u043C\u0443\u0442\u044C \u0441\u044E\u0434\u0438.` : "\u0426\u0435 \u0431\u043E\u0442 \u0431\u0443\u0434\u0456\u0432\u0435\u043B\u044C\u043D\u043E\u0457 \u0444\u0456\u0440\u043C\u0438. \u0429\u043E\u0431 \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0442\u0438 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F, \u043F\u043E\u043F\u0440\u043E\u0441\u0456\u0442\u044C \u0443 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430 \u0444\u0456\u0440\u043C\u0438 \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u0456 \u0432\u0456\u0434\u043A\u0440\u0438\u0439\u0442\u0435 \u0439\u043E\u0433\u043E.");
        return ok2();
      }
      await env.OAUTH_KV.delete("tg:link:" + code);
      const L = JSON.parse(raw);
      const pid = String(L.pid || "");
      const p2 = L.ext && isExt(pid) ? { name: String(L.name || "") } : await fs.get("people", pid);
      if (!p2) {
        await say("\u041F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u0437\u0430\u0441\u0442\u0430\u0440\u0456\u043B\u043E. \u041F\u043E\u043F\u0440\u043E\u0441\u0456\u0442\u044C \u043D\u043E\u0432\u0435.");
        return ok2();
      }
      await fs.set(CHATS, pid, {
        chat_id: chatId,
        tg_user_id: String(m.from?.id || ""),
        username: m.from?.username || "",
        tg_name: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" "),
        name: p2.name || "",
        linkedAt: Date.now(),
        ...L.ext ? { ext: true, duo: !!L.duo } : {}
      });
      await say(`\u0413\u043E\u0442\u043E\u0432\u043E, ${p2.name}! \u0422\u0435\u043F\u0435\u0440 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0432\u0456\u0434 \u0444\u0456\u0440\u043C\u0438 \u043F\u0440\u0438\u0445\u043E\u0434\u0438\u0442\u0438\u043C\u0443\u0442\u044C \u0441\u044E\u0434\u0438. \u041C\u043E\u0436\u0435\u0442\u0435 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0430\u0442\u0438 \u0442\u0443\u0442 \u2014 \u043C\u0438 \u043F\u043E\u0431\u0430\u0447\u0438\u043C\u043E.`);
      if (!L.ext && p2.role === "owner") await say(OWNER_HELP);
      return ok2();
    }
    if (m.location) {
      const ck = "geo:who:" + chatId;
      let who2 = edited ? JSON.parse(await env.OAUTH_KV.get(ck) || "null") : null;
      if (!who2) {
        const l = (await fs.query(CHATS, [["chat_id", "EQUAL", chatId]], 1))[0];
        const pp = l && !l.ext ? await fs.get("people", l.id).catch(() => null) : null;
        who2 = { p: pp?.role === "owner" ? { name: pp.name || "", role: "owner", email: pp.email || "" } : null };
        await env.OAUTH_KV.put(ck, JSON.stringify(who2), { expirationTtl: 600 });
      }
      if (who2.p) {
        const ans = await ownerLocation(ownerCtx(fs, who2.p, env), chatId, m.location, { edited });
        if (ans) await say(ans.slice(0, 4e3));
      }
      return ok2();
    }
    const link = (await fs.query(CHATS, [["chat_id", "EQUAL", chatId]], 1))[0];
    if (!link) {
      await say("\u0426\u0435 \u0431\u043E\u0442 \u0431\u0443\u0434\u0456\u0432\u0435\u043B\u044C\u043D\u043E\u0457 \u0444\u0456\u0440\u043C\u0438. \u0429\u043E\u0431 \u043F\u0438\u0441\u0430\u0442\u0438 \u0441\u044E\u0434\u0438, \u043F\u043E\u043F\u0440\u043E\u0441\u0456\u0442\u044C \u0443 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430 \u0444\u0456\u0440\u043C\u0438 \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F.");
      return ok2();
    }
    const extra = m.photo ? "\u{1F4F7} \u0424\u043E\u0442\u043E \u0432 Telegram" : m.document ? "\u{1F4CE} \u0424\u0430\u0439\u043B \u0443 Telegram: " + (m.document.file_name || "") : m.voice ? "\u{1F3A4} \u0413\u043E\u043B\u043E\u0441\u043E\u0432\u0435 \u0432 Telegram" : "";
    const body = [text, extra].filter(Boolean).join("\n").slice(0, 4e3);
    if (!body) return ok2();
    if (link.ext && link.duo) {
      await fs.add("duo_tg_inbox", { rid: link.id, from: String(link.name || "").slice(0, 80), text: body, tg_msg: String(m.message_id || ""), at: Date.now(), status: "new" });
      await say("\u041E\u0442\u0440\u0438\u043C\u0430\u043D\u043E \u2705 \u0412\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u044C \u043D\u0430\u0434\u0456\u0439\u0434\u0435 \u0442\u0440\u043E\u0445\u0438 \u0437\u0433\u043E\u0434\u043E\u043C.");
      return ok2();
    }
    const p = link.ext ? null : await fs.get("people", link.id).catch(() => null);
    if (p?.role === "owner") {
      const c = ownerCtx(fs, p, env);
      const coll = c.props.duo ? "duo_owner_msgs" : "owner_msgs";
      let ans = null, rich = null;
      if (text && !m.photo && !m.document && !m.voice) {
        try {
          rich = await ownerTask(text, c, { id: link.id, name: String(p.name || "") }, chatId);
        } catch (e) {
          rich = { text: "\u041D\u0435 \u0432\u0438\u0439\u0448\u043B\u043E \u0441\u0442\u0432\u043E\u0440\u0438\u0442\u0438 \u0437\u0430\u0434\u0430\u0447\u0443: " + String(e?.message || e).slice(0, 200), remove_kb: true };
        }
        if (rich) ans = rich.text;
        else {
          try {
            ans = await ownerAnswer(text, c, String(p.name || ""));
          } catch (e) {
            ans = "\u041D\u0435 \u0432\u0438\u0439\u0448\u043B\u043E \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0441\u0442\u0438: " + String(e?.message || e).slice(0, 200);
          }
        }
      }
      await fs.add(coll, {
        pid: link.id,
        from: String(p.name || "").slice(0, 80),
        text: body,
        tg_msg: String(m.message_id || ""),
        at: Date.now(),
        status: ans ? "auto" : "new",
        ...ans ? { answer: ans.slice(0, 1500) } : {},
        ...rich?.task_id ? { task_id: rich.task_id } : {}
      });
      const markup = rich?.kb ? { reply_markup: { keyboard: rich.kb.map((r) => r.map((t) => ({ text: t.slice(0, 60) }))), one_time_keyboard: true, resize_keyboard: true } } : rich?.remove_kb ? { reply_markup: { remove_keyboard: true } } : {};
      await tgApi(env, "sendMessage", { chat_id: chatId, text: (ans || "\u0417\u0430\u043F\u0438\u0441\u0430\u0432 \u2705 Claude \u0440\u043E\u0437\u0431\u0435\u0440\u0435 \u0439 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0441\u0442\u044C. \u0429\u043E \u044F \u0432\u043C\u0456\u044E \u043E\u0434\u0440\u0430\u0437\u0443 \u2014 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u0434\u043E\u043F\u043E\u043C\u043E\u0433\u0430\xBB.").slice(0, 4e3), ...markup }).catch(() => {
      });
      return ok2();
    }
    await fs.add("inbox", {
      site: "",
      siteName: "",
      kind: "other",
      text: body,
      photos: [],
      from: String(p?.name || link.name || "").slice(0, 80),
      phone: String(p?.phone || "").slice(0, 30),
      pid: link.id,
      src: "telegram",
      tg_msg: String(m.message_id || ""),
      email: "",
      uid: "",
      at: Date.now(),
      status: "new"
    });
    await say("\u041E\u0442\u0440\u0438\u043C\u0430\u043D\u043E \u2705");
  } catch (_) {
  }
  return ok2();
}
__name(tgWebhook, "tgWebhook");

// src/contacts.ts
var CONTACT_SCOPES = ["https://www.googleapis.com/auth/contacts.readonly", "https://www.googleapis.com/auth/contacts.other.readonly"];
var RECONNECT = "\u041D\u0435\u043C\u0430\u0454 \u0434\u043E\u0441\u0442\u0443\u043F\u0443 \u0434\u043E Google \u041A\u043E\u043D\u0442\u0430\u043A\u0442\u0456\u0432. \u041F\u0435\u0440\u0435\u043F\u0456\u0434\u043A\u043B\u044E\u0447\u0456\u0442\u044C \xAB\u041E\u0431\u043B\u0456\u043A\xBB \u0443 \u041D\u0430\u043B\u0430\u0448\u0442\u0443\u0432\u0430\u043D\u043D\u044F\u0445 \u2192 \u041F\u043B\u0430\u0433\u0456\u043D\u0438 \u0456 \u0434\u043E\u0437\u0432\u043E\u043B\u044C\u0442\u0435 \u0434\u043E\u0441\u0442\u0443\u043F \u0434\u043E \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u0456\u0432.";
var tokens = /* @__PURE__ */ new Map();
var warmed = /* @__PURE__ */ new Set();
async function accessToken2(env, refresh) {
  if (!refresh) throw new Error(RECONNECT);
  const c = tokens.get(refresh);
  if (c && c.exp > Date.now() + 6e4) return c.t;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: "refresh_token" })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(RECONNECT + (j.error ? ` (Google: ${j.error})` : ""));
  tokens.set(refresh, { t: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1e3 });
  return j.access_token;
}
__name(accessToken2, "accessToken");
async function gget(tok, path, q) {
  const r = await fetch("https://people.googleapis.com/v1/" + path + "?" + new URLSearchParams(q), { headers: { Authorization: "Bearer " + tok } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(j?.error?.message || r.status);
    if (r.status === 401) throw new Error(RECONNECT);
    if (r.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(m + JSON.stringify(j))) throw new Error("\u0423 Google Cloud (\u043F\u0440\u043E\u0454\u043A\u0442 oblik-instrumentu) \u043D\u0435 \u0432\u0432\u0456\u043C\u043A\u043D\u0435\u043D\u043E People API. APIs & Services \u2192 Library \u2192 People API \u2192 Enable.");
    if (r.status === 403) throw new Error(RECONNECT + " (Google: " + m + ")");
    throw new Error("Google \u041A\u043E\u043D\u0442\u0430\u043A\u0442\u0438: " + m);
  }
  return j;
}
__name(gget, "gget");
var MASK = "names,phoneNumbers,emailAddresses,organizations,nicknames";
var OTHER_MASK = "names,phoneNumbers,emailAddresses";
var low = /* @__PURE__ */ __name((s) => String(s || "").toLowerCase().replace(/ё/g, "\u0435"), "low");
var digits = /* @__PURE__ */ __name((s) => String(s || "").replace(/\D/g, ""), "digits");
function slim(p, source) {
  const name = p.names?.[0]?.displayName || p.nicknames?.[0]?.value || "";
  const org = (p.organizations || []).map((o) => [o.name, o.title].filter(Boolean).join(", ")).filter(Boolean).join("; ");
  return {
    id: p.resourceName,
    name,
    org: org || void 0,
    nick: p.nicknames?.[0]?.value || void 0,
    phones: (p.phoneNumbers || []).map((x) => ({ number: x.value, type: x.formattedType || x.type || void 0 })),
    emails: (p.emailAddresses || []).map((x) => x.value),
    source
  };
}
__name(slim, "slim");
function hay(c) {
  return low([c.name, c.org, c.nick, ...c.emails, ...c.phones.map((p) => p.number)].join(" "));
}
__name(hay, "hay");
function score2(c, words, qd) {
  const h = hay(c);
  let s = words.filter((w) => h.includes(w)).length;
  if (qd.length >= 5 && c.phones.some((p) => digits(p.number).includes(qd))) s += 10;
  return s;
}
__name(score2, "score");
async function searchContacts(env, refresh, query, limit = 10) {
  const q = String(query || "").trim();
  if (!q) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C, \u043A\u043E\u0433\u043E \u0448\u0443\u043A\u0430\u0442\u0438");
  const tok = await accessToken2(env, refresh);
  const words = low(q).split(/[\s,.;:«»"'()]+/).filter((w) => w.length >= 2);
  const qd = digits(q);
  const found = /* @__PURE__ */ new Map();
  const add = /* @__PURE__ */ __name((list4, src) => {
    for (const r of list4 || []) {
      const p = r.person || r;
      if (p?.resourceName && !found.has(p.resourceName)) found.set(p.resourceName, slim(p, src));
    }
  }, "add");
  if (!warmed.has(refresh)) {
    await gget(tok, "people:searchContacts", { query: "", readMask: MASK }).catch(() => {
    });
    await gget(tok, "otherContacts:search", { query: "", readMask: OTHER_MASK }).catch(() => {
    });
    warmed.add(refresh);
  }
  add((await gget(tok, "people:searchContacts", { query: q, readMask: MASK, pageSize: "30" })).results, "contacts");
  add((await gget(tok, "otherContacts:search", { query: q, readMask: OTHER_MASK, pageSize: "30" }).catch(() => ({}))).results, "other");
  if (words.length > 1) for (const w of words.filter((w2) => w2.length >= 3).slice(0, 4))
    add((await gget(tok, "people:searchContacts", { query: w, readMask: MASK, pageSize: "30" })).results, "contacts");
  let scanned = false;
  if (![...found.values()].some((c) => score2(c, words, qd) > 0)) {
    scanned = true;
    let page = "";
    for (let i = 0; i < 2; i++) {
      const j = await gget(tok, "people/me/connections", { personFields: MASK, pageSize: "1000", ...page ? { pageToken: page } : {} });
      add(j.connections, "contacts");
      page = j.nextPageToken || "";
      if (!page) break;
    }
  }
  const rows = [...found.values()].map((c) => ({ c, s: score2(c, words, qd) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || (a.c.source === "contacts" ? -1 : 1) - (b.c.source === "contacts" ? -1 : 1) || a.c.name.localeCompare(b.c.name, "uk"));
  const best = rows.length ? rows[0].s : 0;
  const lim = Math.max(1, Math.min(Number(limit) || 10, 30));
  return {
    query: q,
    total: rows.length,
    items: rows.slice(0, lim).map((x) => ({ ...x.c, matched_words: words.length > 1 ? `${Math.min(x.s, words.length)} \u0437 ${words.length}` : void 0, partial: words.length > 1 && x.s < words.length ? true : void 0 })),
    note: rows.length ? best < words.length && words.length > 1 ? "\u041F\u043E\u0432\u043D\u043E\u0433\u043E \u0437\u0431\u0456\u0433\u0443 \u0432\u0441\u0456\u0445 \u0441\u043B\u0456\u0432 \u043D\u0435\u043C\u0430\u0454 \u2014 \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u043E \u043D\u0430\u0439\u0431\u043B\u0438\u0436\u0447\u0456." : void 0 : "\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E" + (scanned ? " (\u043F\u0435\u0440\u0435\u0433\u043B\u044F\u043D\u0443\u0442\u043E \u0432\u0441\u0456 \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u0438)." : "."),
    source_note: "other = \xAB\u0406\u043D\u0448\u0456 \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u0438\xBB Google (\u0442\u0456, \u0437 \u043A\u0438\u043C \u043B\u0438\u0441\u0442\u0443\u0432\u0430\u043B\u0438\u0441\u044F, \u043D\u0435 \u0437\u0431\u0435\u0440\u0435\u0436\u0435\u043D\u0456 \u0432\u0440\u0443\u0447\u043D\u0443)."
  };
}
__name(searchContacts, "searchContacts");

// src/tools.ts
var CLIENT_FIELDS = ["name", "short", "edrpou", "ipn", "address", "signerTitle", "signerName", "repText", "iban", "bank", "phone", "email", "note"];
var SPLIT = /* @__PURE__ */ new Set(["fin", "sites", "tasks", "docs", "contracts", "photos", "offers", "kpdrafts", "files", "del", "log"]);
var READABLE = /* @__PURE__ */ new Set(["tools", "people", "tasks", "sites", "fin", "firmdocs", "docs", "contracts", "clients", "fops", "tenders", "moves", "partners", "inbox", "offers", "photos"]);
function bases(c, base) {
  if (base === "duo") {
    if (!c.props.duo) throw new Error("\u041D\u0435\u043C\u0430\u0454 \u0434\u043E\u0441\u0442\u0443\u043F\u0443 \u0434\u043E \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445.");
    return ["duo"];
  }
  if (base === "trio") return ["trio"];
  return c.props.duo ? ["trio", "duo"] : ["trio"];
}
__name(bases, "bases");
function col(c, name, base) {
  if (/^(demo_)?duo_/.test(name)) throw new Error("\u041F\u0440\u044F\u043C\u0435 \u0437\u0432\u0435\u0440\u043D\u0435\u043D\u043D\u044F \u0434\u043E duo_ \u0437\u0430\u0431\u043E\u0440\u043E\u043D\u0435\u043D\u0435; \u0432\u043A\u0430\u0436\u0456\u0442\u044C base.");
  if (base === "duo") {
    if (!c.props.duo) throw new Error("\u041D\u0435\u043C\u0430\u0454 \u0434\u043E\u0441\u0442\u0443\u043F\u0443 \u0434\u043E \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445.");
    return SPLIT.has(name) ? "duo_" + name : name;
  }
  return name;
}
__name(col, "col");
var one = /* @__PURE__ */ __name((c, base) => {
  const b = base || "trio";
  if (b !== "trio" && b !== "duo") throw new Error("base: trio \u0430\u0431\u043E duo");
  bases(c, b);
  return b;
}, "one");
function todayKyiv(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kiev", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
__name(todayKyiv, "todayKyiv");
var isDate = /* @__PURE__ */ __name((s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s), "isDate");
var isTime = /* @__PURE__ */ __name((s) => s === void 0 || s === "" || typeof s === "string" && /^\d{2}:\d{2}$/.test(s), "isTime");
var visible = /* @__PURE__ */ __name((t, c) => !t.priv || !!c.env.OWNER_UID && t.priv === c.env.OWNER_UID, "visible");
var stamp2 = /* @__PURE__ */ __name(() => {
  const now = Date.now();
  return { by: "claude", byName: "Claude", viaClaude: true, createdAt: now, updatedAt: now };
}, "stamp");
async function audit(c, base, action, ref, data) {
  try {
    await c.fs.add(base === "duo" ? "duo_claude_log" : "claude_log", { action, ref, data: JSON.stringify(data).slice(0, 4e3), who: c.props.email, at: Date.now() });
  } catch (_) {
  }
}
__name(audit, "audit");
var slimTask = /* @__PURE__ */ __name((t, base, sites, people) => ({
  id: t.id,
  base,
  date: t.date,
  time: t.from && t.to ? `${t.from}\u2013${t.to}` : t.to ? "\u0434\u043E " + t.to : t.from ? "\u0437 " + t.from : "",
  title: t.title,
  site: t.site ? sites.get(t.site) || t.site : "",
  who: t.who ? people.get(t.who) || t.who : "",
  done: !!t.done,
  tools: t.tools || void 0,
  mats: t.mats || void 0
}), "slimTask");
async function names(c) {
  const sites = /* @__PURE__ */ new Map();
  const people = /* @__PURE__ */ new Map();
  for (const b of bases(c)) for (const s of await c.fs.all(col(c, "sites", b))) sites.set(s.id, s.name);
  for (const p of await c.fs.all("people")) people.set(p.id, p.name);
  return { sites, people };
}
__name(names, "names");
var OVERDUE_DAYS = 45;
var BASE_TOOLS = [
  {
    name: "oblik_my_day",
    description: "\u041C\u0456\u0439 \u0434\u0435\u043D\u044C \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB: \u0441\u043F\u0440\u0430\u0432\u0438 \u043D\u0430 \u0434\u0430\u0442\u0443 (\u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C \u0441\u044C\u043E\u0433\u043E\u0434\u043D\u0456, \u041A\u0438\u0457\u0432) \u0456 \u043F\u0440\u043E\u0441\u0442\u0440\u043E\u0447\u0435\u043D\u0456 \u043D\u0435\u0432\u0438\u043A\u043E\u043D\u0430\u043D\u0456, \u0441\u043F\u0440\u0430\u0432\u0438 \u043D\u0430 \u0437\u0430\u0432\u0442\u0440\u0430, \u0449\u043E \u0442\u0440\u0435\u0431\u0430 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438 \u043D\u0430 \u0430\u043A\u0442\u0438\u0432\u043D\u0456 \u043E\u0431'\u0454\u043A\u0442\u0438, \u043D\u043E\u0432\u0456 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0432\u0456\u0434 \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0456\u0432.",
    inputSchema: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD" } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const td = isDate(a.date) ? a.date : todayKyiv();
      const tm = new Date(Date.parse(td + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
      const { sites, people } = await names(c);
      const out = { date: td, tasks: [], tomorrow: [], deliver: [], inbox: [] };
      for (const b of bases(c)) {
        const from = new Date(Date.parse(td + "T12:00:00Z") - OVERDUE_DAYS * 864e5).toISOString().slice(0, 10);
        const byId = /* @__PURE__ */ new Map();
        for (const t of await c.fs.query(col(c, "tasks", b), [["date", "GREATER_THAN_OR_EQUAL", from], ["date", "LESS_THAN_OR_EQUAL", tm]], 1e3)) byId.set(t.id, t);
        for (const t of await c.fs.query(col(c, "tasks", b), [["done", "EQUAL", false]], 500)) if (t.date && t.date <= tm) byId.set(t.id, t);
        const all = [...byId.values()].filter((t) => visible(t, c));
        out.tasks.push(...all.filter((t) => t.date === td || t.date < td && !t.done).map((t) => slimTask(t, b, sites, people)));
        out.tomorrow.push(...all.filter((t) => t.date === tm).map((t) => slimTask(t, b, sites, people)));
        for (const s of await c.fs.all(col(c, "sites", b))) {
          if (s.type === "warehouse" || s.active === false) continue;
          const l = (s.needs || []).filter((n) => !n.done).map((n) => ({ name: n.name, qty: n.qty, kind: n.kind || "tool", ordered: !!n.ordered }));
          if (l.length) out.deliver.push({ site: s.name, site_id: s.id, base: b, items: l });
        }
      }
      const since = Date.now() - 3 * 864e5;
      out.inbox = (await c.fs.query("inbox", [], 40, ["at", "DESCENDING"])).filter((m) => (+m.at || +m.createdAt || 0) > since).slice(0, 30).map((m) => ({ id: m.id, from: m.byName || m.from || m.name || "", text: String(m.text || m.note || m.title || "").slice(0, 300), at: m.at || m.createdAt }));
      return out;
    }, "run")
  },
  {
    name: "oblik_find_sites",
    description: "\u0417\u043D\u0430\u0439\u0442\u0438 \u043E\u0431'\u0454\u043A\u0442\u0438 (\u0431\u0443\u0434\u0456\u0432\u0435\u043B\u044C\u043D\u0456 \u043E\u0431'\u0454\u043A\u0442\u0438 \u0439 \u0441\u043A\u043B\u0430\u0434\u0438) \u0437\u0430 \u043D\u0430\u0437\u0432\u043E\u044E \u0430\u0431\u043E \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u043E\u043C. \u041F\u043E\u0432\u0435\u0440\u0442\u0430\u0454 id, \u0431\u0430\u0437\u0443 (trio \u2014 \u043D\u0430 \u0442\u0440\u044C\u043E\u0445, duo \u2014 \u043E\u0431\u0449\u0430\u043A \u043D\u0430 \u0434\u0432\u043E\u0445), \u043D\u0430\u0437\u0432\u0443, \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430, \u0447\u0438 \u0430\u043A\u0442\u0438\u0432\u043D\u0438\u0439.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, active_only: { type: "boolean", default: true }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const q = String(a.query || "").toLowerCase();
      const out = [];
      for (const b of bases(c, a.base)) for (const s of await c.fs.all(col(c, "sites", b))) {
        if (a.active_only !== false && s.active === false) continue;
        if (q && !`${s.name} ${s.customer || ""} ${s.note || ""}`.toLowerCase().includes(q)) continue;
        out.push({ id: s.id, base: b, name: s.name, type: s.type || "site", customer: s.customer || "", active: s.active !== false, rooms: (s.rooms || []).length, test: !!s.test, has_place: !!s.geo });
      }
      return out.slice(0, 100);
    }, "run")
  },
  {
    name: "oblik_get_site",
    description: "\u041F\u043E\u0432\u043D\u0430 \u043A\u0430\u0440\u0442\u043A\u0430 \u043E\u0431'\u0454\u043A\u0442\u0430: \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A, \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u0438, \u0434\u043E\u0433\u043E\u0432\u0456\u0440, \u043F\u0440\u0438\u043C\u0456\u0449\u0435\u043D\u043D\u044F \u0437 \u0440\u043E\u0437\u043C\u0456\u0440\u0430\u043C\u0438 (rooms), \u0449\u043E \u0442\u0440\u0435\u0431\u0430 \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438 (needs), \u0432\u0456\u0434\u043A\u0440\u0438\u0442\u0456 \u0441\u043F\u0440\u0430\u0432\u0438, \u043F\u0456\u0434\u0441\u0443\u043C\u043E\u043A \u0444\u0456\u043D\u0430\u043D\u0441\u0456\u0432 \u043F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443.",
    inputSchema: { type: "object", required: ["site_id"], properties: { site_id: { type: "string" }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const s = await c.fs.get(col(c, "sites", b), a.site_id);
      if (!s) throw new Error("\u041E\u0431'\u0454\u043A\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      const { sites, people } = await names(c);
      const tasks = (await c.fs.query(col(c, "tasks", b), [["site", "EQUAL", a.site_id]], 500)).filter((t) => visible(t, c) && !t.done).map((t) => slimTask(t, b, sites, people));
      const fin = {};
      for (const f of await c.fs.query(col(c, "fin", b), [["site", "EQUAL", a.site_id]], 5e3)) {
        const k = `${f.type}${f.kind ? " \xB7 " + f.kind : ""}`;
        fin[k] = (fin[k] || 0) + (+f.amount || 0);
      }
      return { ...s, base: b, open_tasks: tasks, finance_by_type: fin };
    }, "run")
  },
  {
    name: "oblik_list_people",
    description: "\u041B\u044E\u0434\u0438 \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB: \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0438, \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0438, \u0431\u0440\u0438\u0433\u0430\u0434\u0438, \u043F\u0456\u0434\u0441\u043E\u0431\u043D\u0438\u043A\u0438. \u0414\u043B\u044F \u043F\u043E\u0448\u0443\u043A\u0443 id \u0432\u0438\u043A\u043E\u043D\u0430\u0432\u0446\u044F.",
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const q = String(a.query || "").toLowerCase();
      return (await c.fs.all("people")).filter((p) => !q || String(p.name || "").toLowerCase().includes(q)).map((p) => ({ id: p.id, name: p.name, role: p.role || "", crew: !!p.crew, helper: !!p.helper, phone: p.phone || p.tel || "" })).slice(0, 200);
    }, "run")
  },
  {
    name: "oblik_list_tasks",
    description: "\u0421\u043F\u0440\u0430\u0432\u0438 \u0437\u0430 \u043F\u0435\u0440\u0456\u043E\u0434 (\u0432\u0456\u0434\u2013\u0434\u043E, YYYY-MM-DD), \u043C\u043E\u0436\u043D\u0430 \u0434\u043B\u044F \u043E\u0434\u043D\u043E\u0433\u043E \u043E\u0431'\u0454\u043A\u0442\u0430.",
    inputSchema: { type: "object", required: ["from", "to"], properties: { from: { type: "string" }, to: { type: "string" }, site_id: { type: "string" }, include_done: { type: "boolean", default: true }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      if (!isDate(a.from) || !isDate(a.to)) throw new Error("from \u0456 to \u0443 \u0444\u043E\u0440\u043C\u0430\u0442\u0456 YYYY-MM-DD");
      const { sites, people } = await names(c);
      const out = [];
      for (const b of bases(c, a.base)) {
        const w = [["date", "GREATER_THAN_OR_EQUAL", a.from], ["date", "LESS_THAN_OR_EQUAL", a.to]];
        for (const t of await c.fs.query(col(c, "tasks", b), w, 1e3)) {
          if (!visible(t, c) || a.site_id && t.site !== a.site_id || a.include_done === false && t.done) continue;
          out.push(slimTask(t, b, sites, people));
        }
      }
      return out.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    }, "run")
  },
  {
    name: "oblik_create_task",
    description: "\u0421\u0442\u0432\u043E\u0440\u0438\u0442\u0438 \u0441\u043F\u0440\u0430\u0432\u0443 \u0432 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB (\u0437'\u044F\u0432\u0438\u0442\u044C\u0441\u044F \u043D\u0430 \u0432\u043A\u043B\u0430\u0434\u0446\u0456 \xAB\u0421\u044C\u043E\u0433\u043E\u0434\u043D\u0456\xBB \u043D\u0430 \u0432\u043A\u0430\u0437\u0430\u043D\u0443 \u0434\u0430\u0442\u0443). \u041A\u0456\u043B\u044C\u043A\u0430 \u043F\u0443\u043D\u043A\u0442\u0456\u0432 \u2014 \u0437\u0430\u0433\u043E\u043B\u043E\u0432\u043E\u043A \u0456\u0437 \u0434\u0432\u043E\u043A\u0440\u0430\u043F\u043A\u043E\u044E \u0456 \u043F\u0443\u043D\u043A\u0442\u0438 \u0437 \u043D\u043E\u0432\u043E\u0433\u043E \u0440\u044F\u0434\u043A\u0430.",
    write: true,
    inputSchema: { type: "object", required: ["title", "date"], properties: {
      title: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD" },
      time_from: { type: "string", description: "HH:MM" },
      time_to: { type: "string", description: "HH:MM" },
      site_id: { type: "string" },
      who_person_id: { type: "string" },
      base: { type: "string", enum: ["trio", "duo"], default: "trio" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      if (!String(a.title || "").trim() || !isDate(a.date) || !isTime(a.time_from) || !isTime(a.time_to)) throw new Error("\u041F\u0435\u0440\u0435\u0432\u0456\u0440\u0442\u0435 \u043D\u0430\u0437\u0432\u0443, \u0434\u0430\u0442\u0443 (YYYY-MM-DD) \u0456 \u0447\u0430\u0441 (HH:MM)");
      if (a.site_id && !await c.fs.get(col(c, "sites", b), a.site_id)) throw new Error("\u041E\u0431'\u0454\u043A\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      const d = { title: String(a.title).trim().slice(0, 2e3), date: a.date, from: a.time_from || "", to: a.time_to || "", who: a.who_person_id || "", site: a.site_id || "", done: false, ...stamp2() };
      const id = await c.fs.add(col(c, "tasks", b), d);
      await audit(c, b, "create_task", id, d);
      return { ok: true, id, base: b };
    }, "run")
  },
  {
    name: "oblik_set_task_done",
    description: "\u041F\u043E\u0437\u043D\u0430\u0447\u0438\u0442\u0438 \u0441\u043F\u0440\u0430\u0432\u0443 \u0432\u0438\u043A\u043E\u043D\u0430\u043D\u043E\u044E \u0430\u0431\u043E \u0437\u043D\u043E\u0432\u0443 \u0432\u0456\u0434\u043A\u0440\u0438\u0442\u043E\u044E.",
    write: true,
    inputSchema: { type: "object", required: ["task_id", "done"], properties: { task_id: { type: "string" }, done: { type: "boolean" }, base: { type: "string", enum: ["trio", "duo"], default: "trio" } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const t = await c.fs.get(col(c, "tasks", b), a.task_id);
      if (!t || !visible(t, c)) throw new Error("\u0421\u043F\u0440\u0430\u0432\u0443 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      const d = a.done ? { done: true, doneAt: Date.now(), doneBy: "claude", doneByName: "Claude", updatedAt: Date.now() } : { done: false, updatedAt: Date.now() };
      await c.fs.update(col(c, "tasks", b), a.task_id, d);
      await audit(c, b, "set_task_done", a.task_id, d);
      return { ok: true };
    }, "run")
  },
  {
    name: "oblik_create_site",
    description: "\u0421\u0442\u0432\u043E\u0440\u0438\u0442\u0438 \u043D\u043E\u0432\u0438\u0439 \u043E\u0431'\u0454\u043A\u0442. base: trio \u2014 \u0441\u043F\u0456\u043B\u044C\u043D\u0430 \u0431\u0430\u0437\u0430 \u043D\u0430 \u0442\u0440\u044C\u043E\u0445 (\u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C), duo \u2014 \u043E\u0431\u0449\u0430\u043A \u043D\u0430 \u0434\u0432\u043E\u0445 (\u043B\u0438\u0448\u0435 \u0410\u043D\u0434\u0440\u0456\u0439 \u0456 \u0421\u0435\u0440\u0433\u0456\u0439). test: true \u2014 \u0442\u0435\u0441\u0442\u043E\u0432\u0438\u0439 \u043E\u0431'\u0454\u043A\u0442, \u0449\u043E \u043D\u0435 \u0432\u043F\u043B\u0438\u0432\u0430\u0454 \u043D\u0430 \u0444\u0456\u043D\u0430\u043D\u0441\u0438.",
    write: true,
    inputSchema: { type: "object", required: ["name"], properties: {
      name: { type: "string" },
      customer: { type: "string" },
      customer_phone: { type: "string" },
      note: { type: "string", description: "\u0430\u0434\u0440\u0435\u0441\u0430 \u0430\u0431\u043E \u043F\u0440\u0438\u043C\u0456\u0442\u043A\u0430" },
      contract: { type: "number", description: "\u0441\u0443\u043C\u0430 \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u0443, \u0433\u0440\u043D" },
      test: { type: "boolean" },
      base: { type: "string", enum: ["trio", "duo"], default: "trio" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const name = String(a.name || "").trim();
      if (!name) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C \u043D\u0430\u0437\u0432\u0443");
      const all = await c.fs.all(col(c, "sites", b));
      if (all.some((s) => String(s.name).trim().toLowerCase() === name.toLowerCase())) throw new Error("\u041E\u0431'\u0454\u043A\u0442 \u0437 \u0442\u0430\u043A\u043E\u044E \u043D\u0430\u0437\u0432\u043E\u044E \u0432\u0436\u0435 \u0454 \u0432 \u0431\u0430\u0437\u0456 " + b);
      const order = Math.max(0, ...all.map((s) => +s.order || 0)) + 1;
      const d = {
        name,
        note: String(a.note || "").trim(),
        type: "site",
        active: true,
        split: false,
        perm: false,
        test: !!a.test,
        parent: "",
        customer: String(a.customer || "").trim(),
        custPhone: String(a.customer_phone || "").trim(),
        contacts: [],
        contract: +a.contract || 0,
        order,
        ...stamp2()
      };
      const id = await c.fs.add(col(c, "sites", b), d);
      await audit(c, b, "create_site", id, d);
      return { ok: true, id, base: b };
    }, "run")
  },
  {
    name: "oblik_add_rooms",
    description: "\u0414\u043E\u0434\u0430\u0442\u0438 \u043F\u0440\u0438\u043C\u0456\u0449\u0435\u043D\u043D\u044F \u0456\u0437 \u0437\u0430\u043C\u0456\u0440\u0430\u043C\u0438 \u0434\u043E \u043E\u0431'\u0454\u043A\u0442\u0430 (\u0434\u043B\u044F \u041A\u041F). \u0420\u043E\u0437\u043C\u0456\u0440\u0438 \u0432 \u043C\u0435\u0442\u0440\u0430\u0445: l \u0434\u043E\u0432\u0436\u0438\u043D\u0430, w \u0448\u0438\u0440\u0438\u043D\u0430, h \u0432\u0438\u0441\u043E\u0442\u0430; wn \u0432\u0456\u043A\u043E\u043D \u0448\u0442, ww/wh \u0440\u043E\u0437\u043C\u0456\u0440 \u0432\u0456\u043A\u043D\u0430; dn \u0434\u0432\u0435\u0440\u0435\u0439 \u0448\u0442, dw/dh \u0440\u043E\u0437\u043C\u0456\u0440 \u0434\u0432\u0435\u0440\u0435\u0439; \u0434\u043B\u044F \u043D\u0435\u043F\u0440\u044F\u043C\u043E\u043A\u0443\u0442\u043D\u0438\u0445 \u2014 area \u043F\u043B\u043E\u0449\u0430 \u0456 perim \u043F\u0435\u0440\u0438\u043C\u0435\u0442\u0440.",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "rooms"], properties: {
      site_id: { type: "string" },
      base: { type: "string", enum: ["trio", "duo"], default: "trio" },
      rooms: { type: "array", items: { type: "object", required: ["name"], properties: Object.fromEntries([["name", { type: "string" }], ...["l", "w", "h", "wn", "ww", "wh", "dn", "dw", "dh", "area", "perim"].map((k) => [k, { type: "number" }])]) } }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const cn = col(c, "sites", b);
      const s = await c.fs.get(cn, a.site_id);
      if (!s) throw new Error("\u041E\u0431'\u0454\u043A\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      if (!Array.isArray(a.rooms) || !a.rooms.length || a.rooms.length > 50) throw new Error("\u041F\u0435\u0440\u0435\u0434\u0430\u0439\u0442\u0435 \u0432\u0456\u0434 1 \u0434\u043E 50 \u043F\u0440\u0438\u043C\u0456\u0449\u0435\u043D\u044C");
      const add = a.rooms.map((r) => {
        const o = { id: Math.random().toString(36).slice(2, 10), name: String(r.name || "\u041F\u0440\u0438\u043C\u0456\u0449\u0435\u043D\u043D\u044F").trim().slice(0, 80), byClaude: true };
        for (const k of ["l", "w", "h", "wn", "ww", "wh", "dn", "dw", "dh", "area", "perim"]) {
          const v = +r[k];
          if (v > 0 && v < 1e3) o[k] = Math.round(v * 1e3) / 1e3;
        }
        return o;
      });
      const rooms = [...s.rooms || [], ...add];
      await c.fs.update(cn, a.site_id, { rooms, updatedAt: Date.now() });
      await audit(c, b, "add_rooms", a.site_id, add);
      return { ok: true, added: add.length, total_rooms: rooms.length };
    }, "run")
  },
  {
    name: "oblik_finance_summary",
    description: "\u041F\u0456\u0434\u0441\u0443\u043C\u043E\u043A \u0444\u0456\u043D\u0430\u043D\u0441\u0456\u0432 (\u043B\u0438\u0448\u0435 \u0447\u0438\u0442\u0430\u043D\u043D\u044F): \u0441\u0443\u043C\u0438 \u0437\u0430 \u0442\u0438\u043F\u0430\u043C\u0438 \u0437\u0430\u043F\u0438\u0441\u0456\u0432 (accrual \u2014 \u043D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F, out \u2014 \u0432\u0438\u043F\u043B\u0430\u0442\u0438/\u0432\u0438\u0442\u0440\u0430\u0442\u0438, in \u2014 \u043D\u0430\u0434\u0445\u043E\u0434\u0436\u0435\u043D\u043D\u044F \u0442\u043E\u0449\u043E) \u0437\u0430 \u043F\u0435\u0440\u0456\u043E\u0434, \u043F\u043E \u043E\u0431'\u0454\u043A\u0442\u0443 \u0430\u0431\u043E \u043F\u043E \u0432\u0438\u043A\u043E\u043D\u0430\u0432\u0446\u044E.",
    inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, site_id: { type: "string" }, worker_id: { type: "string" }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const res = {};
      for (const b of bases(c, a.base)) {
        const w = finWhere(a);
        const rows = (await c.fs.query(col(c, "fin", b), w, 2e4)).filter((f) => (!a.from || f.date >= a.from) && (!a.to || f.date <= a.to) && (!a.worker_id || f.worker === a.worker_id));
        const by = {};
        for (const f of rows) {
          const k = `${f.type}${f.kind ? " \xB7 " + f.kind : ""}`;
          by[k] ||= { sum: 0, n: 0 };
          by[k].sum += +f.amount || 0;
          by[k].n++;
        }
        res[b] = { records: rows.length, by_type: by };
      }
      return res;
    }, "run")
  },
  {
    name: "oblik_query",
    description: "\u0417\u0430\u0433\u0430\u043B\u044C\u043D\u0435 \u0447\u0438\u0442\u0430\u043D\u043D\u044F \u0437\u0430\u043F\u0438\u0441\u0456\u0432 \u043E\u0434\u043D\u0456\u0454\u0457 \u043A\u043E\u043B\u0435\u043A\u0446\u0456\u0457 \u0434\u043B\u044F \u0430\u043D\u0430\u043B\u0456\u0437\u0443 (\u0431\u0435\u0437 \u0437\u043C\u0456\u043D). \u041A\u043E\u043B\u0435\u043A\u0446\u0456\u0457: tools, people, tasks, sites, fin, firmdocs, docs, contracts, clients, fops, tenders, moves, partners, inbox, offers, photos. \u0424\u0456\u043B\u044C\u0442\u0440 \u2014 \u043F\u043E\u043B\u0435 \u0434\u043E\u0440\u0456\u0432\u043D\u044E\u0454 \u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044E.",
    inputSchema: { type: "object", required: ["collection"], properties: {
      collection: { type: "string" },
      field: { type: "string" },
      equals: {},
      limit: { type: "number", default: 30 },
      newest_by: { type: "string", description: "\u043F\u043E\u043B\u0435 \u0447\u0430\u0441\u0443 (at, createdAt, date) \u2014 \u043D\u0430\u0439\u043D\u043E\u0432\u0456\u0448\u0456 \u043F\u0435\u0440\u0448\u0438\u043C\u0438; \u043B\u0438\u0448\u0435 \u0431\u0435\u0437 field" },
      base: { type: "string", enum: ["trio", "duo"], default: "trio" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      if (!READABLE.has(a.collection)) throw new Error("\u0426\u044F \u043A\u043E\u043B\u0435\u043A\u0446\u0456\u044F \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430");
      const b = one(c, a.base);
      const order = !a.field && typeof a.newest_by === "string" && /^[A-Za-z_]+$/.test(a.newest_by) ? [a.newest_by, "DESCENDING"] : void 0;
      const rows = await c.fs.query(col(c, a.collection, b), a.field ? [[a.field, "EQUAL", a.equals]] : [], Math.min(500, Math.max(1, +a.limit || 30)), order);
      return a.collection === "tasks" ? rows.filter((t) => visible(t, c)) : rows;
    }, "run")
  }
];
var KINDS = ["\u041C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438", "\u0417\u0430\u0440\u043F\u043B\u0430\u0442\u0430", "\u0421\u0443\u0431\u043F\u0456\u0434\u0440\u044F\u0434", "\u041F\u0456\u0434\u0441\u043E\u0431\u0430", "\u0406\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u0438", "\u0414\u043E\u0441\u0442\u0430\u0432\u043A\u0430", "\u0412\u0456\u0434\u043A\u0430\u0442", "\u041F\u043E\u0434\u0430\u0442\u043A\u0438", "\u0406\u043D\u0448\u0435"];
var LOGGED = /* @__PURE__ */ new Set(["fin", "tools", "sites", "people", "docs", "contracts", "fops", "clients"]);
var r2 = /* @__PURE__ */ __name((n) => Math.round(n * 100) / 100, "r2");
var baseProp = { type: "string", enum: ["trio", "duo"], default: "trio" };
var isTestSite = /* @__PURE__ */ __name((x) => !!x && (x.test === true || x.test !== false && /^\s*(тест|test|пісочниця)(\s|$)/i.test(x.name || "")), "isTestSite");
async function me(c) {
  const em = String(c.props.email || "").toLowerCase();
  const own = (await c.fs.all("people")).filter((p2) => p2.role === "owner");
  const p = own.find((o) => String(o.email || "").toLowerCase().split(/[\s,;]+/).includes(em));
  return p ? { id: p.id, name: p.name } : { id: "", name: c.props.name || em };
}
__name(me, "me");
var who = /* @__PURE__ */ __name(async (c) => {
  const m = await me(c);
  return { by: "claude", byName: (m.name || "Claude") + " (\u0447\u0435\u0440\u0435\u0437 Claude)", viaClaude: true };
}, "who");
async function logChange(c, base, coll, id, op, before, after) {
  if (!LOGGED.has(coll)) return;
  const lc = base === "duo" && SPLIT.has(coll) ? "duo_log" : "log";
  const strip = /* @__PURE__ */ __name((o) => {
    if (!o) return null;
    const { id: _i, ...r } = o;
    return r;
  }, "strip");
  try {
    const w = await who(c);
    await c.fs.add(lc, { at: Date.now(), by: "claude", byName: w.byName, op, col: coll, id, before: strip(before), after: strip(after) });
  } catch (_) {
  }
}
__name(logChange, "logChange");
async function addDoc(c, b, coll, data) {
  const id = await c.fs.add(col(c, coll, b), data);
  await logChange(c, b, coll, id, "add", null, data);
  await audit(c, b, "add " + coll, id, data);
  return id;
}
__name(addDoc, "addDoc");
async function setDoc(c, b, coll, id, data, before) {
  await c.fs.set(col(c, coll, b), id, data);
  await logChange(c, b, coll, id, before ? "edit" : "add", before, data);
  await audit(c, b, "set " + coll, id, data);
}
__name(setDoc, "setDoc");
async function updDoc(c, b, coll, id, data, before) {
  await c.fs.update(col(c, coll, b), id, data);
  await logChange(c, b, coll, id, "edit", before, { ...before || {}, ...data });
  await audit(c, b, "update " + coll, id, data);
}
__name(updDoc, "updDoc");
async function delDoc(c, b, coll, id, before) {
  await c.fs.delete(col(c, coll, b), id);
  await logChange(c, b, coll, id, "del", before, null);
  await audit(c, b, "delete " + coll, id, before);
}
__name(delDoc, "delDoc");
function parsePlace(x) {
  const t = String(x || "").replace(/%2C/gi, ",");
  const m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(t) || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /^\s*(-?\d+[.,]\d+)\s*[,;\s]\s*(-?\d+[.,]\d+)\s*$/.exec(t);
  if (!m) return null;
  const lat = +m[1].replace(",", "."), lon = +m[2].replace(",", ".");
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
__name(parsePlace, "parsePlace");
function placeArg(a, cur) {
  if (a.clear_place) return null;
  let p = null;
  if (a.maps_link !== void 0) {
    p = parsePlace(a.maps_link);
    if (!p) throw new Error("\u0417 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u043D\u0435 \u0432\u0438\u0439\u0448\u043B\u043E \u0432\u0437\u044F\u0442\u0438 \u043A\u043E\u043E\u0440\u0434\u0438\u043D\u0430\u0442\u0438. \u0414\u0430\u0439\u0442\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u0437 \u0442\u043E\u0447\u043A\u043E\u044E (\u2026@49.58,34.55\u2026 \u0430\u0431\u043E ?q=49.58,34.55) \u0447\u0438 lat \u0456 lon.");
  } else if (a.lat !== void 0 || a.lon !== void 0) {
    if (!isFinite(+a.lat) || !isFinite(+a.lon) || Math.abs(+a.lat) > 90 || Math.abs(+a.lon) > 180) throw new Error("lat \u0456 lon \u2014 \u0447\u0438\u0441\u043B\u0430");
    p = { lat: +a.lat, lon: +a.lon };
  }
  const r = a.radius_m !== void 0 ? Math.round(+a.radius_m || 0) : void 0;
  if (r !== void 0 && r !== 0 && (r < 30 || r > 1e3)) throw new Error("radius_m \u2014 \u0432\u0456\u0434 30 \u0434\u043E 1000 \u043C \u0430\u0431\u043E 0 (\u0430\u0432\u0442\u043E)");
  if (!p && r === void 0) return void 0;
  if (!p && !cur) throw new Error("\u0421\u043F\u0435\u0440\u0448\u0443 \u0432\u043A\u0430\u0436\u0456\u0442\u044C \u043C\u0456\u0441\u0446\u0435 (lat/lon \u0430\u0431\u043E maps_link)");
  const g = p ? { lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), at: Date.now(), by: "claude" } : { ...cur };
  const rr = r !== void 0 ? r : +cur?.r || 0;
  if (rr > 0) g.r = rr;
  else delete g.r;
  return g;
}
__name(placeArg, "placeArg");
async function needSite(c, b, id) {
  const s = await c.fs.get(col(c, "sites", b), id);
  if (!s) throw new Error("\u041E\u0431'\u0454\u043A\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
  return s;
}
__name(needSite, "needSite");
async function needPerson(c, id, role) {
  const p = await c.fs.get("people", id);
  if (!p) throw new Error("\u041B\u044E\u0434\u0438\u043D\u0443 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E: " + id);
  if (role && p.role !== role) throw new Error(`\xAB${p.name}\xBB \u2014 \u043D\u0435 ${role === "owner" ? "\u0432\u043B\u0430\u0441\u043D\u0438\u043A" : "\u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A"}`);
  return p;
}
__name(needPerson, "needPerson");
async function ownerId(c, given) {
  if (given) return (await needPerson(c, given, "owner")).id;
  const m = await me(c);
  if (!m.id) throw new Error("\u041D\u0435 \u0437\u0440\u043E\u0437\u0443\u043C\u0456\u043B\u043E, \u0437 \u0447\u0438\u0457\u0445 \u0433\u0440\u043E\u0448\u0435\u0439: \u0432\u043A\u0430\u0436\u0456\u0442\u044C owner_id (id \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430 \u0437 oblik_list_people)");
  return m.id;
}
__name(ownerId, "ownerId");
var amountOk = /* @__PURE__ */ __name((a) => {
  const n = +a;
  if (!(n > 0) || n > 1e8) throw new Error("\u0421\u0443\u043C\u0430 \u043C\u0430\u0454 \u0431\u0443\u0442\u0438 \u0431\u0456\u043B\u044C\u0448\u043E\u044E \u0437\u0430 0");
  return r2(n);
}, "amountOk");
var dateOr = /* @__PURE__ */ __name((d) => {
  if (d === void 0 || d === "") return todayKyiv();
  if (!isDate(d)) throw new Error("\u0414\u0430\u0442\u0430 \u0443 \u0444\u043E\u0440\u043C\u0430\u0442\u0456 YYYY-MM-DD");
  return d;
}, "dateOr");
async function workerLedger(c, workerId) {
  const people = /* @__PURE__ */ new Map();
  for (const p of await c.fs.all("people")) people.set(p.id, p);
  const rows = [];
  for (const b of bases(c)) {
    const test = new Set((await c.fs.all(col(c, "sites", b))).filter(isTestSite).map((s) => s.id));
    const w = workerId ? [["worker", "EQUAL", workerId]] : [["worker", "NOT_EQUAL", ""]];
    for (const f of await c.fs.query(col(c, "fin", b), w, 3e4)) if (f.worker) rows.push({ ...f, base: b, _test: test.has(f.site) || people.get(f.worker)?.test === true });
  }
  return { people, rows };
}
__name(workerLedger, "workerLedger");
var isHelperPay = /* @__PURE__ */ __name((f, people) => f.type === "out" && (f.kind === "\u041F\u0456\u0434\u0441\u043E\u0431\u0430" || !!people.get(f.worker)?.helper), "isHelperPay");
function totals(rows, people) {
  const t = {};
  for (const f of rows) {
    if (f._test) continue;
    const x = t[f.worker] ||= { acc: 0, paid: 0 };
    const v = +f.amount || 0;
    if (f.type === "accrual") {
      if (v < 0) x.paid -= v;
      else x.acc += v;
    } else if (f.type === "out") {
      x.paid += v;
      if (isHelperPay(f, people)) x.acc += v;
    }
  }
  for (const [id, x] of Object.entries(t)) if (people.get(id)?.helper) x.acc = x.paid;
  return t;
}
__name(totals, "totals");
function finWhere(a, more = false) {
  if (a.site_id) return [["site", "EQUAL", a.site_id]];
  if (a.worker_id) return [["worker", "EQUAL", a.worker_id]];
  if (more && a.owner_id) return [["owner", "EQUAL", a.owner_id]];
  const w = [];
  if (isDate(a.from)) w.push(["date", "GREATER_THAN_OR_EQUAL", a.from]);
  if (isDate(a.to)) w.push(["date", "LESS_THAN_OR_EQUAL", a.to]);
  if (!w.length && more && a.type) w.push(["type", "EQUAL", a.type]);
  return w;
}
__name(finWhere, "finWhere");
async function finNames(c) {
  const { sites, people } = await names(c);
  return (f, b) => ({
    id: f.id,
    base: b,
    date: f.date,
    type: f.type,
    kind: f.kind || "",
    amount: f.amount,
    site: f.site ? sites.get(f.site) || f.site : "",
    worker: f.worker ? people.get(f.worker) || f.worker : "",
    owner: f.owner ? people.get(f.owner) || f.owner : "",
    note: f.note || "",
    ...f.pair ? { pair: f.pair } : {},
    ...f.taxOf ? { taxOf: f.taxOf } : {},
    byName: f.byName || ""
  });
}
__name(finNames, "finNames");
var EXTRA = [
  {
    name: "oblik_worker_balance",
    description: "\u0420\u043E\u0437\u0440\u0430\u0445\u0443\u043D\u043A\u0438 \u0437 \u043B\u044E\u0434\u044C\u043C\u0438 (\u044F\u043A \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443): \u0441\u043A\u0456\u043B\u044C\u043A\u0438 \u043D\u0430\u0440\u0430\u0445\u043E\u0432\u0430\u043D\u043E, \u0432\u0438\u043F\u043B\u0430\u0447\u0435\u043D\u043E \u0456 \u0445\u0442\u043E \u043A\u043E\u043C\u0443 \u0432\u0438\u043D\u0435\u043D. \u0411\u0435\u0437 worker_id \u2014 \u0441\u043F\u0438\u0441\u043E\u043A \u0443\u0441\u0456\u0445 \u0437 \u043D\u0435\u043D\u0443\u043B\u044C\u043E\u0432\u0438\u043C \u0431\u043E\u0440\u0433\u043E\u043C/\u0430\u0432\u0430\u043D\u0441\u043E\u043C; \u0437 worker_id \u2014 \u043F\u0456\u0434\u0441\u0443\u043C\u043E\u043A \u0456 \u043E\u0441\u0442\u0430\u043D\u043D\u0456 \u0437\u0430\u043F\u0438\u0441\u0438 \u0446\u0456\u0454\u0457 \u043B\u044E\u0434\u0438\u043D\u0438. debt > 0 \u2014 \u043C\u0438 \u0432\u0438\u043D\u043D\u0456 \u043B\u044E\u0434\u0438\u043D\u0456, debt < 0 \u2014 \u043B\u044E\u0434\u0438\u043D\u0430 \u043C\u0430\u0454 \u0430\u0432\u0430\u043D\u0441.",
    inputSchema: { type: "object", properties: { worker_id: { type: "string" }, last: { type: "number", default: 20 } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const { people, rows } = await workerLedger(c, a.worker_id || void 0);
      const t = totals(rows, people);
      if (!a.worker_id) return Object.entries(t).map(([id, x2]) => ({ worker_id: id, name: people.get(id)?.name || id, accrued: r2(x2.acc), paid: r2(x2.paid), debt: r2(x2.acc - x2.paid) })).filter((x2) => Math.round(x2.debt) !== 0).sort((x2, y) => y.debt - x2.debt);
      const p = await needPerson(c, a.worker_id);
      const x = t[a.worker_id] || { acc: 0, paid: 0 };
      const fn = await finNames(c);
      const mine = rows.filter((f) => f.worker === a.worker_id).sort((x2, y) => (y.date || "").localeCompare(x2.date || "") || (+y.createdAt || 0) - (+x2.createdAt || 0));
      return {
        worker_id: p.id,
        name: p.name,
        helper: !!p.helper,
        test: !!p.test,
        accrued: r2(x.acc),
        paid: r2(x.paid),
        debt: r2(x.acc - x.paid),
        records: mine.slice(0, Math.min(200, +a.last || 20)).map((f) => fn(f, f.base))
      };
    }, "run")
  },
  {
    name: "oblik_list_fin",
    description: "\u0421\u043F\u0438\u0441\u043E\u043A \u0444\u0456\u043D\u0430\u043D\u0441\u043E\u0432\u0438\u0445 \u0437\u0430\u043F\u0438\u0441\u0456\u0432 \u0437 id (\u0434\u043B\u044F \u043F\u0435\u0440\u0435\u0432\u0456\u0440\u043A\u0438, \u0432\u0438\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044F \u0447\u0438 \u0432\u0438\u0434\u0430\u043B\u0435\u043D\u043D\u044F). \u0424\u0456\u043B\u044C\u0442\u0440\u0438: \u043F\u0435\u0440\u0456\u043E\u0434, \u043E\u0431'\u0454\u043A\u0442, \u043B\u044E\u0434\u0438\u043D\u0430, \u0432\u043B\u0430\u0441\u043D\u0438\u043A, \u0442\u0438\u043F (accrual \u2014 \u043D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F, out \u2014 \u0432\u0438\u043F\u043B\u0430\u0442\u0430/\u0432\u0438\u0442\u0440\u0430\u0442\u0430, in \u2014 \u043F\u0440\u0438\u0445\u0456\u0434), \u0441\u0442\u0430\u0442\u0442\u044F.",
    inputSchema: { type: "object", properties: {
      from: { type: "string" },
      to: { type: "string" },
      site_id: { type: "string" },
      worker_id: { type: "string" },
      owner_id: { type: "string" },
      type: { type: "string", enum: ["accrual", "out", "in"] },
      kind: { type: "string" },
      limit: { type: "number", default: 50 },
      base: { type: "string", enum: ["trio", "duo"] }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const fn = await finNames(c);
      const out = [];
      for (const b of bases(c, a.base)) {
        const w = finWhere(a, true);
        const rows = w.length ? await c.fs.query(col(c, "fin", b), w, 3e4) : await c.fs.query(col(c, "fin", b), [], Math.min(2e3, Math.max(200, (+a.limit || 50) * 4)), ["date", "DESCENDING"]);
        for (const f of rows) {
          if (a.from && !(f.date >= a.from) || a.to && !(f.date <= a.to) || a.worker_id && f.worker !== a.worker_id || a.owner_id && f.owner !== a.owner_id || a.type && f.type !== a.type || a.kind && f.kind !== a.kind) continue;
          out.push({ ...fn(f, b), _c: +f.createdAt || 0 });
        }
      }
      return out.sort((x, y) => (y.date || "").localeCompare(x.date || "") || y._c - x._c).slice(0, Math.min(500, +a.limit || 50)).map(({ _c, ...x }) => x);
    }, "run")
  },
  {
    name: "oblik_add_accrual",
    description: "\u041D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u0442\u0438 \u043B\u044E\u0434\u0438\u043D\u0456 \u0437\u0430 \u0440\u043E\u0431\u043E\u0442\u0443 (\u044F\u043A \xAB\u041D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F\xBB \u0432 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443). pay_now \u2014 \u043E\u0434\u0440\u0430\u0437\u0443 \u0439 \u0432\u0438\u043F\u043B\u0430\u0442\u0438\u0442\u0438 (\u0437\u0430\u043F\u0438\u0441 \xAB\u0417\u0430\u0440\u043F\u043B\u0430\u0442\u0430 \xB7 \u0432\u0438\u043F\u043B\u0430\u0442\u0430 \u043E\u0434\u0440\u0430\u0437\u0443\xBB \u0437 \u0433\u0440\u043E\u0448\u0435\u0439 pay_owner_id, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C \u0432\u0430\u0448\u0438\u0445). advance_given \u2014 \u0437\u0430\u043F\u0438\u0441\u0430\u0442\u0438 \u0430\u0432\u0430\u043D\u0441, \u0432\u0438\u0434\u0430\u043D\u0438\u0439 \u0440\u0430\u043D\u0456\u0448\u0435 (\u043C\u0456\u043D\u0443\u0441\u043E\u0432\u0435 \u043D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F). \u042F\u043A\u0449\u043E \u043B\u044E\u0434\u0438\u043D\u0456 \u0432\u0436\u0435 \u0432\u0438\u043D\u043D\u0456, \u0434\u0456\u044F \u043F\u043E\u0432\u0435\u0440\u043D\u0435 \u043F\u043E\u043F\u0435\u0440\u0435\u0434\u0436\u0435\u043D\u043D\u044F: \u043F\u0435\u0440\u0435\u043F\u0438\u0442\u0430\u0439\u0442\u0435 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0430, \u0447\u0438 \u0446\u0435 \u041D\u041E\u0412\u0410 \u0440\u043E\u0431\u043E\u0442\u0430, \u0456 \u043F\u043E\u0432\u0442\u043E\u0440\u0456\u0442\u044C \u0437 confirm_debt: true; \u044F\u043A\u0449\u043E \u0432\u0456\u043D \u043F\u0440\u043E\u0441\u0442\u043E \u0432\u0456\u0434\u0434\u0430\u0454 \u0431\u043E\u0440\u0433 \u2014 \u0432\u0438\u043A\u043E\u0440\u0438\u0441\u0442\u0430\u0439\u0442\u0435 oblik_add_payment. \u041F\u0435\u0440\u0435\u0434 \u0437\u0430\u043F\u0438\u0441\u043E\u043C \u043D\u0430\u0437\u0432\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u043B\u044E\u0434\u0438\u043D\u0443, \u0441\u0443\u043C\u0443, \u043E\u0431'\u0454\u043A\u0442 \u0456 \u0434\u0430\u0442\u0443.",
    write: true,
    inputSchema: { type: "object", required: ["worker_id", "amount"], properties: {
      worker_id: { type: "string" },
      amount: { type: "number" },
      date: { type: "string" },
      site_id: { type: "string" },
      note: { type: "string" },
      pay_now: { type: "boolean" },
      pay_owner_id: { type: "string" },
      advance_given: { type: "boolean" },
      confirm_debt: { type: "boolean" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const p = await needPerson(c, a.worker_id, "worker");
      let amount = amountOk(a.amount);
      const date = dateOr(a.date);
      if (a.site_id) await needSite(c, b, a.site_id);
      const neg = !!a.advance_given;
      if (neg) amount = -amount;
      if (!neg) {
        const { people, rows } = await workerLedger(c, p.id);
        const x = totals(rows, people)[p.id];
        const debt2 = x ? Math.round(x.acc - x.paid) : 0;
        if (debt2 > 0 && !a.confirm_debt) return { ok: false, needs_confirm: true, message: `${p.name}: \u0443\u0436\u0435 \u0432\u0438\u043D\u043D\u0456 ${debt2} \u0433\u0440\u043D. \u0426\u0435 \u043D\u043E\u0432\u0430 \u0440\u043E\u0431\u043E\u0442\u0430 (\u0431\u043E\u0440\u0433 \u0437\u0440\u043E\u0441\u0442\u0435 \u0434\u043E ${debt2 + amount}${a.pay_now ? ", \u0430 \u043D\u043E\u0432\u0443 \u0441\u0443\u043C\u0443 \u0432\u0438\u043F\u043B\u0430\u0447\u0435\u043D\u043E \u043E\u0434\u0440\u0430\u0437\u0443" : ""})? \u042F\u043A\u0449\u043E \u0436 \u0432\u0438 \u0432\u0456\u0434\u0434\u0430\u0454\u0442\u0435 \u0433\u0440\u043E\u0448\u0456 \u0437\u0430 \u0432\u0436\u0435 \u043D\u0430\u0440\u0430\u0445\u043E\u0432\u0430\u043D\u0435 \u2014 \u0446\u0435 \u0432\u0438\u043F\u043B\u0430\u0442\u0430 (oblik_add_payment).` };
      }
      const now = Date.now();
      const w = await who(c);
      const note = String(a.note || "").trim();
      const base = { date, amount, note, updatedAt: now, ...w };
      const data = { ...base, type: "accrual", owner: "", site: a.site_id || "", kind: "", worker: p.id, createdAt: now };
      const id = await addDoc(c, b, "fin", data);
      const res = { ok: true, id, base: b, worker: p.name, amount };
      if (a.pay_now && !neg && !p.helper) {
        const own = await ownerId(c, a.pay_owner_id);
        const pay = { ...base, type: "out", owner: own, site: a.site_id || "", kind: "\u0417\u0430\u0440\u043F\u043B\u0430\u0442\u0430", worker: p.id, note: (note ? note + " \xB7 " : "") + "\u0432\u0438\u043F\u043B\u0430\u0442\u0430 \u043E\u0434\u0440\u0430\u0437\u0443", createdAt: now + 1 };
        res.payment_id = await addDoc(c, b, "fin", pay);
      }
      return res;
    }, "run")
  },
  {
    name: "oblik_add_payment",
    description: `\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u0438 \u0432\u0438\u043F\u043B\u0430\u0442\u0443 \u0447\u0438 \u0432\u0438\u0442\u0440\u0430\u0442\u0443 (\u044F\u043A \xAB\u0412\u0438\u043F\u043B\u0430\u0442\u0430 / \u0432\u0438\u0442\u0440\u0430\u0442\u0430\xBB \u0432 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443): \u0432\u0438\u043F\u043B\u0430\u0442\u0430 \u043B\u044E\u0434\u0438\u043D\u0456 (kind \xAB\u0417\u0430\u0440\u043F\u043B\u0430\u0442\u0430\xBB, worker_id), \u043F\u0456\u0434\u0441\u043E\u0431\u043D\u0438\u043A\u0443 (\xAB\u041F\u0456\u0434\u0441\u043E\u0431\u0430\xBB), \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438, \u0434\u043E\u0441\u0442\u0430\u0432\u043A\u0430 \u0442\u043E\u0449\u043E. kind: ${KINDS.join(", ")}. owner_id \u2014 \u0437 \u0447\u0438\u0457\u0445 \u0433\u0440\u043E\u0448\u0435\u0439 (\u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C \u0432\u0430\u0448\u0438\u0445). partner_id \u2014 \u043C\u0430\u0433\u0430\u0437\u0438\u043D/\u0441\u0443\u0431\u043F\u0456\u0434\u0440\u044F\u0434\u043D\u0438\u043A \u0437 \u043F\u0430\u0440\u0442\u043D\u0435\u0440\u0456\u0432. \u041F\u0435\u0440\u0435\u0434 \u0437\u0430\u043F\u0438\u0441\u043E\u043C \u043D\u0430\u0437\u0432\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u0441\u0443\u043C\u0443, \u043A\u043E\u043C\u0443, \u0441\u0442\u0430\u0442\u0442\u044E, \u043E\u0431'\u0454\u043A\u0442 \u0456 \u0434\u0430\u0442\u0443.`,
    write: true,
    inputSchema: { type: "object", required: ["amount", "kind"], properties: {
      amount: { type: "number" },
      kind: { type: "string", enum: KINDS },
      worker_id: { type: "string" },
      site_id: { type: "string" },
      owner_id: { type: "string" },
      partner_id: { type: "string" },
      date: { type: "string" },
      note: { type: "string" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const amount = amountOk(a.amount);
      const date = dateOr(a.date);
      if (!KINDS.includes(a.kind)) throw new Error("\u0421\u0442\u0430\u0442\u0442\u044F: " + KINDS.join(", "));
      if ((a.kind === "\u0417\u0430\u0440\u043F\u043B\u0430\u0442\u0430" || a.kind === "\u041F\u0456\u0434\u0441\u043E\u0431\u0430") && !a.worker_id) throw new Error("\u0414\u043B\u044F \u0441\u0442\u0430\u0442\u0442\u0456 \xAB" + a.kind + "\xBB \u0432\u043A\u0430\u0436\u0456\u0442\u044C worker_id");
      if (a.worker_id) await needPerson(c, a.worker_id, "worker");
      if (a.site_id) await needSite(c, b, a.site_id);
      if (a.partner_id && !await c.fs.get("partners", a.partner_id)) throw new Error("\u041F\u0430\u0440\u0442\u043D\u0435\u0440\u0430 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E");
      const own = await ownerId(c, a.owner_id);
      const now = Date.now();
      const data = {
        date,
        amount,
        note: String(a.note || "").trim(),
        updatedAt: now,
        ...await who(c),
        type: "out",
        owner: own,
        site: a.site_id || "",
        kind: a.kind,
        worker: a.kind !== "\u041C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438" ? a.worker_id || "" : "",
        ...a.partner_id ? { partner: a.partner_id } : {},
        createdAt: now
      };
      const id = await addDoc(c, b, "fin", data);
      return { ok: true, id, base: b, amount, kind: a.kind };
    }, "run")
  },
  {
    name: "oblik_add_income",
    description: "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u0438 \u043F\u0440\u0438\u0445\u0456\u0434 \u0433\u0440\u043E\u0448\u0435\u0439 \u0432\u0456\u0434 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 (\u044F\u043A \xAB\u041F\u0440\u0438\u0445\u0456\u0434\xBB \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443). tax_rate \u2014 \u043F\u043E\u0434\u0430\u0442\u043E\u043A \u0404\u041F \u0443 \u0432\u0456\u0434\u0441\u043E\u0442\u043A\u0430\u0445 (\u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443 \u0437\u0430\u0437\u0432\u0438\u0447\u0430\u0439 7); 0 \u0430\u0431\u043E \u0431\u0435\u0437 \u043D\u044C\u043E\u0433\u043E \u2014 \u0431\u0435\u0437 \u043F\u043E\u0434\u0430\u0442\u043A\u0443. close_site: true \u2014 \u0437\u0430\u043A\u0440\u0438\u0442\u0438 \u043E\u0431'\u0454\u043A\u0442 \u0456 \u043F\u043E\u0434\u0456\u043B\u0438\u0442\u0438 \u043F\u0440\u0438\u0431\u0443\u0442\u043E\u043A (\u043B\u0438\u0448\u0435 \u043A\u043E\u043B\u0438 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447 \u043F\u0440\u044F\u043C\u043E \u043F\u043E\u043F\u0440\u043E\u0441\u0438\u0432). owner_id \u2014 \u0445\u0442\u043E \u043E\u0442\u0440\u0438\u043C\u0430\u0432 \u0433\u0440\u043E\u0448\u0456 (\u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C \u0432\u0438). \u041F\u0435\u0440\u0435\u0434 \u0437\u0430\u043F\u0438\u0441\u043E\u043C \u043D\u0430\u0437\u0432\u0456\u0442\u044C \u0441\u0443\u043C\u0443, \u043E\u0431'\u0454\u043A\u0442, \u043F\u043E\u0434\u0430\u0442\u043E\u043A \u0456 \u0434\u0430\u0442\u0443.",
    write: true,
    inputSchema: { type: "object", required: ["amount"], properties: {
      amount: { type: "number" },
      site_id: { type: "string" },
      owner_id: { type: "string" },
      date: { type: "string" },
      note: { type: "string" },
      tax_rate: { type: "number" },
      close_site: { type: "boolean" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const amount = amountOk(a.amount);
      const date = dateOr(a.date);
      if (a.site_id) await needSite(c, b, a.site_id);
      if (a.close_site && !a.site_id) throw new Error("\u0429\u043E\u0431 \u0437\u0430\u043A\u0440\u0438\u0442\u0438 \u043E\u0431'\u0454\u043A\u0442, \u0432\u043A\u0430\u0436\u0456\u0442\u044C site_id");
      const own = await ownerId(c, a.owner_id);
      const now = Date.now();
      const w = await who(c);
      const data = { date, amount, note: String(a.note || "").trim(), updatedAt: now, ...w, type: "in", owner: own, site: a.site_id || "", kind: "", worker: "", createdAt: now };
      const id = await addDoc(c, b, "fin", data);
      const res = { ok: true, id, base: b, amount };
      const rate = +a.tax_rate || 0;
      if (rate > 0 && rate < 50) {
        const ta = Math.round(amount * rate) / 100;
        const tx = { date, amount: ta, note: `\u0404\u041F ${rate}% \u0432\u0456\u0434 ${amount} \u0433\u0440\u043D`, updatedAt: now, by: w.by, byName: w.byName, viaClaude: true, type: "out", owner: own, site: a.site_id || "", kind: "\u041F\u043E\u0434\u0430\u0442\u043A\u0438", worker: "", taxOf: id, taxRate: rate, createdAt: now };
        await setDoc(c, b, "fin", id + "_tax", tx, null);
        res.tax = ta;
      }
      if (a.close_site) {
        const s = await needSite(c, b, a.site_id);
        await updDoc(c, b, "sites", a.site_id, { active: false, split: true, updatedAt: now }, s);
        res.site_closed = true;
      }
      return res;
    }, "run")
  },
  {
    name: "oblik_add_transfer",
    description: "\u0412\u0437\u0430\u0454\u043C\u043E\u0437\u0430\u043B\u0456\u043A \u043C\u0456\u0436 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430\u043C\u0438: \u043E\u0434\u0438\u043D \u0432\u0456\u0434\u0434\u0430\u0432 \u0433\u0440\u043E\u0448\u0456 \u0456\u043D\u0448\u043E\u043C\u0443 (\u0434\u0432\u0430 \u043F\u043E\u0432'\u044F\u0437\u0430\u043D\u0456 \u0437\u0430\u043F\u0438\u0441\u0438, \u044F\u043A \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443).",
    write: true,
    inputSchema: { type: "object", required: ["from_owner_id", "to_owner_id", "amount"], properties: {
      from_owner_id: { type: "string" },
      to_owner_id: { type: "string" },
      amount: { type: "number" },
      date: { type: "string" },
      note: { type: "string" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const amount = amountOk(a.amount);
      const date = dateOr(a.date);
      if (a.from_owner_id === a.to_owner_id) throw new Error("\u0412\u0438\u0431\u0435\u0440\u0456\u0442\u044C \u0440\u0456\u0437\u043D\u0438\u0445 \u043B\u044E\u0434\u0435\u0439");
      await needPerson(c, a.from_owner_id, "owner");
      await needPerson(c, a.to_owner_id, "owner");
      if (b === "duo" && ![a.from_owner_id, a.to_owner_id].every((x2) => ["andriy", "serhiy"].includes(x2))) throw new Error("\u0412 \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445 \u2014 \u043B\u0438\u0448\u0435 \u0410\u043D\u0434\u0440\u0456\u0439 \u0456 \u0421\u0435\u0440\u0433\u0456\u0439");
      const now = Date.now();
      const pid = "x" + now;
      const x = { date, amount, note: String(a.note || "").trim(), updatedAt: now, ...await who(c), site: "", kind: "\u0412\u0437\u0430\u0454\u043C\u043E\u0437\u0430\u043B\u0456\u043A", worker: "", pair: pid, xfrom: a.from_owner_id, xto: a.to_owner_id, createdAt: now };
      const outId = await addDoc(c, b, "fin", { ...x, type: "out", owner: a.from_owner_id });
      const inId = await addDoc(c, b, "fin", { ...x, type: "in", owner: a.to_owner_id });
      return { ok: true, ids: [outId, inId], base: b, amount };
    }, "run")
  },
  {
    name: "oblik_edit_fin",
    description: "\u0412\u0438\u043F\u0440\u0430\u0432\u0438\u0442\u0438 \u0444\u0456\u043D\u0430\u043D\u0441\u043E\u0432\u0438\u0439 \u0437\u0430\u043F\u0438\u0441 (\u0441\u0443\u043C\u0430, \u0434\u0430\u0442\u0430, \u043F\u0440\u0438\u043C\u0456\u0442\u043A\u0430, \u043E\u0431'\u0454\u043A\u0442, \u043B\u044E\u0434\u0438\u043D\u0430, \u0432\u043B\u0430\u0441\u043D\u0438\u043A, \u0441\u0442\u0430\u0442\u0442\u044F, \u043F\u0430\u0440\u0442\u043D\u0435\u0440). \u0414\u043B\u044F \u043F\u0440\u0438\u0445\u043E\u0434\u0443 \u0437 \u043F\u043E\u0434\u0430\u0442\u043A\u043E\u043C \u043F\u043E\u0434\u0430\u0442\u043E\u043A \u043F\u0435\u0440\u0435\u0440\u0430\u0445\u0443\u0454\u0442\u044C\u0441\u044F; \u0434\u043B\u044F \u0432\u0437\u0430\u0454\u043C\u043E\u0437\u0430\u043B\u0456\u043A\u0443 \u0437\u043C\u0456\u043D\u044E\u044E\u0442\u044C\u0441\u044F \u043E\u0431\u0438\u0434\u0432\u0456 \u0447\u0430\u0441\u0442\u0438\u043D\u0438. \u0421\u043F\u0435\u0440\u0448\u0443 \u0437\u043D\u0430\u0439\u0434\u0456\u0442\u044C \u0437\u0430\u043F\u0438\u0441 \u0447\u0435\u0440\u0435\u0437 oblik_list_fin \u0456 \u043F\u043E\u043A\u0430\u0436\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443, \u0449\u043E \u0441\u0430\u043C\u0435 \u0437\u043C\u0456\u043D\u0438\u0442\u044C\u0441\u044F.",
    write: true,
    inputSchema: { type: "object", required: ["fin_id"], properties: {
      fin_id: { type: "string" },
      amount: { type: "number" },
      date: { type: "string" },
      note: { type: "string" },
      site_id: { type: "string" },
      worker_id: { type: "string" },
      owner_id: { type: "string" },
      kind: { type: "string", enum: KINDS },
      partner_id: { type: "string" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const cn = col(c, "fin", b);
      const f = await c.fs.get(cn, a.fin_id);
      if (!f) throw new Error("\u0417\u0430\u043F\u0438\u0441 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      if (f.taxOf) throw new Error("\u0426\u0435 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u043D\u0438\u0439 \u043F\u043E\u0434\u0430\u0442\u043E\u043A \u2014 \u0437\u043C\u0456\u043D\u0456\u0442\u044C \u0441\u0430\u043C \u043F\u0440\u0438\u0445\u0456\u0434");
      const up = {};
      if (a.amount !== void 0) {
        const v = +a.amount;
        if (!v || Math.abs(v) > 1e8) throw new Error("\u041D\u0435\u0432\u0456\u0440\u043D\u0430 \u0441\u0443\u043C\u0430");
        if (v < 0 && f.type !== "accrual") throw new Error("\u041C\u0456\u043D\u0443\u0441\u043E\u0432\u0430 \u0441\u0443\u043C\u0430 \u2014 \u043B\u0438\u0448\u0435 \u0434\u043B\u044F \u043D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F");
        up.amount = r2(v);
      }
      if (a.date !== void 0) up.date = dateOr(a.date);
      if (a.note !== void 0) up.note = String(a.note).trim();
      if (a.site_id !== void 0) {
        if (a.site_id) await needSite(c, b, a.site_id);
        up.site = a.site_id;
      }
      if (a.worker_id !== void 0) {
        if (a.worker_id) await needPerson(c, a.worker_id, "worker");
        up.worker = a.worker_id;
      }
      if (a.owner_id !== void 0) {
        if (f.type === "accrual") throw new Error("\u0423 \u043D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F \u043D\u0435\u043C\u0430\u0454 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430");
        await needPerson(c, a.owner_id, "owner");
        up.owner = a.owner_id;
      }
      if (a.kind !== void 0) {
        if (f.type !== "out") throw new Error("\u0421\u0442\u0430\u0442\u0442\u044F \u2014 \u043B\u0438\u0448\u0435 \u0434\u043B\u044F \u0432\u0438\u043F\u043B\u0430\u0442/\u0432\u0438\u0442\u0440\u0430\u0442");
        up.kind = a.kind;
      }
      if (a.partner_id !== void 0) up.partner = a.partner_id;
      if (!Object.keys(up).length) throw new Error("\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F");
      Object.assign(up, { updatedAt: Date.now() });
      await updDoc(c, b, "fin", f.id, up, f);
      const res = { ok: true, id: f.id };
      if (f.pair) {
        const pp = (await c.fs.query(cn, [["pair", "EQUAL", f.pair]], 5)).filter((x) => x.id !== f.id);
        for (const x of pp) {
          const u = { updatedAt: up.updatedAt };
          for (const k of ["amount", "date", "note"]) if (k in up) u[k] = up[k];
          await updDoc(c, b, "fin", x.id, u, x);
          res.pair_updated = x.id;
        }
      }
      const tx = f.type === "in" ? await c.fs.get(cn, f.id + "_tax") : null;
      if (tx) {
        const amt = up.amount ?? f.amount, rate = +tx.taxRate || 0;
        const u = { updatedAt: up.updatedAt, date: up.date ?? f.date, site: up.site ?? f.site, owner: up.owner ?? f.owner };
        if (rate) {
          u.amount = Math.round(amt * rate) / 100;
          u.note = `\u0404\u041F ${rate}% \u0432\u0456\u0434 ${amt} \u0433\u0440\u043D`;
        }
        await updDoc(c, b, "fin", tx.id, u, tx);
        res.tax_updated = u.amount;
      }
      return res;
    }, "run")
  },
  {
    name: "oblik_delete_fin",
    description: "\u0412\u0438\u0434\u0430\u043B\u0438\u0442\u0438 \u0444\u0456\u043D\u0430\u043D\u0441\u043E\u0432\u0438\u0439 \u0437\u0430\u043F\u0438\u0441 (\u0440\u0430\u0437\u043E\u043C \u0437 \u0434\u0440\u0443\u0433\u043E\u044E \u0447\u0430\u0441\u0442\u0438\u043D\u043E\u044E \u0432\u0437\u0430\u0454\u043C\u043E\u0437\u0430\u043B\u0456\u043A\u0443 \u0439 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u043D\u0438\u043C \u043F\u043E\u0434\u0430\u0442\u043A\u043E\u043C). \u041D\u0435\u0437\u0432\u043E\u0440\u043E\u0442\u043D\u043E: \u043F\u0435\u0440\u0435\u0434 \u0432\u0438\u043A\u043B\u0438\u043A\u043E\u043C \u043F\u043E\u043A\u0430\u0436\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u0437\u0430\u043F\u0438\u0441 (\u0434\u0430\u0442\u0430, \u0441\u0443\u043C\u0430, \u043A\u043E\u043C\u0443) \u0456 \u043E\u0442\u0440\u0438\u043C\u0430\u0439\u0442\u0435 \u0439\u043E\u0433\u043E \xAB\u0442\u0430\u043A\xBB.",
    write: true,
    inputSchema: { type: "object", required: ["fin_id"], properties: { fin_id: { type: "string" }, base: baseProp } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const cn = col(c, "fin", b);
      const f = await c.fs.get(cn, a.fin_id);
      if (!f) throw new Error("\u0417\u0430\u043F\u0438\u0441 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      if (f.taxOf) throw new Error("\u0426\u0435 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u043D\u0438\u0439 \u043F\u043E\u0434\u0430\u0442\u043E\u043A \u2014 \u0432\u0438\u0434\u0430\u043B\u0456\u0442\u044C \u0441\u0430\u043C \u043F\u0440\u0438\u0445\u0456\u0434 \u0430\u0431\u043E \u0437\u043C\u0456\u043D\u0456\u0442\u044C \u0439\u043E\u0433\u043E");
      const list4 = [f];
      if (f.pair) list4.push(...(await c.fs.query(cn, [["pair", "EQUAL", f.pair]], 5)).filter((x) => x.id !== f.id));
      const tx = await c.fs.get(cn, f.id + "_tax");
      const now = Date.now();
      const del = col(c, "del", b);
      if (tx) {
        await delDoc(c, b, "fin", tx.id, tx);
        await c.fs.set(del, tx.id, { at: now, fromSheet: false, amount: tx.amount, date: tx.date || "" });
      }
      for (const x of list4) {
        await delDoc(c, b, "fin", x.id, x);
        await c.fs.set(del, x.id, { at: now, fromSheet: (+x.createdAt || 0) < 1e12, amount: x.amount, date: x.date || "" });
      }
      return { ok: true, deleted: list4.map((x) => x.id).concat(tx ? [tx.id] : []) };
    }, "run")
  },
  {
    name: "oblik_edit_task",
    description: "\u0417\u043C\u0456\u043D\u0438\u0442\u0438 \u0441\u043F\u0440\u0430\u0432\u0443: \u043D\u0430\u0437\u0432\u0443, \u0434\u0430\u0442\u0443, \u0447\u0430\u0441, \u043E\u0431'\u0454\u043A\u0442, \u0432\u0438\u043A\u043E\u043D\u0430\u0432\u0446\u044F. \u041F\u043E\u0440\u043E\u0436\u043D\u0456\u0439 \u0440\u044F\u0434\u043E\u043A \u043F\u0440\u0438\u0431\u0438\u0440\u0430\u0454 \u043F\u043E\u043B\u0435.",
    write: true,
    inputSchema: { type: "object", required: ["task_id"], properties: {
      task_id: { type: "string" },
      title: { type: "string" },
      date: { type: "string" },
      time_from: { type: "string" },
      time_to: { type: "string" },
      site_id: { type: "string" },
      who_person_id: { type: "string" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const cn = col(c, "tasks", b);
      const t = await c.fs.get(cn, a.task_id);
      if (!t || !visible(t, c)) throw new Error("\u0421\u043F\u0440\u0430\u0432\u0443 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      const up = {};
      if (a.title !== void 0) {
        if (!String(a.title).trim()) throw new Error("\u041D\u0430\u0437\u0432\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435 \u0431\u0443\u0442\u0438 \u043F\u043E\u0440\u043E\u0436\u043D\u044C\u043E\u044E");
        up.title = String(a.title).trim().slice(0, 2e3);
      }
      if (a.date !== void 0) {
        if (!isDate(a.date)) throw new Error("\u0414\u0430\u0442\u0430 YYYY-MM-DD");
        up.date = a.date;
      }
      if (a.time_from !== void 0) {
        if (!isTime(a.time_from)) throw new Error("\u0427\u0430\u0441 HH:MM");
        up.from = a.time_from;
      }
      if (a.time_to !== void 0) {
        if (!isTime(a.time_to)) throw new Error("\u0427\u0430\u0441 HH:MM");
        up.to = a.time_to;
      }
      if (a.site_id !== void 0) {
        if (a.site_id) await needSite(c, b, a.site_id);
        up.site = a.site_id;
      }
      if (a.who_person_id !== void 0) {
        if (a.who_person_id) await needPerson(c, a.who_person_id);
        up.who = a.who_person_id;
      }
      if (!Object.keys(up).length) throw new Error("\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F");
      up.updatedAt = Date.now();
      await c.fs.update(cn, t.id, up);
      await audit(c, b, "edit_task", t.id, up);
      return { ok: true, id: t.id, note: (t.tools || t.mats) && "site" in up ? "\u0423 \u0441\u043F\u0440\u0430\u0432\u0456 \u0454 \u0456\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442/\u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 \u2014 \u0441\u043F\u0438\u0441\u043E\u043A \xAB\u041F\u043E\u0442\u0440\u0456\u0431\u043D\u043E\xBB \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043E\u043A \u043E\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u0430\u043C, \u043A\u043E\u043B\u0438 \u0432\u0456\u0434\u043A\u0440\u0438\u044E\u0442\u044C \u0441\u043F\u0440\u0430\u0432\u0443." : void 0 };
    }, "run")
  },
  {
    name: "oblik_delete_task",
    description: "\u0412\u0438\u0434\u0430\u043B\u0438\u0442\u0438 \u0441\u043F\u0440\u0430\u0432\u0443. \u041D\u0435\u0437\u0432\u043E\u0440\u043E\u0442\u043D\u043E: \u0441\u043F\u0435\u0440\u0448\u0443 \u043D\u0430\u0437\u0432\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u0441\u043F\u0440\u0430\u0432\u0443 (\u0434\u0430\u0442\u0430, \u043D\u0430\u0437\u0432\u0430) \u0456 \u043E\u0442\u0440\u0438\u043C\u0430\u0439\u0442\u0435 \xAB\u0442\u0430\u043A\xBB. \u042F\u043A\u0449\u043E \u0441\u043F\u0440\u0430\u0432\u0443 \u043F\u0440\u043E\u0441\u0442\u043E \u0437\u0440\u043E\u0431\u043B\u0435\u043D\u043E \u2014 \u043A\u0440\u0430\u0449\u0435 oblik_set_task_done.",
    write: true,
    inputSchema: { type: "object", required: ["task_id"], properties: { task_id: { type: "string" }, base: baseProp } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const cn = col(c, "tasks", b);
      const t = await c.fs.get(cn, a.task_id);
      if (!t || !visible(t, c)) throw new Error("\u0421\u043F\u0440\u0430\u0432\u0443 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      await c.fs.delete(cn, t.id);
      await audit(c, b, "delete_task", t.id, t);
      if ((t.tools || t.mats) && t.site) {
        const sc = col(c, "sites", b);
        const s = await c.fs.get(sc, t.site);
        if (s && (s.needs || []).some((n) => n.tid === t.id && !n.done)) await updDoc(c, b, "sites", s.id, { needs: (s.needs || []).filter((n) => n.tid !== t.id || n.done) }, s);
      }
      return { ok: true };
    }, "run")
  },
  {
    name: "oblik_edit_site",
    description: "\u0417\u043C\u0456\u043D\u0438\u0442\u0438 \u043A\u0430\u0440\u0442\u043A\u0443 \u043E\u0431'\u0454\u043A\u0442\u0430 \u0447\u0438 \u0441\u043A\u043B\u0430\u0434\u0443: \u043D\u0430\u0437\u0432\u0430, \u0430\u0434\u0440\u0435\u0441\u0430/\u043F\u0440\u0438\u043C\u0456\u0442\u043A\u0430, \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A, \u0442\u0435\u043B\u0435\u0444\u043E\u043D \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430, \u0441\u0443\u043C\u0430 \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u0443, \u0442\u0435\u0441\u0442\u043E\u0432\u0438\u0439; \u043C\u0456\u0441\u0446\u0435 \u043D\u0430 \u043A\u0430\u0440\u0442\u0456 (lat/lon \u0430\u0431\u043E maps_link \u2014 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F Google Maps \u0447\u0438 \xAB49.58, 34.55\xBB) \u0456 \u043C\u0435\u0436\u0456 radius_m (50\u2013500 \u043C, 0 \u2014 \u0430\u0432\u0442\u043E), clear_place \u2014 \u043F\u0440\u0438\u0431\u0440\u0430\u0442\u0438 \u043C\u0456\u0441\u0446\u0435. \u0417\u0430 \u043C\u0456\u0441\u0446\u0435\u043C \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043E\u043A \u0456 \u0431\u043E\u0442 \u0432\u043F\u0456\u0437\u043D\u0430\u044E\u0442\u044C, \u0449\u043E \u0432\u043B\u0430\u0441\u043D\u0438\u043A \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456. active: false \u2014 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0432 \u0430\u0440\u0445\u0456\u0432 \u0431\u0435\u0437 \u043F\u043E\u0434\u0456\u043B\u0443 \u043F\u0440\u0438\u0431\u0443\u0442\u043A\u0443; \u0449\u043E\u0431 \u0437\u0430\u043A\u0440\u0438\u0442\u0438 \u0437 \u043F\u043E\u0434\u0456\u043B\u043E\u043C \u043F\u0440\u0438\u0431\u0443\u0442\u043A\u0443, \u0432\u0438\u043A\u043E\u0440\u0438\u0441\u0442\u0430\u0439\u0442\u0435 oblik_add_income \u0437 close_site \u0430\u0431\u043E split: true.",
    write: true,
    inputSchema: { type: "object", required: ["site_id"], properties: {
      site_id: { type: "string" },
      name: { type: "string" },
      note: { type: "string" },
      customer: { type: "string" },
      customer_phone: { type: "string" },
      contract: { type: "number" },
      active: { type: "boolean" },
      split: { type: "boolean" },
      test: { type: "boolean" },
      lat: { type: "number" },
      lon: { type: "number" },
      maps_link: { type: "string" },
      radius_m: { type: "number" },
      clear_place: { type: "boolean" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const s = await needSite(c, b, a.site_id);
      const up = {};
      const place = placeArg(a, s.geo);
      if (place !== void 0) up.geo = place;
      if (a.name !== void 0) {
        const n = String(a.name).trim();
        if (!n) throw new Error("\u041D\u0430\u0437\u0432\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435 \u0431\u0443\u0442\u0438 \u043F\u043E\u0440\u043E\u0436\u043D\u044C\u043E\u044E");
        up.name = n;
      }
      for (const [k, f] of [["note", "note"], ["customer", "customer"], ["customer_phone", "custPhone"]]) if (a[k] !== void 0) up[f] = String(a[k]).trim();
      if (a.contract !== void 0) up.contract = +a.contract || 0;
      for (const k of ["active", "split", "test"]) if (a[k] !== void 0) up[k] = !!a[k];
      if (!Object.keys(up).length) throw new Error("\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F");
      up.updatedAt = Date.now();
      await updDoc(c, b, "sites", s.id, up, s);
      if (up.geo !== void 0) {
        try {
          await c.env.OAUTH_KV?.delete("geo:sites:v1:" + b);
        } catch (_) {
        }
      }
      return { ok: true, id: s.id, ...up.geo !== void 0 ? { place: up.geo } : {} };
    }, "run")
  },
  {
    name: "oblik_add_needs",
    description: "\u0414\u043E\u0434\u0430\u0442\u0438 \u0432 \xAB\u041F\u043E\u0442\u0440\u0456\u0431\u043D\u043E\xBB \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442, \u0449\u043E \u043F\u0440\u0438\u0432\u0435\u0437\u0442\u0438: \u0456\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442 (kind tool) \u0430\u0431\u043E \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 (kind material) \u0437 \u043A\u0456\u043B\u044C\u043A\u0456\u0441\u0442\u044E.",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "items"], properties: {
      site_id: { type: "string" },
      base: baseProp,
      items: { type: "array", items: { type: "object", required: ["name"], properties: { name: { type: "string" }, qty: { type: "number" }, unit: { type: "string" }, kind: { type: "string", enum: ["tool", "material"] } } } }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const s = await needSite(c, b, a.site_id);
      if (!Array.isArray(a.items) || !a.items.length || a.items.length > 100) throw new Error("\u041F\u0435\u0440\u0435\u0434\u0430\u0439\u0442\u0435 \u0432\u0456\u0434 1 \u0434\u043E 100 \u043F\u043E\u0437\u0438\u0446\u0456\u0439");
      const add = a.items.map((r) => {
        const name = String(r.name || "").trim().slice(0, 200);
        if (!name) throw new Error("\u041F\u043E\u0440\u043E\u0436\u043D\u044F \u043D\u0430\u0437\u0432\u0430 \u043F\u043E\u0437\u0438\u0446\u0456\u0457");
        return r.kind === "material" ? { name, qty: +r.qty || 1, unit: String(r.unit || "\u0448\u0442").trim(), kind: "material", byClaude: true } : { name, qty: +r.qty || 1, kind: "tool", byClaude: true };
      });
      const needs = [...s.needs || [], ...add];
      await updDoc(c, b, "sites", s.id, { needs, updatedAt: Date.now() }, s);
      return { ok: true, added: add.length };
    }, "run")
  },
  {
    name: "oblik_set_need",
    description: "\u041F\u043E\u0437\u043D\u0430\u0447\u0438\u0442\u0438 \u043F\u043E\u0437\u0438\u0446\u0456\u044E \u0437 \xAB\u041F\u043E\u0442\u0440\u0456\u0431\u043D\u043E\xBB \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456: done \u2014 \u043F\u0440\u0438\u0432\u0435\u0437\u043B\u0438, ordered \u2014 \u0437\u0430\u043C\u043E\u0432\u043B\u0435\u043D\u043E; \u0430\u0431\u043E remove \u2014 \u043F\u0440\u0438\u0431\u0440\u0430\u0442\u0438 \u0437\u0456 \u0441\u043F\u0438\u0441\u043A\u0443. \u041F\u043E\u0437\u0438\u0446\u0456\u044E \u0448\u0443\u043A\u0430\u0454 \u0437\u0430 \u043D\u0430\u0437\u0432\u043E\u044E (\u0447\u0430\u0441\u0442\u0438\u043D\u0430 \u043D\u0430\u0437\u0432\u0438, \u0431\u0435\u0437 \u0440\u0435\u0433\u0456\u0441\u0442\u0440\u0443); \u044F\u043A\u0449\u043E \u0437\u0431\u0456\u0433\u0456\u0432 \u043A\u0456\u043B\u044C\u043A\u0430 \u2014 \u043F\u043E\u0432\u0435\u0440\u043D\u0435 \u0457\u0445 \u0434\u043B\u044F \u0443\u0442\u043E\u0447\u043D\u0435\u043D\u043D\u044F.",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "name"], properties: { site_id: { type: "string" }, name: { type: "string" }, done: { type: "boolean" }, ordered: { type: "boolean" }, remove: { type: "boolean" }, base: baseProp } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const b = one(c, a.base);
      const s = await needSite(c, b, a.site_id);
      const q = String(a.name || "").toLowerCase().trim();
      if (!q) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C \u043D\u0430\u0437\u0432\u0443 \u043F\u043E\u0437\u0438\u0446\u0456\u0457");
      const l = (s.needs || []).map((n2) => ({ ...n2 }));
      let hits = l.map((n2, i2) => [n2, i2]).filter(([n2]) => String(n2.name || "").toLowerCase() === q);
      if (!hits.length) hits = l.map((n2, i2) => [n2, i2]).filter(([n2]) => String(n2.name || "").toLowerCase().includes(q));
      if (!hits.length) throw new Error("\u0422\u0430\u043A\u043E\u0457 \u043F\u043E\u0437\u0438\u0446\u0456\u0457 \u043D\u0435\u043C\u0430\u0454 \u0432 \xAB\u041F\u043E\u0442\u0440\u0456\u0431\u043D\u043E\xBB");
      if (hits.length > 1) return { ok: false, many: hits.map(([n2]) => ({ name: n2.name, qty: n2.qty, done: !!n2.done, ordered: !!n2.ordered })) };
      const [n, i] = hits[0];
      let needs = l;
      if (a.remove) needs = l.filter((_, k) => k !== i);
      else {
        if (a.done !== void 0) {
          n.done = !!a.done;
          if (n.done) n.got = n.got || n.qty;
        }
        if (a.ordered !== void 0) n.ordered = !!a.ordered;
        needs[i] = n;
      }
      await updDoc(c, b, "sites", s.id, { needs, updatedAt: Date.now() }, s);
      return { ok: true, item: n.name };
    }, "run")
  },
  {
    name: "oblik_save_person",
    description: "\u0414\u043E\u0434\u0430\u0442\u0438 \u043D\u043E\u0432\u043E\u0433\u043E \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0430/\u0431\u0440\u0438\u0433\u0430\u0434\u0443 \u0430\u0431\u043E \u0437\u043C\u0456\u043D\u0438\u0442\u0438 \u043A\u0430\u0440\u0442\u043A\u0443 \u043B\u044E\u0434\u0438\u043D\u0438 (\u0431\u0435\u0437 person_id \u2014 \u043D\u043E\u0432\u0430). \u041F\u043E\u043B\u044F: \u0456\u043C'\u044F, \u0442\u0435\u043B\u0435\u0444\u043E\u043D, \u0431\u0440\u0438\u0433\u0430\u0434\u0430 (crew + members \u2014 id \u0443\u0447\u0430\u0441\u043D\u0438\u043A\u0456\u0432), \u043F\u0456\u0434\u0441\u043E\u0431\u043D\u0438\u043A (helper \u2014 \u0440\u043E\u0437\u0440\u0430\u0445\u0443\u043D\u043E\u043A \u043E\u0434\u0440\u0430\u0437\u0443, \u0431\u0435\u0437 \u0431\u043E\u0440\u0433\u0456\u0432), \u0442\u0435\u0441\u0442\u043E\u0432\u0430 \u043B\u044E\u0434\u0438\u043D\u0430 (test), \u0430\u043A\u0442\u0438\u0432\u043D\u0438\u0439. \u0412\u043B\u0430\u0441\u043D\u0438\u043A\u0456\u0432 \u0442\u0443\u0442 \u043D\u0435 \u0441\u0442\u0432\u043E\u0440\u044E\u044E\u0442\u044C; \u0443 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430 \u043C\u043E\u0436\u043D\u0430 \u0437\u043C\u0456\u043D\u0438\u0442\u0438 \u0442\u0435\u043B\u0435\u0444\u043E\u043D, \u043F\u0440\u0438\u043C\u0456\u0442\u043A\u0443 \u0456 \u043F\u043E\u0448\u0442\u0443 (email \u2014 \u0437 \u043D\u0435\u0457 \u0431\u043E\u0442 \u0444\u0456\u0440\u043C\u0438 \u0432\u043F\u0456\u0437\u043D\u0430\u0454 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430; \u043B\u0438\u0448\u0435 \u044F\u043A\u0449\u043E \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447 \u0441\u0430\u043C \u0457\u0457 \u043D\u0430\u0437\u0432\u0430\u0432).",
    write: true,
    inputSchema: { type: "object", properties: {
      person_id: { type: "string" },
      name: { type: "string" },
      phone: { type: "string" },
      crew: { type: "boolean" },
      members: { type: "array", items: { type: "string" } },
      helper: { type: "boolean" },
      test: { type: "boolean" },
      active: { type: "boolean" },
      note: { type: "string" },
      email: { type: "string", description: "\u043B\u0438\u0448\u0435 \u0434\u043B\u044F \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const up = {};
      if (a.email !== void 0) {
        const e = String(a.email).trim().toLowerCase();
        if (!/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(e)) throw new Error("\u041F\u043E\u0448\u0442\u0430 \u0443 \u0444\u043E\u0440\u043C\u0430\u0442\u0456 name@example.com");
        up.email = e;
      }
      if (a.name !== void 0) {
        const n = String(a.name).trim();
        if (!n) throw new Error("\u0406\u043C'\u044F \u043D\u0435 \u043C\u043E\u0436\u0435 \u0431\u0443\u0442\u0438 \u043F\u043E\u0440\u043E\u0436\u043D\u0456\u043C");
        up.name = n;
      }
      if (a.phone !== void 0) up.phone = String(a.phone).trim();
      if (a.note !== void 0) up.note = String(a.note).trim();
      for (const k of ["crew", "helper", "test", "active"]) if (a[k] !== void 0) up[k] = !!a[k];
      if (up.crew) up.helper = false;
      if (a.members !== void 0) {
        if (!Array.isArray(a.members)) throw new Error("members \u2014 \u0441\u043F\u0438\u0441\u043E\u043A id");
        for (const m of a.members) await needPerson(c, m, "worker");
        up.members = a.members;
      }
      if (!a.person_id) {
        if (!up.name) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C \u0456\u043C'\u044F");
        const dup = (await c.fs.all("people")).find((p2) => String(p2.name || "").trim().toLowerCase() === up.name.toLowerCase());
        if (dup) throw new Error(`\xAB${dup.name}\xBB \u0443\u0436\u0435 \u0454 (id ${dup.id}) \u2014 \u0437\u043C\u0456\u043D\u0456\u0442\u044C \u0446\u044E \u043A\u0430\u0440\u0442\u043A\u0443 \u0447\u0435\u0440\u0435\u0437 person_id`);
        const d = { name: up.name, phone: up.phone || "", role: "worker", since: todayKyiv(), phones: [], crew: !!up.crew, helper: !!up.helper, test: !!up.test, members: up.members || [], active: up.active !== false, ...up.note ? { note: up.note } : {}, ...await who(c), createdAt: Date.now() };
        return { ok: true, id: await addDoc(c, "trio", "people", d) };
      }
      const p = await needPerson(c, a.person_id);
      if (p.role === "owner" && Object.keys(up).some((k) => !["phone", "note", "email"].includes(k))) throw new Error("\u0423 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430 \u0442\u0443\u0442 \u043C\u043E\u0436\u043D\u0430 \u0437\u043C\u0456\u043D\u0438\u0442\u0438 \u043B\u0438\u0448\u0435 \u0442\u0435\u043B\u0435\u0444\u043E\u043D, \u043F\u0440\u0438\u043C\u0456\u0442\u043A\u0443 \u0456 \u043F\u043E\u0448\u0442\u0443");
      if (up.email !== void 0) {
        if (p.role !== "owner") throw new Error("\u041F\u043E\u0448\u0442\u0443 \u0442\u0443\u0442 \u043C\u043E\u0436\u043D\u0430 \u0432\u043A\u0430\u0437\u0430\u0442\u0438 \u043B\u0438\u0448\u0435 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0443");
        if (!c.props.duo) throw new Error("\u041F\u043E\u0448\u0442\u0443 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0430 \u043C\u043E\u0436\u0435 \u0437\u043C\u0456\u043D\u0438\u0442\u0438 \u043B\u0438\u0448\u0435 \u0432\u043B\u0430\u0441\u043D\u0438\u043A \u043E\u0431\u0449\u0430\u043A\u0443");
        const taken = (await c.fs.all("people")).find((o) => o.id !== p.id && String(o.email || "").toLowerCase().split(/[\s,;]+/).includes(up.email));
        if (taken) throw new Error(`\u0426\u044F \u043F\u043E\u0448\u0442\u0430 \u0432\u0436\u0435 \u0432 \u043A\u0430\u0440\u0442\u0446\u0456 \xAB${taken.name}\xBB`);
      }
      if (!Object.keys(up).length) throw new Error("\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F");
      up.updatedAt = Date.now();
      await updDoc(c, "trio", "people", p.id, up, p);
      return { ok: true, id: p.id };
    }, "run")
  },
  {
    name: "oblik_save_partner",
    description: "\u0414\u043E\u0434\u0430\u0442\u0438 \u0430\u0431\u043E \u0437\u043C\u0456\u043D\u0438\u0442\u0438 \u043F\u0430\u0440\u0442\u043D\u0435\u0440\u0430 (\u0431\u0435\u0437 partner_id \u2014 \u043D\u043E\u0432\u0438\u0439): \u0441\u0443\u0431\u043F\u0456\u0434\u0440\u044F\u0434\u043D\u0438\u043A (sub), \u043C\u0430\u0433\u0430\u0437\u0438\u043D/\u0431\u0430\u0437\u0430 (shop), \u043F\u043E\u0441\u043B\u0443\u0433\u0438 \u0439 \u0442\u0435\u0445\u043D\u0456\u043A\u0430 (svc), \u0456\u043D\u0448\u0435 (oth). \u041A\u043E\u043D\u0442\u0430\u043A\u0442\u0438 \u2014 \u0441\u043F\u0438\u0441\u043E\u043A {name, tel}.",
    write: true,
    inputSchema: { type: "object", properties: {
      partner_id: { type: "string" },
      name: { type: "string" },
      type: { type: "string", enum: ["sub", "shop", "svc", "oth"] },
      tags: { type: "array", items: { type: "string" } },
      contacts: { type: "array", items: { type: "object", properties: { name: { type: "string" }, tel: { type: "string" } } } },
      address: { type: "string" },
      link: { type: "string" },
      note: { type: "string" },
      fav: { type: "boolean" },
      active: { type: "boolean" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const up = {};
      if (a.name !== void 0) {
        const n = String(a.name).trim();
        if (!n) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C \u043D\u0430\u0437\u0432\u0443");
        up.name = n;
      }
      if (a.type !== void 0) up.type = a.type;
      if (a.tags !== void 0) up.tags = (a.tags || []).map((x) => String(x).trim()).filter(Boolean);
      if (a.contacts !== void 0) {
        const cs = (a.contacts || []).map((x) => ({ name: String(x.name || "").trim(), tel: String(x.tel || "").trim() })).filter((x) => x.name || x.tel);
        Object.assign(up, { contacts: cs, contact: cs.find((x) => x.name)?.name || "", phone: cs.map((x) => x.tel).filter(Boolean).join(", ") });
      }
      for (const k of ["address", "link", "note"]) if (a[k] !== void 0) up[k] = String(a[k]).trim();
      for (const k of ["fav", "active"]) if (a[k] !== void 0) up[k] = !!a[k];
      up.updatedAt = Date.now();
      if (!a.partner_id) {
        if (!up.name) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C \u043D\u0430\u0437\u0432\u0443");
        const dup = (await c.fs.all("partners")).find((p2) => String(p2.name || "").trim().toLowerCase() === up.name.toLowerCase());
        if (dup) throw new Error(`\xAB${dup.name}\xBB \u0443\u0436\u0435 \u0454 (id ${dup.id})`);
        const d = { type: "oth", tags: [], contacts: [], contact: "", phone: "", address: "", link: "", note: "", fav: false, active: true, ...up, createdAt: Date.now(), by: "claude", viaClaude: true };
        const id = await c.fs.add("partners", d);
        await audit(c, "trio", "add partner", id, d);
        return { ok: true, id };
      }
      const p = await c.fs.get("partners", a.partner_id);
      if (!p) throw new Error("\u041F\u0430\u0440\u0442\u043D\u0435\u0440\u0430 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E");
      await c.fs.update("partners", p.id, up);
      await audit(c, "trio", "update partner", p.id, up);
      return { ok: true, id: p.id };
    }, "run")
  },
  {
    name: "oblik_find_tools",
    description: "\u0417\u043D\u0430\u0439\u0442\u0438 \u0456\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442 \u0437\u0430 \u043D\u0430\u0437\u0432\u043E\u044E, \u043C\u0430\u0440\u043A\u043E\u044E \u0447\u0438 \u0456\u043D\u0432\u0435\u043D\u0442\u0430\u0440\u043D\u0438\u043C \u043D\u043E\u043C\u0435\u0440\u043E\u043C; \u043C\u043E\u0436\u043D\u0430 \u043B\u0438\u0448\u0435 \u0432 \u043B\u044E\u0434\u0438\u043D\u0438 (holder_id) \u0430\u0431\u043E \u043D\u0430 \u043E\u0431'\u0454\u043A\u0442\u0456 (site_id). \u041F\u043E\u0432\u0435\u0440\u0442\u0430\u0454 id, \u043A\u0456\u043B\u044C\u043A\u0456\u0441\u0442\u044C, \u0443 \u043A\u043E\u0433\u043E \u0439 \u0434\u0435.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, holder_id: { type: "string" }, site_id: { type: "string" }, limit: { type: "number", default: 50 } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const { sites, people } = await names(c);
      const q = String(a.query || "").toLowerCase();
      const w = a.holder_id ? [["holder", "EQUAL", a.holder_id]] : a.site_id ? [["site", "EQUAL", a.site_id]] : [];
      return (w.length ? await c.fs.query("tools", w, 5e3) : await c.fs.all("tools")).filter((t) => !q || `${t.name} ${t.brand || ""} ${t.model || ""} ${t.inv || ""}`.toLowerCase().includes(q)).slice(0, Math.min(300, +a.limit || 50)).map((t) => ({
        id: t.id,
        name: t.name,
        brand: t.brand || "",
        inv: t.inv || "",
        qty: Math.max(1, +t.qty || 1),
        status: t.status || "ok",
        holder: t.holder ? people.get(t.holder) || t.holder : "",
        site: t.site ? sites.get(t.site) || "\u{1F91D}" : ""
      }));
    }, "run")
  },
  {
    name: "oblik_move_tool",
    description: "\u041F\u0435\u0440\u0435\u0434\u0430\u0442\u0438 \u0456\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442: \u043A\u043E\u043C\u0443 (to_person_id \u2014 \u0445\u0442\u043E \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0430\u0454) \u0456 \u043D\u0430 \u044F\u043A\u0438\u0439 \u043E\u0431'\u0454\u043A\u0442 (to_site_id, \u043C\u043E\u0436\u043D\u0430 \u0431\u0435\u0437 \u043E\u0431'\u0454\u043A\u0442\u0430). qty \u2014 \u0441\u043A\u0456\u043B\u044C\u043A\u0438 \u0448\u0442\u0443\u043A (\u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C \u0443\u0441\u0456). \u0417\u0430\u043F\u0438\u0441 \u043F\u043E\u0442\u0440\u0430\u043F\u0438\u0442\u044C \u0432 \u0456\u0441\u0442\u043E\u0440\u0456\u044E \u043F\u0435\u0440\u0435\u043C\u0456\u0449\u0435\u043D\u044C.",
    write: true,
    inputSchema: { type: "object", required: ["tool_id"], properties: { tool_id: { type: "string" }, to_person_id: { type: "string" }, to_site_id: { type: "string" }, qty: { type: "number" }, note: { type: "string" } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const t = await c.fs.get("tools", a.tool_id);
      if (!t) throw new Error("\u0406\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E");
      const holder = a.to_person_id || t.holder || "";
      if (a.to_person_id) await needPerson(c, a.to_person_id);
      let siteId = a.to_site_id === void 0 ? t.site || "" : a.to_site_id;
      let destDuo = false;
      if (a.to_site_id) {
        let found = false;
        for (const b of bases(c)) if (await c.fs.get(col(c, "sites", b), a.to_site_id)) {
          found = true;
          if (b === "duo" && !await c.fs.get("sites", a.to_site_id)) destDuo = true;
        }
        if (!found) throw new Error("\u041E\u0431'\u0454\u043A\u0442 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E");
      }
      const srcDuo = !!t.site && !await c.fs.get("sites", t.site);
      const all = Math.max(1, +t.qty || 1);
      const qty = Math.min(Math.max(1, Math.floor(+a.qty || all)), all);
      const now = Date.now();
      const namesM = {};
      for (const pid of [t.holder, holder]) if (pid) {
        const p = await c.fs.get("people", pid);
        if (p) namesM[pid] = p.name;
      }
      for (const sid of [t.site, siteId]) if (sid) {
        const s = await c.fs.get("sites", sid);
        if (s) namesM[sid] = s.name;
      }
      let note = String(a.note || "").trim();
      if (srcDuo || destDuo) note = "\u{1F91D}";
      let toolRef = t.id;
      if (qty >= all) await updDoc(c, "trio", "tools", t.id, { holder, site: siteId || "", updatedAt: now, movedAt: now, checkMiss: false }, t);
      else {
        await updDoc(c, "trio", "tools", t.id, { qty: all - qty, updatedAt: now }, t);
        const { id: _i, ...cp } = t;
        toolRef = await addDoc(c, "trio", "tools", { ...cp, qty, holder, site: siteId || "", inv: "", createdAt: now, updatedAt: now, movedAt: now, checkMiss: false, ackAt: 0 });
      }
      const w = await who(c);
      await c.fs.add("moves", { tool: toolRef, toolName: t.name, toolInv: t.inv || "", qty, fromHolder: t.holder || "", toHolder: holder, fromSite: t.site || "", toSite: siteId || "", note, at: now, by: "claude", byName: w.byName, names: namesM });
      return { ok: true, moved: qty, tool_id: toolRef };
    }, "run")
  },
  {
    name: "oblik_save_client",
    description: "\u0414\u043E\u0434\u0430\u0442\u0438 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 (\u043A\u043B\u0456\u0454\u043D\u0442\u0430) \u0437 \u0440\u0435\u043A\u0432\u0456\u0437\u0438\u0442\u0430\u043C\u0438 \u0430\u0431\u043E \u0437\u043C\u0456\u043D\u0438\u0442\u0438 \u0440\u0435\u043A\u0432\u0456\u0437\u0438\u0442\u0438 \u043D\u0430\u044F\u0432\u043D\u043E\u0433\u043E (\u0431\u0435\u0437 client_id \u2014 \u043D\u043E\u0432\u0438\u0439). \u0417\u0430\u043C\u043E\u0432\u043D\u0438\u043A \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443 \u043C\u0430\u0454 \u043E\u0434\u0438\u043D \u043D\u0430\u0431\u0456\u0440 \u0440\u0435\u043A\u0432\u0456\u0437\u0438\u0442\u0456\u0432 \u2014 \u0432\u0456\u043D \u0456 \u0434\u0456\u0454 \u0432 \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u0430\u0445, \u0440\u0430\u0445\u0443\u043D\u043A\u0430\u0445 \u0456 \u0430\u043A\u0442\u0430\u0445. \u041F\u043E\u043B\u044F \u044F\u043A \u0443 \u0444\u043E\u0440\u043C\u0456 \xAB\u0417\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0438\xBB: name \u2014 \u043F\u043E\u0432\u043D\u0430 \u043D\u0430\u0437\u0432\u0430, edrpou, ipn, address, signerTitle (\u043F\u043E\u0441\u0430\u0434\u0430 \u043F\u0456\u0434\u043F\u0438\u0441\u0430\u043D\u0442\u0430), signerName (\u041F\u0440\u0456\u0437\u0432\u0438\u0449\u0435 \u0406. \u0411.), repText (\xAB\u0432 \u043E\u0441\u043E\u0431\u0456 \u2026 \u0449\u043E \u0434\u0456\u0454 \u043D\u0430 \u043F\u0456\u0434\u0441\u0442\u0430\u0432\u0456 \u2026\xBB), iban, bank, phone, email; short \u2014 \u044F\u043A \u0439\u043E\u0433\u043E \u0437\u0432\u0443\u0442\u044C \u0443 \u0444\u0456\u0440\u043C\u0456 (\u043D\u0430\u043F\u0440. \xAB\u041F\u043E\u0441\u0430\u0434\xBB), note. \u041F\u043E\u0440\u043E\u0436\u043D\u0456\u0439 \u0440\u044F\u0434\u043E\u043A \u043E\u0447\u0438\u0449\u0430\u0454 \u043F\u043E\u043B\u0435. \u0412\u0438\u0434\u0430\u043B\u044F\u0442\u0438 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0456\u0432 \u043D\u0435 \u043C\u043E\u0436\u043D\u0430. \u0421\u043F\u0435\u0440\u0448\u0443 \u0437\u043D\u0430\u0439\u0434\u0456\u0442\u044C \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 \u0447\u0435\u0440\u0435\u0437 oblik_query (clients) \u0456 \u0441\u043A\u0430\u0436\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443, \u0449\u043E \u0437\u043C\u0456\u043D\u0438\u0442\u044C\u0441\u044F.",
    write: true,
    inputSchema: { type: "object", properties: {
      client_id: { type: "string" },
      name: { type: "string" },
      short: { type: "string" },
      edrpou: { type: "string" },
      ipn: { type: "string" },
      address: { type: "string" },
      signerTitle: { type: "string" },
      signerName: { type: "string" },
      repText: { type: "string" },
      iban: { type: "string" },
      bank: { type: "string" },
      phone: { type: "string" },
      email: { type: "string" },
      note: { type: "string" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const up = {};
      for (const k of CLIENT_FIELDS) if (a[k] !== void 0 && a[k] !== null) up[k] = String(a[k]).replace(/\s+/g, " ").trim().slice(0, k === "repText" || k === "note" ? 600 : 300);
      if (up.name !== void 0 && !up.name) throw new Error("\u041D\u0430\u0437\u0432\u0430 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435 \u0431\u0443\u0442\u0438 \u043F\u043E\u0440\u043E\u0436\u043D\u044C\u043E\u044E");
      for (const k of ["edrpou", "ipn"]) if (up[k]) {
        up[k] = up[k].replace(/\s/g, "");
        if (!/^\d{8,12}$/.test(up[k])) throw new Error((k === "edrpou" ? "\u0404\u0414\u0420\u041F\u041E\u0423" : "\u0406\u041F\u041D") + " \u2014 \u043B\u0438\u0448\u0435 \u0446\u0438\u0444\u0440\u0438 (8\u201312)");
      }
      if (up.iban) {
        up.iban = up.iban.replace(/\s/g, "").toUpperCase();
        if (!/^UA\d{27}$/.test(up.iban)) throw new Error("IBAN \u0443 \u0444\u043E\u0440\u043C\u0430\u0442\u0456 UA + 27 \u0446\u0438\u0444\u0440");
      }
      if (up.email) {
        up.email = up.email.toLowerCase();
        if (!/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(up.email)) throw new Error("\u041F\u043E\u0448\u0442\u0430 \u0443 \u0444\u043E\u0440\u043C\u0430\u0442\u0456 name@example.com");
      }
      const all = await c.fs.all("clients");
      const nn = /* @__PURE__ */ __name((x) => String(x || "").toLowerCase().replace(/[^a-zа-яіїєґ0-9]/gi, ""), "nn");
      const clash = /* @__PURE__ */ __name((id) => all.find((x) => x.id !== id && (up.edrpou && String(x.edrpou || "").replace(/\s/g, "") === up.edrpou || up.name && nn(x.name) === nn(up.name))), "clash");
      const now = Date.now();
      if (!a.client_id) {
        if (!up.name) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C \u043D\u0430\u0437\u0432\u0443 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430");
        const dup2 = clash();
        if (dup2) throw new Error(`\xAB${dup2.name}\xBB \u0443\u0436\u0435 \u0454 (id ${dup2.id}) \u2014 \u0437\u043C\u0456\u043D\u0456\u0442\u044C \u0446\u044C\u043E\u0433\u043E \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 \u0447\u0435\u0440\u0435\u0437 client_id`);
        const d = { ...Object.fromEntries(Object.entries(up).filter(([, v]) => v !== "")), createdAt: now, updatedAt: now, by: "claude", viaClaude: true };
        const id = await addDoc(c, "trio", "clients", d);
        return { ok: true, id, client: await c.fs.get("clients", id) };
      }
      const cur = await c.fs.get("clients", a.client_id);
      if (!cur) throw new Error("\u0417\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E");
      if (!Object.keys(up).length) throw new Error("\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F");
      const dup = clash(cur.id);
      if (dup) throw new Error(`\u0422\u0430\u043A\u0438\u0439 \u0404\u0414\u0420\u041F\u041E\u0423 \u0447\u0438 \u043D\u0430\u0437\u0432\u0430 \u0432\u0436\u0435 \u0432 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0430 \xAB${dup.name}\xBB (id ${dup.id})`);
      await updDoc(c, "trio", "clients", cur.id, { ...up, updatedAt: now }, cur);
      return { ok: true, id: cur.id, client: await c.fs.get("clients", cur.id) };
    }, "run")
  },
  {
    name: "oblik_update_record",
    description: '\u0417\u043C\u0456\u043D\u0438\u0442\u0438 \u043F\u043E\u043B\u044F \u0431\u0443\u0434\u044C-\u044F\u043A\u043E\u0433\u043E \u0456\u043D\u0448\u043E\u0433\u043E \u0437\u0430\u043F\u0438\u0441\u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443, \u0434\u043B\u044F \u044F\u043A\u043E\u0433\u043E \u043D\u0435\u043C\u0430\u0454 \u043E\u043A\u0440\u0435\u043C\u043E\u0457 \u0434\u0456\u0457 (\u043A\u043B\u0456\u0454\u043D\u0442\u0438, \u0424\u041E\u041F\u0438, \u0442\u0435\u043D\u0434\u0435\u0440\u0438, \u041A\u041F, \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0438, \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u0438, \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0432\u0456\u0434 \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0456\u0432 \u2014 \u043D\u0430\u043F\u0440. inbox status: "done", \u0456\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442). \u0424\u0456\u043D\u0430\u043D\u0441\u0438, \u0441\u043F\u0440\u0430\u0432\u0438, \u043B\u044E\u0434\u0435\u0439 \u0456 \u043F\u0430\u0440\u0442\u043D\u0435\u0440\u0456\u0432 \u043C\u0456\u043D\u044F\u0439\u0442\u0435 \u043E\u043A\u0440\u0435\u043C\u0438\u043C\u0438 \u0434\u0456\u044F\u043C\u0438. \u0421\u043F\u0435\u0440\u0448\u0443 \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0439\u0442\u0435 \u0437\u0430\u043F\u0438\u0441 \u0447\u0435\u0440\u0435\u0437 oblik_query \u0456 \u0441\u043A\u0430\u0436\u0456\u0442\u044C \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443, \u0449\u043E \u0437\u043C\u0456\u043D\u0438\u0442\u044C\u0441\u044F.',
    write: true,
    inputSchema: { type: "object", required: ["collection", "id", "fields"], properties: {
      collection: { type: "string", enum: ["clients", "fops", "tenders", "offers", "docs", "contracts", "firmdocs", "inbox", "tools", "sites", "kpdrafts"] },
      id: { type: "string" },
      fields: { type: "object" },
      base: baseProp
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const ok2 = ["clients", "fops", "tenders", "offers", "docs", "contracts", "firmdocs", "inbox", "tools", "sites", "kpdrafts"];
      if (!ok2.includes(a.collection)) throw new Error("\u0426\u044F \u043A\u043E\u043B\u0435\u043A\u0446\u0456\u044F \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F \u043E\u043A\u0440\u0435\u043C\u043E\u044E \u0434\u0456\u0454\u044E \u0430\u0431\u043E \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430");
      const b = one(c, a.base);
      const cur = await c.fs.get(col(c, a.collection, b), a.id);
      if (!cur) throw new Error("\u0417\u0430\u043F\u0438\u0441 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0431\u0430\u0437\u0456 " + b);
      const fields = a.fields && typeof a.fields === "object" ? a.fields : {};
      const bad = Object.keys(fields).filter((k) => ["id", "email", "wkey", "priv", "by", "createdAt", "role"].includes(k) || k.includes(".") || k.startsWith("_"));
      if (bad.length) throw new Error("\u0426\u0456 \u043F\u043E\u043B\u044F \u0437\u043C\u0456\u043D\u044E\u0432\u0430\u0442\u0438 \u043D\u0435 \u043C\u043E\u0436\u043D\u0430: " + bad.join(", "));
      if (!Object.keys(fields).length) throw new Error("\u041D\u0456\u0447\u043E\u0433\u043E \u043D\u0435 \u0437\u043C\u0456\u043D\u044E\u0454\u0442\u044C\u0441\u044F");
      await updDoc(c, b, a.collection, a.id, { ...fields, updatedAt: Date.now() }, cur);
      return { ok: true };
    }, "run")
  }
];
async function tgRecipient(c, id) {
  if (isExt(id)) {
    const l = await c.fs.get("tg_chats", id);
    if (!l || l.duo && !c.props.duo) throw new Error("\u041E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0430 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E: " + id);
    return { id, name: String(l.name || ""), ext: true, duo: !!l.duo, link: l };
  }
  const p = await needPerson(c, id);
  return { id: p.id, name: p.name, ext: false, duo: isDuoPerson(p, c.env), link: await c.fs.get("tg_chats", p.id) };
}
__name(tgRecipient, "tgRecipient");
var TG_TOOLS = [
  {
    name: "oblik_tg_status",
    description: "Telegram-\u0431\u043E\u0442 \u0444\u0456\u0440\u043C\u0438: \u0447\u0438 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u043D\u0438\u0439 \u0431\u043E\u0442, \u0439\u043E\u0433\u043E \u043D\u0430\u0437\u0432\u0430, \u0456 \u0445\u0442\u043E \u0437 \u043B\u044E\u0434\u0435\u0439 \u0443\u0436\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u0432\u0441\u044F (\u043D\u0430\u0442\u0438\u0441\u043D\u0443\u0432 \xAB\u0421\u0442\u0430\u0440\u0442\xBB \u0437\u0430 \u0441\u0432\u043E\u0457\u043C \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F\u043C) \u2014 \u0442\u0456\u043B\u044C\u043A\u0438 \u0457\u043C \u043C\u043E\u0436\u043D\u0430 \u043D\u0430\u0434\u0441\u0438\u043B\u0430\u0442\u0438.",
    inputSchema: { type: "object", properties: {} },
    run: /* @__PURE__ */ __name(async (_a, c) => {
      const e = c.env;
      if (!e.TELEGRAM_BOT_TOKEN) return { bot: null, note: "\u0411\u043E\u0442 \u0449\u0435 \u043D\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u043D\u0438\u0439: \u043F\u043E\u0442\u0440\u0456\u0431\u0435\u043D \u0441\u0435\u043A\u0440\u0435\u0442 TELEGRAM_BOT_TOKEN \u0443 Cloudflare." };
      const me2 = await tgApi(e, "getMe");
      const hook = await ensureWebhook(e, e.ORIGIN || "");
      const people = new Map((await c.fs.all("people")).map((p) => [p.id, p]));
      const linked = (await c.fs.query("tg_chats", [], 500)).filter((x) => !(x.duo && !c.props.duo)).map((x) => ({ person_id: x.id, name: people.get(x.id)?.name || x.name, ...x.ext ? { no_card: true } : {}, telegram: x.username ? "@" + x.username : x.tg_name || "", since: x.linkedAt }));
      return { bot: "@" + me2.username, webhook: hook.ok, linked };
    }, "run")
  },
  {
    name: "oblik_tg_link",
    description: "\u041F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u043D\u0430 \u0431\u043E\u0442\u0430 \u0444\u0456\u0440\u043C\u0438 (\u0434\u0456\u0454 14 \u0434\u043D\u0456\u0432, \u043E\u0434\u043D\u043E\u0440\u0430\u0437\u043E\u0432\u0435). \u0414\u043B\u044F \u043B\u044E\u0434\u0438\u043D\u0438 \u0437 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB \u2014 person_id. \u0414\u043B\u044F \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0430 \u0431\u0435\u0437 \u043A\u0430\u0440\u0442\u043A\u0438 \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0430 (\u043D\u0430\u043F\u0440. \u0412\u0456\u0440\u0430, \u0449\u043E \u0432\u0435\u0434\u0435 \u0442\u0430\u0431\u043B\u0438\u0446\u044E \u043E\u0431\u0441\u044F\u0433\u0456\u0432) \u2014 name \u0437\u0430\u043C\u0456\u0441\u0442\u044C person_id; duo_ok: true \u043B\u0438\u0448\u0435 \u044F\u043A\u0449\u043E \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447 \u0441\u043A\u0430\u0437\u0430\u0432, \u0449\u043E \u0446\u044F \u043B\u044E\u0434\u0438\u043D\u0430 \u043F\u0440\u0430\u0446\u044E\u0454 \u0437 \u043E\u0431\u0449\u0430\u043A\u043E\u043C \u043D\u0430 \u0434\u0432\u043E\u0445 (\u0442\u043E\u0434\u0456 \u0457\u0439 \u043C\u043E\u0436\u043D\u0430 \u043D\u0430\u0434\u0441\u0438\u043B\u0430\u0442\u0438 \u043E\u0431'\u0454\u043A\u0442\u0438 \u043E\u0431\u0449\u0430\u043A\u0443, \u0430 \u0457\u0457 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0456 \u043D\u0435 \u0439\u0434\u0443\u0442\u044C \u0443 \u0441\u043F\u0456\u043B\u044C\u043D\u0456 \xAB\u0412\u0456\u0434 \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0456\u0432\xBB). \u041A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447 \u0441\u0430\u043C \u043F\u0435\u0440\u0435\u0441\u0438\u043B\u0430\u0454 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F; \u043F\u0456\u0441\u043B\u044F \xAB\u0421\u0442\u0430\u0440\u0442\xBB \u043C\u043E\u0436\u043D\u0430 \u043F\u0438\u0441\u0430\u0442\u0438 \u0447\u0435\u0440\u0435\u0437 oblik_tg_send (person_id = \u043F\u043E\u0432\u0435\u0440\u043D\u0435\u043D\u0438\u0439 recipient_id).",
    write: true,
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, name: { type: "string", description: "\u0406\u043C'\u044F \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0430 \u0431\u0435\u0437 \u043A\u0430\u0440\u0442\u043A\u0438, \u043D\u0430\u043F\u0440. \xAB\u0412\u0456\u0440\u0430\xBB" }, duo_ok: { type: "boolean" } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const e = c.env;
      if (!a.person_id) {
        const name = String(a.name || "").trim().slice(0, 60);
        if (!name) throw new Error("\u0412\u043A\u0430\u0436\u0456\u0442\u044C person_id \u0430\u0431\u043E name");
        if (a.duo_ok && !c.props.duo) throw new Error("\u041F\u043E\u0437\u043D\u0430\u0447\u0438\u0442\u0438 \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0430 \u0434\u043B\u044F \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445 \u043C\u043E\u0436\u0435 \u043B\u0438\u0448\u0435 \u0432\u043B\u0430\u0441\u043D\u0438\u043A \u043E\u0431\u0449\u0430\u043A\u0443");
        const id = "ext_" + [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");
        const r3 = await makeLink(e, e.ORIGIN || "", { id, name, ext: true, duo: !!a.duo_ok });
        await audit(c, a.duo_ok ? "duo" : "trio", "tg_link", id, { name, ext: true });
        return { recipient_id: id, person: name, ...r3, text_to_forward: `${name}, \u0446\u0435 \u0431\u043E\u0442 \u043D\u0430\u0448\u043E\u0457 \u0444\u0456\u0440\u043C\u0438 \u0432 Telegram \u2014 \u0441\u044E\u0434\u0438 \u043F\u0440\u0438\u0445\u043E\u0434\u0438\u0442\u0438\u043C\u0443\u0442\u044C \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F. \u0412\u0456\u0434\u043A\u0440\u0438\u0439\u0442\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u0456 \u043D\u0430\u0442\u0438\u0441\u043D\u0456\u0442\u044C \xAB\u0421\u0442\u0430\u0440\u0442\xBB: ${r3.link}` };
      }
      const p = await needPerson(c, a.person_id);
      const r = await makeLink(e, e.ORIGIN || "", { id: p.id, name: p.name });
      await audit(c, "trio", "tg_link", p.id, { name: p.name });
      return { recipient_id: p.id, person: p.name, ...r, text_to_forward: `${p.name}, \u0446\u0435 \u0431\u043E\u0442 \u043D\u0430\u0448\u043E\u0457 \u0444\u0456\u0440\u043C\u0438 \u0432 Telegram \u2014 \u0441\u044E\u0434\u0438 \u043F\u0440\u0438\u0445\u043E\u0434\u0438\u0442\u0438\u043C\u0443\u0442\u044C \u0437\u0430\u0432\u0434\u0430\u043D\u043D\u044F \u0439 \u0440\u043E\u0437\u0440\u0430\u0445\u0443\u043D\u043A\u0438. \u0412\u0456\u0434\u043A\u0440\u0438\u0439\u0442\u0435 \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u0456 \u043D\u0430\u0442\u0438\u0441\u043D\u0456\u0442\u044C \xAB\u0421\u0442\u0430\u0440\u0442\xBB: ${r.link}` };
    }, "run")
  },
  {
    name: "oblik_tg_send",
    description: "\u041D\u0430\u0434\u0456\u0441\u043B\u0430\u0442\u0438 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u043B\u044E\u0434\u0438\u043D\u0456 \u0432 Telegram \u0432\u0456\u0434 \u0431\u043E\u0442\u0430 \u0444\u0456\u0440\u043C\u0438. \u0421\u043F\u0435\u0440\u0448\u0443 \u0432\u0438\u043A\u043B\u0438\u0447\u0442\u0435 \u0431\u0435\u0437 confirmed \u2014 \u043F\u043E\u0432\u0435\u0440\u043D\u0435\u0442\u044C\u0441\u044F \u0442\u043E\u0447\u043D\u0438\u0439 \u0442\u0435\u043A\u0441\u0442 \u0456 \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447; \u043F\u043E\u043A\u0430\u0436\u0456\u0442\u044C \u0457\u0445 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u0434\u043E\u0441\u043B\u0456\u0432\u043D\u043E \u0456 \u043B\u0438\u0448\u0435 \u043F\u0456\u0441\u043B\u044F \u0439\u043E\u0433\u043E \xAB\u0442\u0430\u043A\xBB \u0432\u0438\u043A\u043B\u0438\u0447\u0442\u0435 \u0449\u0435 \u0440\u0430\u0437 \u0437 \u0442\u0438\u043C \u0441\u0430\u043C\u0438\u043C \u0442\u0435\u043A\u0441\u0442\u043E\u043C \u0456 confirmed: true. \u041D\u0456\u043A\u043E\u043B\u0438 \u043D\u0435 \u0432\u043A\u043B\u044E\u0447\u0430\u0439\u0442\u0435 \u0432 \u0442\u0435\u043A\u0441\u0442 \u043D\u0456\u0447\u043E\u0433\u043E \u0437 \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445 \u0434\u043B\u044F \u043B\u044E\u0434\u0435\u0439 \u043F\u043E\u0437\u0430 \u043E\u0431\u0449\u0430\u043A\u043E\u043C.",
    write: true,
    inputSchema: { type: "object", required: ["person_id", "text"], properties: {
      person_id: { type: "string", description: "id \u043B\u044E\u0434\u0438\u043D\u0438 \u0430\u0431\u043E recipient_id (ext_\u2026) \u0437 oblik_tg_link" },
      text: { type: "string", description: "\u0417\u0432\u0438\u0447\u0430\u0439\u043D\u0438\u0439 \u0442\u0435\u043A\u0441\u0442, \u0434\u043E 4000 \u0441\u0438\u043C\u0432\u043E\u043B\u0456\u0432" },
      confirmed: { type: "boolean" },
      answers: { type: "array", items: { type: "string" }, description: "id \u043E\u0442\u0440\u0438\u043C\u0430\u043D\u0438\u0445 \u0432\u0456\u0434 \u0446\u0456\u0454\u0457 \u043B\u044E\u0434\u0438\u043D\u0438 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u044C (\u0437 oblik_tg_history), \u043D\u0430 \u044F\u043A\u0456 \u0446\u0435 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u044C \u2014 \u043F\u0456\u0441\u043B\u044F \u043D\u0430\u0434\u0441\u0438\u043B\u0430\u043D\u043D\u044F \u043F\u043E\u0437\u043D\u0430\u0447\u0430\u044E\u0442\u044C\u0441\u044F \xAB\u0432\u0456\u0434\u043F\u043E\u0432\u0456\u043B\u0438\xBB" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const e = c.env;
      const p = await tgRecipient(c, a.person_id);
      const text = String(a.text || "").trim();
      if (!text) throw new Error("\u041F\u043E\u0440\u043E\u0436\u043D\u0456\u0439 \u0442\u0435\u043A\u0441\u0442");
      if (text.length > 4e3) throw new Error("\u0417\u0430\u0434\u043E\u0432\u0433\u0438\u0439 \u0442\u0435\u043A\u0441\u0442: \u0434\u043E 4000 \u0441\u0438\u043C\u0432\u043E\u043B\u0456\u0432");
      const link = p.link;
      if (!link?.chat_id) throw new Error(`${p.name} \u0449\u0435 \u043D\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u043D\u0438\u0439 \u0434\u043E \u0431\u043E\u0442\u0430. \u0421\u0442\u0432\u043E\u0440\u0456\u0442\u044C \u043F\u043E\u0441\u0438\u043B\u0430\u043D\u043D\u044F oblik_tg_link \u0456 \u043F\u0435\u0440\u0435\u0448\u043B\u0456\u0442\u044C \u0439\u043E\u043C\u0443.`);
      const duoTo = p.duo;
      if (!duoTo && c.props.duo) {
        const hit = (await c.fs.all(col(c, "sites", "duo"))).map((s) => String(s.name || "").trim()).filter((n) => n.length >= 4).find((n) => text.toLowerCase().includes(n.toLowerCase()));
        if (hit) throw new Error(`\u0423 \u0442\u0435\u043A\u0441\u0442\u0456 \u0454 \u043E\u0431'\u0454\u043A\u0442 \u0437 \u043E\u0431\u0449\u0430\u043A\u0443 \u043D\u0430 \u0434\u0432\u043E\u0445 (\xAB${hit}\xBB) \u2014 ${p.name} \u0446\u044C\u043E\u0433\u043E \u0431\u0430\u0447\u0438\u0442\u0438 \u043D\u0435 \u043C\u043E\u0436\u0435. \u041F\u0440\u0438\u0431\u0435\u0440\u0456\u0442\u044C \u0439\u043E\u0433\u043E \u0437 \u0442\u0435\u043A\u0441\u0442\u0443.`);
      }
      if (a.confirmed !== true) return { preview: true, to: p.name, telegram: link.username ? "@" + link.username : link.tg_name || "", text, note: "\u0429\u0435 \u041D\u0415 \u043D\u0430\u0434\u0456\u0441\u043B\u0430\u043D\u043E. \u041F\u043E\u043A\u0430\u0436\u0456\u0442\u044C \u0442\u0435\u043A\u0441\u0442 \u0456 \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0430 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443; \u043F\u0456\u0441\u043B\u044F \u0439\u043E\u0433\u043E \xAB\u0442\u0430\u043A\xBB \u0432\u0438\u043A\u043B\u0438\u0447\u0442\u0435 \u0437 confirmed: true." };
      const r = await tgApi(e, "sendMessage", { chat_id: link.chat_id, text });
      await audit(c, duoTo && c.props.duo ? "duo" : "trio", "tg_send", p.id, { to: p.name, text });
      const answered = [];
      for (const qid of (Array.isArray(a.answers) ? a.answers : []).map(String).slice(0, 50)) {
        const cols = p.ext && p.duo ? ["duo_tg_inbox"] : ["inbox", "owner_msgs", ...c.props.duo ? ["duo_owner_msgs"] : []];
        for (const qc of cols) {
          const q = await c.fs.get(qc, qid).catch(() => null);
          if (q && (q.rid || q.pid) === p.id) {
            await c.fs.update(qc, qid, qc === "inbox" ? { status: "done" } : { status: "answered", answeredAt: Date.now() });
            answered.push(qid);
            break;
          }
        }
      }
      return { ok: true, sent_to: p.name, message_id: r.message_id, ...answered.length ? { answered } : {} };
    }, "run")
  },
  {
    name: "oblik_tg_history",
    description: "\u041B\u0438\u0441\u0442\u0443\u0432\u0430\u043D\u043D\u044F \u0437 \u043B\u044E\u0434\u0438\u043D\u043E\u044E \u0447\u0435\u0440\u0435\u0437 \u0431\u043E\u0442\u0430 \u0444\u0456\u0440\u043C\u0438: \u0449\u043E \u0457\u0439 \u043D\u0430\u0434\u0456\u0441\u043B\u0430\u043D\u043E (\u0434\u043E\u0441\u043B\u0456\u0432\u043D\u043E) \u0456 \u0449\u043E \u0432\u043E\u043D\u0430 \u043D\u0430\u043F\u0438\u0441\u0430\u043B\u0430 \u0431\u043E\u0442\u0443, \u0432\u0456\u0434 \u0441\u0442\u0430\u0440\u0448\u0438\u0445 \u0434\u043E \u043D\u043E\u0432\u0456\u0448\u0438\u0445. only_new: true \u2014 \u043B\u0438\u0448\u0435 \u0457\u0457 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0431\u0435\u0437 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0456 (\u0434\u043B\u044F \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0456\u0432 \u043E\u0431\u0449\u0430\u043A\u0443, \u043D\u0430\u043F\u0440. \u0412\u0456\u0440\u0438, \u0446\u0435 \u0457\u0457 \u043F\u0438\u0442\u0430\u043D\u043D\u044F). \u0429\u043E\u0431 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0441\u0442\u0438 \u2014 oblik_tg_send \u0437 answers: [id \u043F\u0438\u0442\u0430\u043D\u044C] \u043F\u0456\u0441\u043B\u044F \xAB\u0442\u0430\u043A\xBB \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0430.",
    inputSchema: { type: "object", required: ["person_id"], properties: { person_id: { type: "string", description: "id \u043B\u044E\u0434\u0438\u043D\u0438 \u0430\u0431\u043E recipient_id (ext_\u2026)" }, only_new: { type: "boolean" }, limit: { type: "number", default: 20 } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const p = await tgRecipient(c, a.person_id);
      const n = Math.min(100, Math.max(1, +a.limit || 20));
      const inc = p.ext && p.duo ? (await c.fs.query("duo_tg_inbox", [["rid", "EQUAL", p.id]], 300)).map((q) => ({ dir: "in", id: q.id, at: q.at, text: q.text, status: q.status })) : [
        ...(await c.fs.query("inbox", [["pid", "EQUAL", p.id]], 300)).filter((q) => q.src === "telegram"),
        ...await c.fs.query("owner_msgs", [["pid", "EQUAL", p.id]], 300),
        ...c.props.duo ? await c.fs.query("duo_owner_msgs", [["pid", "EQUAL", p.id]], 300) : []
      ].map((q) => ({ dir: "in", id: q.id, at: q.at, text: q.text, status: q.status === "new" ? "new" : q.status === "auto" ? "auto" : "answered", ...q.answer ? { bot_answer: q.answer } : {} }));
      if (a.only_new) {
        const rows2 = inc.filter((x) => x.status === "new").sort((x, y) => x.at - y.at);
        return { person: p.name, new_messages: rows2.slice(-n) };
      }
      const logs = [...c.props.duo ? [await c.fs.query("duo_claude_log", [["ref", "EQUAL", p.id]], 300)] : [], await c.fs.query("claude_log", [["ref", "EQUAL", p.id]], 300)].flat();
      const out = logs.filter((l) => l.action === "tg_send").map((l) => {
        let d = {};
        try {
          d = JSON.parse(l.data || "{}");
        } catch (_) {
        }
        return { dir: "out", at: l.at, text: String(d.text || "") };
      });
      const rows = [...out, ...inc].sort((x, y) => x.at - y.at).slice(-n);
      return { person: p.name, messages: rows.map((r) => ({ ...r, when: new Date(r.at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })) };
    }, "run")
  },
  {
    name: "oblik_owner_msgs",
    description: "\u041F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0456\u0432 (\u0410\u043D\u0434\u0440\u0456\u0439, \u0421\u0435\u0440\u0433\u0456\u0439, \u0414\u043C\u0438\u0442\u0440\u043E) \u0431\u043E\u0442\u0443 \u0444\u0456\u0440\u043C\u0438 \u2014 \u043E\u043A\u0440\u0435\u043C\u0430 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0456\u044F, \u043D\u0435 \xAB\u0412\u0456\u0434 \u043F\u0440\u0430\u0446\u0456\u0432\u043D\u0438\u043A\u0456\u0432\xBB. \u041F\u0440\u043E\u0441\u0442\u0456 \u043F\u0438\u0442\u0430\u043D\u043D\u044F \u0431\u043E\u0442 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0430\u0454 \u0441\u0430\u043C (status auto, answer \u2014 \u0439\u043E\u0433\u043E \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u044C); status new \u2014 \u0447\u0435\u043A\u0430\u0454 \u043D\u0430 Claude. \u0429\u043E\u0431 \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0441\u0442\u0438 \u2014 oblik_tg_send \u0442\u043E\u043C\u0443 \u0432\u043B\u0430\u0441\u043D\u0438\u043A\u0443 \u0437 answers: [id] (\u0410\u043D\u0434\u0440\u0456\u044E \u2014 \u0446\u0435 \u0439\u043E\u0433\u043E \u0432\u043B\u0430\u0441\u043D\u0430 \u0440\u043E\u0437\u043C\u043E\u0432\u0430; \u0456\u043D\u0448\u0438\u043C \u2014 \u043F\u0456\u0441\u043B\u044F \xAB\u0442\u0430\u043A\xBB \u0410\u043D\u0434\u0440\u0456\u044F).",
    inputSchema: { type: "object", properties: { only_new: { type: "boolean", default: true }, limit: { type: "number", default: 30 } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const n = Math.min(100, Math.max(1, +a.limit || 30));
      const rows = [];
      for (const [b, coll] of [["trio", "owner_msgs"], ...c.props.duo ? [["duo", "duo_owner_msgs"]] : []])
        for (const q of await c.fs.query(coll, a.only_new === false ? [] : [["status", "EQUAL", "new"]], 300)) rows.push({ id: q.id, base: b, person_id: q.pid, from: q.from, text: q.text, status: q.status, at: q.at, ...q.answer ? { bot_answer: q.answer } : {} });
      return rows.sort((x, y) => x.at - y.at).slice(-n).map((r) => ({ ...r, when: new Date(r.at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) }));
    }, "run")
  },
  {
    name: "oblik_tg_unlink",
    description: "\u0412\u0456\u0434'\u0454\u0434\u043D\u0430\u0442\u0438 \u043B\u044E\u0434\u0438\u043D\u0443 \u0432\u0456\u0434 \u0431\u043E\u0442\u0430 (\u0431\u0456\u043B\u044C\u0448\u0435 \u043D\u0435 \u043D\u0430\u0434\u0441\u0438\u043B\u0430\u0442\u0438 \u0457\u0439 \u043F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u044C). \u0421\u043F\u0435\u0440\u0448\u0443 \u043F\u0435\u0440\u0435\u043F\u0438\u0442\u0430\u0439\u0442\u0435 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0430.",
    write: true,
    inputSchema: { type: "object", required: ["person_id"], properties: { person_id: { type: "string" } } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const p = await tgRecipient(c, a.person_id);
      const link = p.link;
      if (!link) throw new Error(`${p.name} \u043D\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u043D\u0438\u0439 \u0434\u043E \u0431\u043E\u0442\u0430`);
      await c.fs.delete("tg_chats", p.id);
      await audit(c, "trio", "tg_unlink", p.id, { name: p.name });
      return { ok: true };
    }, "run")
  }
];
var CONTACT_TOOLS = [
  {
    name: "oblik_contacts_search",
    description: "\u041F\u043E\u0448\u0443\u043A \u043D\u043E\u043C\u0435\u0440\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0443 (\u0456 \u043F\u043E\u0448\u0442\u0438) \u0432 Google \u041A\u043E\u043D\u0442\u0430\u043A\u0442\u0430\u0445 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0430 \u0437\u0430 \u0456\u043C\u0435\u043D\u0435\u043C, \u043E\u0440\u0433\u0430\u043D\u0456\u0437\u0430\u0446\u0456\u0454\u044E, \u0447\u0430\u0441\u0442\u0438\u043D\u043E\u044E \u043D\u043E\u043C\u0435\u0440\u0430 \u0447\u0438 \u043F\u043E\u0448\u0442\u0438. \u041B\u0438\u0448\u0435 \u0447\u0438\u0442\u0430\u043D\u043D\u044F. \u041A\u0456\u043B\u044C\u043A\u0430 \u0441\u043B\u0456\u0432 \u0448\u0443\u043A\u0430\u044E\u0442\u044C\u0441\u044F \u0456 \u0440\u0430\u0437\u043E\u043C, \u0456 \u043E\u043A\u0440\u0435\u043C\u043E; \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u0438 \u0432\u043F\u043E\u0440\u044F\u0434\u043A\u043E\u0432\u0430\u043D\u0456 \u0437\u0430 \u043A\u0456\u043B\u044C\u043A\u0456\u0441\u0442\u044E \u0437\u0431\u0456\u0433\u0456\u0432 \u0441\u043B\u0456\u0432. source: contacts \u2014 \u0437\u0431\u0435\u0440\u0435\u0436\u0435\u043D\u0456 \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u0438, other \u2014 \xAB\u0406\u043D\u0448\u0456 \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u0438\xBB Google.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string", description: "\u0406\u043C'\u044F, \u043E\u0440\u0433\u0430\u043D\u0456\u0437\u0430\u0446\u0456\u044F, \u0447\u0430\u0441\u0442\u0438\u043D\u0430 \u043D\u043E\u043C\u0435\u0440\u0430 \u0447\u0438 \u043F\u043E\u0448\u0442\u0438, \u043D\u0430\u043F\u0440. \xAB\u043C\u0456\u0441\u044C\u043A\u0430 \u0440\u0430\u0434\u0430\xBB" }, limit: { type: "number", description: "\u0434\u043E 30, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C 10" } } },
    run: /* @__PURE__ */ __name(async (a, c) => searchContacts(c.env, c.props.gRefresh, a.query, a.limit), "run")
  }
];
var normW = /* @__PURE__ */ __name((t) => String(t || "").toLowerCase().replace(/ё/g, "\u0435").replace(/[’'`"«»().,;:!?\-–—/\\]+/g, " ").replace(/\s+/g, " ").trim(), "normW");
var normName = /* @__PURE__ */ __name((s) => String(s || "").toLowerCase().replace(/[«»"'’ʼ`.,()\-–—/]/g, " ").replace(/\s+/g, " ").trim(), "normName");
var normUnitP = /* @__PURE__ */ __name((u) => String(u || "").toLowerCase().replace(/\.$/, "").replace(/\s+/g, "").replace("\u043C2", "\u043C\xB2").replace("\u043C3", "\u043C\xB3").trim(), "normUnitP");
function wordHit(text, q) {
  const h = normW(text), ws = normW(q).split(" ").filter(Boolean), ts = h.split(" ");
  return ws.every((w) => h.includes(w) || ts.some((t) => t.startsWith(w.slice(0, Math.min(w.length, Math.max(3, w.length - 2))))));
}
__name(wordHit, "wordHit");
var wordScore = /* @__PURE__ */ __name((text, q) => normW(q).split(" ").filter(Boolean).filter((w) => wordHit(text, w)).length, "wordScore");
var crewOf = /* @__PURE__ */ __name((price, pct) => Math.ceil(price * (1 - pct / 100) / 10 - 1e-9) * 10, "crewOf");
async function sharded(c, head, field) {
  const d = await c.fs.get("meta", head);
  if (!d) return { head: null, parts: [] };
  const n = +d.sharded > 0 ? Math.min(20, +d.sharded) : 0;
  const parts = n ? await Promise.all(Array.from({ length: n }, (_, i) => c.fs.get("meta", head + "_" + i))) : [d];
  return { head: d, parts: parts.filter(Boolean).map((x) => x[field]) };
}
__name(sharded, "sharded");
var PRICE_TOOLS = [
  {
    name: "oblik_prices",
    description: "\u041F\u0440\u0430\u0439\u0441 \u0444\u0456\u0440\u043C\u0438 \u0437 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB (\u043B\u0438\u0448\u0435 \u0447\u0438\u0442\u0430\u043D\u043D\u044F): \u0440\u043E\u0431\u043E\u0442\u0438 (\u0446\u0456\u043D\u0430 \u0437\u0430\u043C\u043E\u0432\u043D\u0438\u043A\u0443 \u0456 \u0446\u0456\u043D\u0430 \u043B\u044E\u0434\u044F\u043C \u2014 \u043C\u0456\u043D\u0443\u0441 crew_pct %, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C 40%, \u043E\u043A\u0440\u0443\u0433\u043B\u0435\u043D\u043E \u0432\u0433\u043E\u0440\u0443 \u0434\u043E 10 \u0433\u0440\u043D, \u044F\u043A \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443) \u0456 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 (\u0430\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0430 \u0446\u0456\u043D\u0430 \u0437 \u043F\u0440\u0430\u0439\u0441\u0443 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0456\u0432, \u0456\u043D\u0430\u043A\u0448\u0435 \u043E\u0440\u0456\u0454\u043D\u0442\u043E\u0432\u043D\u0430 \u0437 \u0434\u043E\u0432\u0456\u0434\u043D\u0438\u043A\u0430). \u041F\u043E\u0448\u0443\u043A \u0437\u0430 \u0441\u043B\u043E\u0432\u0430\u043C\u0438 \u0432 \u043D\u0430\u0437\u0432\u0456, \u0441\u0438\u043D\u043E\u043D\u0456\u043C\u0430\u0445 \u0456 \u0440\u043E\u0437\u0434\u0456\u043B\u0456 (\u043A\u043E\u0436\u043D\u0435 \u0441\u043B\u043E\u0432\u043E \u2014 \u043F\u043E\u0447\u0430\u0442\u043E\u043A \u0441\u043B\u043E\u0432\u0430, \u044F\u043A \u0443 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043A\u0443; \u0443\u043A\u0440./\u0440\u043E\u0441. \u043D\u0430\u0437\u0432\u0438 \u0437 \u0441\u0438\u043D\u043E\u043D\u0456\u043C\u0456\u0432). kind: works | materials | all. \u0411\u0435\u0437 query \u2014 \u0441\u043F\u0438\u0441\u043E\u043A \u0440\u043E\u0437\u0434\u0456\u043B\u0456\u0432 \u0437 \u043A\u0456\u043B\u044C\u043A\u0456\u0441\u0442\u044E \u043F\u043E\u0437\u0438\u0446\u0456\u0439.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "\u0441\u043B\u043E\u0432\u0430 \u0437 \u043D\u0430\u0437\u0432\u0438, \u043D\u0430\u043F\u0440. \xAB\u0442\u043E\u0447\u043A\u0430 \u0432\u043E\u0434\u043E\u043F\u0440\u043E\u0432\u0456\u0434\xBB, \xAB\u043A\u0430\u043D\u0430\u043B\u0456\u0437\u0430\u0446\u0456\u044F\xBB, \xAB\u0446\u0435\u043C\u0435\u043D\u0442\xBB" },
      kind: { type: "string", enum: ["works", "materials", "all"], default: "all" },
      cat: { type: "string", description: "\u0440\u043E\u0437\u0434\u0456\u043B (\u0447\u0430\u0441\u0442\u0438\u043D\u0430 \u043D\u0430\u0437\u0432\u0438), \u043D\u0430\u043F\u0440. \xAB\u0421\u0430\u043D\u0442\u0435\u0445\u043D\u0456\u043A\u0430\xBB" },
      crew_pct: { type: "number", description: "\u0441\u043A\u0456\u043B\u044C\u043A\u0438 \u0432\u0456\u0434\u0441\u043E\u0442\u043A\u0456\u0432 \u043C\u0456\u043D\u0443\u0441 \u0434\u043B\u044F \u043B\u044E\u0434\u0435\u0439, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C 40" },
      limit: { type: "number", description: "\u0434\u043E 200, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C 40" }
    } },
    run: /* @__PURE__ */ __name(async (a, c) => {
      const kind = a.kind || "all";
      if (!["works", "materials", "all"].includes(kind)) throw new Error("kind: works, materials \u0430\u0431\u043E all");
      const q = String(a.query || "").trim(), cq = String(a.cat || "").trim(), lim = Math.min(200, Math.max(1, +a.limit || 40));
      const pct = a.crew_pct === void 0 || a.crew_pct === null || a.crew_pct === "" ? 40 : +a.crew_pct;
      if (!(pct >= 0 && pct < 100)) throw new Error("crew_pct: \u0432\u0456\u0434 0 \u0434\u043E 99");
      const out = { crew_pct: pct };
      const pick2 = /* @__PURE__ */ __name((list4, text) => {
        let l = cq ? list4.filter((x) => normW(x.cat).includes(normW(cq))) : list4;
        if (!q) return { hits: l, loose: false };
        const strict = l.filter((x) => wordHit(text(x), q));
        if (strict.length) return { hits: strict, loose: false };
        const sc = l.map((x) => [x, wordScore(text(x), q)]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
        return { hits: sc.map(([x]) => x), loose: true };
      }, "pick");
      const cats = /* @__PURE__ */ __name((l) => {
        const m = /* @__PURE__ */ new Map();
        for (const x of l) m.set(x.cat || "\u0406\u043D\u0448\u0435", (m.get(x.cat || "\u0406\u043D\u0448\u0435") || 0) + 1);
        return [...m].map(([cat, n]) => ({ cat, n }));
      }, "cats");
      if (kind !== "materials") {
        const d = await c.fs.get("meta", "price");
        const items = Array.isArray(d?.items) ? d.items : [];
        let al = {};
        if (q) {
          const x = await c.fs.get("meta", "aliases").catch(() => null);
          al = x && x.map || {};
        }
        const byName = new Map(items.map((x) => [normW(x.name), x]));
        const viaAlias = /* @__PURE__ */ new Map();
        if (q) for (const [k, v] of Object.entries(al)) {
          const it = byName.get(normW(v));
          if (it && wordHit(k, q) && !viaAlias.has(it.name)) viaAlias.set(it.name, k);
        }
        const { hits, loose } = pick2(items, (x) => [x.name, x.alt, x.cat].join(" "));
        const seen = new Set(hits.map((x) => x.name));
        const extra = [...viaAlias.keys()].filter((n) => !seen.has(n)).map((n) => byName.get(normW(n)));
        const all = [...loose ? extra : hits, ...loose ? hits : extra].filter(Boolean);
        out.works = {
          total: items.length,
          updatedAt: d?.updatedAt ? (/* @__PURE__ */ new Date(+d.updatedAt)).toISOString().slice(0, 10) : void 0,
          seedVer: d?.seedVer,
          ...q || cq ? {
            found: all.length,
            loose_match: loose || void 0,
            items: all.slice(0, lim).map((x) => ({
              cat: x.cat,
              name: x.name,
              unit: x.unit,
              price: +x.price || 0,
              crew_price: +x.price > 0 ? crewOf(+x.price, pct) : 0,
              alt: x.alt || void 0,
              src: x.src || void 0,
              as_written: viaAlias.get(x.name)
            }))
          } : { cats: cats(items) }
        };
        if (!d) out.works.note = "\u041F\u0440\u0430\u0439\u0441 \u0440\u043E\u0431\u0456\u0442 \u0443 \u0431\u0430\u0437\u0456 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E.";
      }
      if (kind !== "works") {
        const [cat, mp] = await Promise.all([sharded(c, "matcat", "items"), sharded(c, "matprices", "map")]);
        const items = cat.parts.flatMap((x) => Array.isArray(x) ? x : []);
        const prices = Object.assign({}, ...mp.parts.map((x) => x && typeof x === "object" ? x : {}));
        const list4 = [];
        const have = /* @__PURE__ */ new Set();
        for (const m of items) {
          const k = normName(m.name);
          have.add(k);
          const p = prices[k];
          const ok2 = p && +p.price > 0 && (!p.unit || !m.unit || normUnitP(p.unit) === normUnitP(m.unit));
          list4.push({
            cat: m.cat,
            name: m.name,
            unit: m.unit,
            price: ok2 ? +p.price : +m.price || 0,
            src: ok2 ? p.src || "\u043F\u0440\u0430\u0439\u0441 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0456\u0432" : "\u0434\u043E\u0432\u0456\u0434\u043D\u0438\u043A (\u043E\u0440\u0456\u0454\u043D\u0442\u043E\u0432\u043D\u043E)",
            date: ok2 && p.at ? (/* @__PURE__ */ new Date(+p.at)).toISOString().slice(0, 10) : void 0,
            catalog_price: ok2 && +m.price > 0 && +m.price !== +p.price ? +m.price : void 0,
            alt: m.alt || void 0
          });
        }
        for (const [k, p] of Object.entries(prices)) if (!have.has(k) && +p?.price > 0)
          list4.push({ cat: "\u0406\u043D\u0448\u0435 (\u043B\u0438\u0448\u0435 \u0432 \u0446\u0456\u043D\u0430\u0445)", name: k, unit: p.unit, price: +p.price, src: p.src || "\u043F\u0440\u0430\u0439\u0441 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0456\u0432", date: p.at ? (/* @__PURE__ */ new Date(+p.at)).toISOString().slice(0, 10) : void 0, note: p.title || void 0 });
        const { hits, loose } = pick2(list4, (x) => [x.name, x.alt, x.cat, x.note].join(" "));
        out.materials = {
          total: list4.length,
          with_actual_price: list4.filter((x) => x.src !== "\u0434\u043E\u0432\u0456\u0434\u043D\u0438\u043A (\u043E\u0440\u0456\u0454\u043D\u0442\u043E\u0432\u043D\u043E)").length,
          ...q || cq ? { found: hits.length, loose_match: loose || void 0, items: hits.slice(0, lim) } : { cats: cats(list4) }
        };
        if (!cat.head && !mp.head) out.materials.note = "\u041F\u0440\u0430\u0439\u0441 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0456\u0432 \u0443 \u0431\u0430\u0437\u0456 \u043D\u0435 \u0437\u043D\u0430\u0439\u0434\u0435\u043D\u043E.";
      }
      return out;
    }, "run")
  }
];
// src/normy.ts — кошторисні норми КНУ (РЕКНб/РЕКНр) і розрахунок кошторису за Настановою.
// Дані — з публічного репозиторію konsull1987-lab/oblik, тека normy/ (кешуються Cloudflare на годину).
var NORMY_RAW = "https://raw.githubusercontent.com/konsull1987-lab/oblik/main/normy/";
var _normyCache = new Map();
async function normyGet(path, asText) {
  const key = (asText ? "t:" : "j:") + path;
  if (_normyCache.has(key)) return _normyCache.get(key);
  const r = await fetch(NORMY_RAW + path.split("/").map(encodeURIComponent).join("/"), { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error("\u0411\u0430\u0437\u0430 \u043D\u043E\u0440\u043C \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430: " + path + " (" + r.status + ")");
  const v = asText ? await r.text() : await r.json();
  if (_normyCache.size > 40) _normyCache.clear();
  _normyCache.set(key, v);
  return v;
}
__name(normyGet, "normyGet");
var normyLow = /* @__PURE__ */ __name((s) => String(s || "").toLowerCase().replace(/ґ/g, "г").replace(/[’ʼ`]/g, "'"), "normyLow");
var ZB_RE = /^РЕКН[бр]-\d{1,2}$/;
function normyZb(z) {
  const s = String(z || "").trim().replace(/^рекн/i, "РЕКН").replace(/^РЕКНБ/, "РЕКНб").replace(/^РЕКНР/, "РЕКНр");
  if (!ZB_RE.test(s)) throw new Error("\u0437\u0431\u0456\u0440\u043D\u0438\u043A: \u0420\u0415\u041A\u041D\u0431-N \u0430\u0431\u043E \u0420\u0415\u041A\u041D\u0440-N, \u043D\u0430\u043F\u0440. \u0420\u0415\u041A\u041D\u0431-15");
  return s;
}
__name(normyZb, "normyZb");
function normyGradeCoef(P, g) {
  const k = P.labor.grade_coef, gg = Math.round(+g * 10) / 10, s = String(gg);
  if (k[s] !== void 0) return k[s];
  if (Number.isInteger(gg) && k[gg.toFixed(0)] !== void 0) return k[gg.toFixed(0)];
  const ks = Object.entries(k).map(([a, b]) => [+a, b]).sort((x, y) => x[0] - y[0]);
  for (let i = 0; i + 1 < ks.length; i++) if (ks[i][0] <= gg && gg <= ks[i + 1][0]) return ks[i][1] + (ks[i + 1][1] - ks[i][1]) * (gg - ks[i][0]) / (ks[i + 1][0] - ks[i][0]);
  return gg > ks[ks.length - 1][0] ? ks[ks.length - 1][1] : ks[0][1];
}
__name(normyGradeCoef, "normyGradeCoef");
var normyRate = /* @__PURE__ */ __name((P, g) => P.labor.monthly_wage / P.labor.hours_per_month * normyGradeCoef(P, g) / normyGradeCoef(P, P.labor.base_grade), "normyRate");
function normyMcode(c) {
  const [a, b] = String(c).split(/-(.*)/s);
  return b && /^\d+$/.test(b) ? a + "-" + String(+b).padStart(4, "0") : c;
}
__name(normyMcode, "normyMcode");
function normyKoef(KF, it) {
  let k = 1, main = 0;
  const notes = [];
  for (const code of it.k || []) {
    const [c, f] = String(code).split(":");
    const tab = c.startsWith("\u0413") ? KF["\u0420\u0415\u041A\u041D\u0431"] : KF["\u0420\u0415\u041A\u041D\u0440"];
    const e = tab[c];
    if (!e || typeof e !== "object") throw new Error("\u043D\u0435\u0432\u0456\u0434\u043E\u043C\u0438\u0439 \u043A\u043E\u0435\u0444\u0456\u0446\u0456\u0454\u043D\u0442 " + code);
    const kk = f ? 1 + (e.k - 1) * f.split(",").reduce((s, x) => s + (e.chastky?.[x] || 0), 0) : e.k;
    if (!e.razom) main++;
    k *= kk;
    notes.push(c + " \u041A=" + +kk.toFixed(4));
  }
  if (main > 1) throw new Error("\u041A\u0456\u043B\u044C\u043A\u0430 \u043E\u0441\u043D\u043E\u0432\u043D\u0438\u0445 \u043A\u043E\u0435\u0444\u0456\u0446\u0456\u0454\u043D\u0442\u0456\u0432 \u0443\u043C\u043E\u0432 \u043E\u0434\u043D\u043E\u0447\u0430\u0441\u043D\u043E \u043D\u0435 \u0437\u0430\u0441\u0442\u043E\u0441\u043E\u0432\u0443\u044E\u0442\u044C");
  if (it.remont) {
    k *= KF.remont_po_REKNb.k;
    notes.push("\u0440\u0435\u043C\u043E\u043D\u0442 \u0437\u0430 \u0420\u0415\u041A\u041D\u0431 \u041A=" + KF.remont_po_REKNb.k);
  }
  let nomat = false;
  if (it.demontazh) {
    const e = KF.demontazh[it.demontazh];
    if (!e) throw new Error("demontazh: metal, zb, derevo, vnutr \u0430\u0431\u043E zovn");
    k *= e.k;
    nomat = true;
    notes.push("\u0434\u0435\u043C\u043E\u043D\u0442\u0430\u0436 (" + e.n + ") \u041A=" + e.k);
  }
  return [k, notes.join("; "), nomat];
}
__name(normyKoef, "normyKoef");
var normyR2 = /* @__PURE__ */ __name((x) => Math.round(x * 100) / 100, "normyR2");
async function normyCalc(a) {
  const [P, MG, MAT, KF] = await Promise.all([normyGet("tsiny/params.json"), normyGet("tsiny/mashgod_min.json"), normyGet("tsiny/materialy_min.json"), normyGet("tsiny/koef.json")]);
  const items = Array.isArray(a.items) ? a.items : [];
  if (!items.length) throw new Error("items: \u0441\u043F\u0438\u0441\u043E\u043A \u0440\u043E\u0431\u0456\u0442 [{zb, c, q}]");
  if (items.length > 300) throw new Error("\u043D\u0435 \u0431\u0456\u043B\u044C\u0448\u0435 300 \u043F\u043E\u0437\u0438\u0446\u0456\u0439 \u0437\u0430 \u0440\u0430\u0437");
  const vatp = a.vat_payer === void 0 ? !!P.overheads.vat_payer : !!a.vat_payer;
  const Mp = P.materials, ciny = a.ciny || {};
  const kmat = (1 + Mp.transport_pct / 100) * (1 + Mp.zsv_pct / 100) / (vatp && Mp.prices_include_vat ? 1.2 : 1);
  const dbs = {};
  for (const it of items) {
    const zb = normyZb(it.zb);
    if (!dbs[zb]) dbs[zb] = normyGet(zb + ".json");
  }
  for (const z of Object.keys(dbs)) dbs[z] = await dbs[z];
  const rows = [], miss = [], T = { zp: 0, mash: 0, mash_zp: 0, mat: 0 };
  for (const it of items) {
    const zb = normyZb(it.zb), d = dbs[zb], c = String(it.c || "").trim();
    const n = d.norms.find((x) => x.c === c);
    if (!n) throw new Error("\u043D\u0435\u043C\u0430\u0454 \u043D\u043E\u0440\u043C\u0438 " + zb + " " + c);
    const q = +it.q;
    if (!(q > 0)) throw new Error(zb + " " + c + ": q \u2014 \u043E\u0431\u0441\u044F\u0433 \u0443 \u043E\u0434\u0438\u043D\u0438\u0446\u044F\u0445 \u043D\u043E\u0440\u043C\u0438 (> 0)");
    const g = n.r || P.labor.base_grade, rate = normyRate(P, g);
    const [kk, knote, nomat] = normyKoef(KF, it);
    const zp = (n.l || 0) * q * rate * kk;
    let mash = 0, mzp = 0, mat = 0, lab3 = 0;
    const det = [];
    for (const x of n.x) {
      const k = x[0], qq = x[1], fl = x[2] || "", [nm, u] = d.res[k], code = k.split("|")[0];
      if (qq === null || qq === void 0) {
        det.push([code, nm, u, null, null, null, "\u043D\u0435\u043C\u0430\u0454 \u043A\u0456\u043B\u044C\u043A\u043E\u0441\u0442\u0456 \u0432 \u043D\u043E\u0440\u043C\u0456"]);
        continue;
      }
      let Q = qq * q;
      if (code === "3" || u === "\u043C\u0430\u0448.\u0433\u043E\u0434") Q *= kk;
      if (code === "3") lab3 = Q;
      if (code === "1" || code === "2" || code === "3") continue;
      if (u === "\u043C\u0430\u0448.\u0433\u043E\u0434") {
        const m = MG.m[normyMcode(code)] || MG.m[code];
        if (!m) {
          miss.push(c + ": \u043C\u0430\u0448\u0438\u043D\u0430 " + code + " " + nm);
          det.push([code, nm, u, Q, null, null, "\u043D\u0435\u043C\u0430\u0454 \u0432 \u0420\u041A\u041D\u0415\u041C"]);
          continue;
        }
        if (fl.includes("e")) {
          mat += Q * m[2];
          det.push([code, nm, u, Q, m[2], normyR2(Q * m[2]), "\u0434\u043E\u0432\u0456\u0434\u043A\u043E\u0432\u043E: \u043B\u0438\u0448\u0435 \u0435\u043D\u0435\u0440\u0433\u043E\u043D\u043E\u0441\u0456\u0457 \u2192 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438"]);
        } else {
          mash += Q * m[0];
          mzp += Q * m[1];
          det.push([code, nm, u, Q, m[0], normyR2(Q * m[0]), "\u043C\u0430\u0448.\u0433\u043E\u0434", m[1]]);
        }
        continue;
      }
      if (nomat) continue;
      let pm = MAT[k], qual = pm && pm[1];
      if (ciny[k] !== void 0) {
        pm = [+ciny[k]];
        qual = "\u0446\u0456\u043D\u0430 \u0437 \u0437\u0430\u043F\u0438\u0442\u0443";
      }
      if (!pm) {
        miss.push(c + ": " + nm + " (" + u + ") \u2014 \u043A\u043B\u044E\u0447 \xAB" + k + "\xBB");
        det.push([code, nm, u, Q, null, null, "\u041D\u0415\u041C\u0410\u0404 \u0426\u0406\u041D\u0418"]);
        continue;
      }
      const pr = pm[0] * kmat;
      mat += Q * pr;
      det.push([code, nm, u, Q, normyR2(pr), normyR2(Q * pr), qual]);
    }
    const unit = String(d.groups[n.g]?.v || "").replace("\u043C\u0417", "\u043C3");
    rows.push({ zb, c, n: n.n, unit, q, lab_h: normyR2((n.l || 0) * q * kk), lab3_h: normyR2(lab3), grade: g, rate: normyR2(rate), k: +kk.toFixed(4), k_note: knote, zp: normyR2(zp), mash: normyR2(mash), mash_zp: normyR2(mzp), mat: normyR2(mat), pr: normyR2(zp + mash + mat), det });
    T.zp += zp; T.mash += mash; T.mash_zp += mzp; T.mat += mat;
  }
  const O = P.overheads, pv = T.zp + T.mash + T.mat, pct = /* @__PURE__ */ __name((nm, def) => a[nm] === void 0 ? def : +a[nm], "pct");
  const zvv = pv * pct("zvv_pct", O.zvv_pct) / 100, adm = pv * pct("adm_pct", O.adm_pct) / 100, prib = pv * pct("profit_pct", O.profit_pct) / 100, riz = pv * pct("risk_pct", O.risk_pct || 0) / 100;
  const bez = pv + zvv + adm + prib + riz, vat = vatp ? bez * 0.2 : 0;
  const S = { pryami: pv, zp: T.zp, mash: T.mash, mash_zp: T.mash_zp, mat: T.mat, zvv, adm, prybutok: prib, ryzyky: riz, bez_pdv: bez, pdv: vat, razom: bez + vat };
  for (const k of Object.keys(S)) S[k] = normyR2(S[k]);
  return { name: a.name || "", date: P.date, params: { ZP_3_8: P.labor.monthly_wage, hours: P.labor.hours_per_month, kmat: +kmat.toFixed(4), vat_payer: vatp, transport_pct: Mp.transport_pct, zsv_pct: Mp.zsv_pct }, rows, sum: S, missing: miss };
}
__name(normyCalc, "normyCalc");
var NORMY_TOOLS = [
  {
    name: "oblik_normy_find",
    description: "\u041F\u043E\u0448\u0443\u043A \u0434\u0435\u0440\u0436\u0430\u0432\u043D\u0438\u0445 \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441\u043D\u0438\u0445 \u043D\u043E\u0440\u043C (\u041A\u041D\u0423 \u0420\u0415\u041A\u041D\u0431 \u2014 \u043D\u043E\u0432\u0435 \u0431\u0443\u0434\u0456\u0432\u043D\u0438\u0446\u0442\u0432\u043E, \u0420\u0415\u041A\u041D\u0440 \u2014 \u0440\u0435\u043C\u043E\u043D\u0442) \u0437\u0430 \u0441\u043B\u043E\u0432\u0430\u043C\u0438 \u0432 \u043D\u0430\u0437\u0432\u0456 (\u043A\u043E\u0436\u043D\u0435 \u0441\u043B\u043E\u0432\u043E \u2014 \u043E\u0441\u043D\u043E\u0432\u0430, \u043D\u0430\u043F\u0440. \xAB\u0448\u0442\u0443\u043A\u0430\u0442\u0443\u0440 \u0446\u0435\u043C\u0435\u043D\u0442\u043D\u043E-\u0432\u0430\u043F\u043D \u0441\u0442\u0456\u043D\xBB). \u041F\u043E\u0432\u0435\u0440\u0442\u0430\u0454 \u0437\u0431\u0456\u0440\u043D\u0438\u043A, \u0448\u0438\u0444\u0440, \u043D\u0430\u0437\u0432\u0443, \u043E\u0434\u0438\u043D\u0438\u0446\u044E \u043D\u043E\u0440\u043C\u0438. \u0428\u0438\u0444\u0440\u0438 \u0420\u0415\u041A\u041D\u0431 \u0456 \u0420\u0415\u041A\u041D\u0440 \u0437\u0431\u0456\u0433\u0430\u044E\u0442\u044C\u0441\u044F \u2014 \u0437\u0430\u0432\u0436\u0434\u0438 \u043D\u0430\u0437\u0438\u0432\u0430\u0439\u0442\u0435 \u0437\u0431\u0456\u0440\u043D\u0438\u043A. \u041D\u0430\u0437\u0432\u0438 \u0420\u0415\u041A\u041D\u0440 \u0456\u043D\u043A\u043E\u043B\u0438 \u043D\u0435\u0442\u043E\u0447\u043D\u0456.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "\u043E\u0441\u043D\u043E\u0432\u0438 \u0441\u043B\u0456\u0432 \u0437 \u043D\u0430\u0437\u0432\u0438 \u0440\u043E\u0431\u043E\u0442\u0438" },
      zb: { type: "string", description: "\u0437\u0431\u0456\u0440\u043D\u0438\u043A, \u043D\u0430\u043F\u0440. \u0420\u0415\u041A\u041D\u0431-15 \u0430\u0431\u043E \u0420\u0415\u041A\u041D\u0440-12 (\u043D\u0435\u043E\u0431\u043E\u0432'\u044F\u0437\u043A\u043E\u0432\u043E)" },
      limit: { type: "number", description: "\u0434\u043E 60, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C 20" }
    }, required: ["query"] },
    run: /* @__PURE__ */ __name(async (a) => {
      const ws = normyLow(a.query).match(/[\p{L}\d'-]+/gu)?.map((w) => w.slice(0, 6)) || [];
      if (!ws.length) throw new Error("query: \u0441\u043B\u043E\u0432\u0430 \u0437 \u043D\u0430\u0437\u0432\u0438 \u0440\u043E\u0431\u043E\u0442\u0438");
      const zb = a.zb ? normyZb(a.zb) : null, lim = Math.min(60, Math.max(1, +a.limit || 20));
      let idx = _normyCache.get("idx:poshuk");
      if (!idx) {
        const txt = await normyGet("poshuk.tsv", true);
        idx = { lines: txt.split("\n"), low: normyLow(txt).split("\n") };
        _normyCache.delete("t:poshuk.tsv");
        _normyCache.set("idx:poshuk", idx);
      }
      const out = [];
      let total = 0;
      for (let i = 0; i < idx.low.length; i++) {
        const low = idx.low[i];
        if (!low || zb && !idx.lines[i].startsWith(zb + "\t")) continue;
        let ok = true;
        for (const w of ws) if (low.indexOf(w) < 0) { ok = false; break; }
        if (!ok) continue;
        total++;
        if (out.length < lim) {
          const [z, c, n, u] = idx.lines[i].split("\t");
          out.push({ zb: z, c, n, unit: u });
        }
      }
      return { found: total, shown: out.length, items: out };
    }, "run")
  },
  {
    name: "oblik_norma",
    description: "\u0421\u043A\u043B\u0430\u0434 \u043E\u0434\u043D\u0456\u0454\u0457 \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441\u043D\u043E\u0457 \u043D\u043E\u0440\u043C\u0438: \u0442\u0440\u0443\u0434\u043E\u0432\u0438\u0442\u0440\u0430\u0442\u0438, \u0440\u043E\u0437\u0440\u044F\u0434, \u043C\u0430\u0448\u0438\u043D\u0438, \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 \u0437 \u043A\u0456\u043B\u044C\u043A\u0456\u0441\u0442\u044E \u043D\u0430 \u043E\u0434\u0438\u043D\u0438\u0446\u044E \u043D\u043E\u0440\u043C\u0438 \u0456 \u043F\u043E\u0442\u043E\u0447\u043D\u043E\u044E \u0446\u0456\u043D\u043E\u044E (\u043A\u0430\u0442\u0430\u043B\u043E\u0433 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB, \u043E\u0440\u0435\u043D\u0434\u0430 \u0442\u0435\u0445\u043D\u0456\u043A\u0438), \u0441\u043A\u043B\u0430\u0434 \u0440\u043E\u0431\u0456\u0442 \u0433\u0440\u0443\u043F\u0438 \u0456 \u0432\u0430\u0440\u0442\u0456\u0441\u0442\u044C \u043E\u0434\u0438\u043D\u0438\u0446\u0456 \u043D\u043E\u0440\u043C\u0438 (\u043F\u0440\u044F\u043C\u0456 \u0432\u0438\u0442\u0440\u0430\u0442\u0438).",
    inputSchema: { type: "object", properties: {
      zb: { type: "string", description: "\u0437\u0431\u0456\u0440\u043D\u0438\u043A, \u043D\u0430\u043F\u0440. \u0420\u0415\u041A\u041D\u0431-15" },
      c: { type: "string", description: "\u0448\u0438\u0444\u0440 \u043D\u043E\u0440\u043C\u0438, \u043D\u0430\u043F\u0440. 15-36-2" },
      vat_payer: { type: "boolean", description: "\u0447\u0438 \u043F\u043B\u0430\u0442\u043D\u0438\u043A \u041F\u0414\u0412 (\u0442\u043E\u0434\u0456 \u0446\u0456\u043D\u0438 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0456\u0432 \u0431\u0435\u0437 \u041F\u0414\u0412)" }
    }, required: ["zb", "c"] },
    run: /* @__PURE__ */ __name(async (a) => {
      const zb = normyZb(a.zb), d = await normyGet(zb + ".json"), c = String(a.c || "").trim();
      const n = d.norms.find((x) => x.c === c);
      if (!n) throw new Error("\u043D\u0435\u043C\u0430\u0454 \u043D\u043E\u0440\u043C\u0438 " + zb + " " + c);
      const r = await normyCalc({ items: [{ zb, c, q: 1 }], vat_payer: a.vat_payer });
      const row = r.rows[0], gr = d.groups[n.g] || {};
      return { zb, c, n: n.n, unit: row.unit, sklad_robit: gr.s || "", zbirnyk: d.title, grade: row.grade, lab_h: row.lab_h, lab3_h: row.lab3_h, rate: row.rate,
        pryami_na_odynyciu: row.pr, zp: row.zp, mash: row.mash, mat: row.mat, resursy: row.det.map(([code, nm, u, q, p, s, note]) => ({ code, nm, u, q, price: p, sum: s, note })), missing: r.missing, date: r.date };
    }, "run")
  },
  {
    name: "oblik_koshtorys",
    description: "\u0420\u043E\u0437\u0440\u0430\u0445\u0443\u043D\u043E\u043A \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441\u0443 \u0437\u0430 \u0434\u0435\u0440\u0436\u0430\u0432\u043D\u0438\u043C\u0438 \u043D\u043E\u0440\u043C\u0430\u043C\u0438 \u0456 \u041D\u0430\u0441\u0442\u0430\u043D\u043E\u0432\u043E\u044E (\u043D\u0430\u043A\u0430\u0437 \u2116 281): \u043F\u0440\u044F\u043C\u0456 \u0432\u0438\u0442\u0440\u0430\u0442\u0438 (\u0417\u041F \u0437\u0430 \u0440\u043E\u0437\u0440\u044F\u0434\u043E\u043C, \u043C\u0430\u0448\u0438\u043D\u0438, \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 + \u0442\u0440\u0430\u043D\u0441\u043F\u043E\u0440\u0442 \u0456 \u0437\u0430\u0433\u043E\u0442.-\u0441\u043A\u043B\u0430\u0434\u0441\u044C\u043A\u0456), \u0437\u0430\u0433\u0430\u043B\u044C\u043D\u043E\u0432\u0438\u0440\u043E\u0431\u043D\u0438\u0447\u0456 10 %, \u0430\u0434\u043C\u0456\u043D 3 %, \u043F\u0440\u0438\u0431\u0443\u0442\u043E\u043A 15 % \u0432\u0456\u0434 \u043F\u0440\u044F\u043C\u0438\u0445, \u041F\u0414\u0412. items: [{zb, c, q}] \u2014 q \u0443 \u043E\u0434\u0438\u043D\u0438\u0446\u044F\u0445 \u043D\u043E\u0440\u043C\u0438 (100 \u043C2 \u2192 150 \u043C2 = 1,5); \u043D\u0435\u043E\u0431\u043E\u0432'\u044F\u0437\u043A\u043E\u0432\u043E k (\u043A\u043E\u0435\u0444\u0456\u0446\u0456\u0454\u043D\u0442\u0438 \u0443\u043C\u043E\u0432: \u04131.1\u2026\u04131.8 \u0434\u043B\u044F \u0420\u0415\u041A\u041D\u0431, \u04111.1\u2026\u04111.8 \u0434\u043B\u044F \u0420\u0415\u041A\u041D\u0440, \u0447\u0430\u0441\u0442\u043A\u0438 \u043F.7/8 \u044F\u043A \xAB\u04131.7:\u0432\xBB), demontazh (metal|zb|derevo|vnutr|zovn), remont (true \u2014 \u0440\u0435\u043C\u043E\u043D\u0442 \u0437\u0430 \u043D\u043E\u0440\u043C\u0430\u043C\u0438 \u0420\u0415\u041A\u041D\u0431, \u041A 1,15). ciny \u2014 \u0441\u0432\u043E\u0457 \u0446\u0456\u043D\u0438 \u0440\u0435\u0441\u0443\u0440\u0441\u0456\u0432 {\xAB\u043A\u043B\u044E\u0447\xBB: \u0433\u0440\u043D \u0437\u0430 \u043E\u0434\u0438\u043D\u0438\u0446\u044E \u043D\u043E\u0440\u043C\u0438} \u0434\u043B\u044F \u043F\u043E\u0437\u0438\u0446\u0456\u0439 \u0437 missing. \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 (rows, sum, missing) \u2014 \u0446\u0435 \u0432\u0445\u0456\u0434 \u0434\u043B\u044F \u0444\u043E\u0440\u043C Excel: \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u0438\u0439 \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441, \u0432\u0456\u0434\u043E\u043C\u0456\u0441\u0442\u044C \u0440\u0435\u0441\u0443\u0440\u0441\u0456\u0432, \u0434\u043E\u0433\u043E\u0432\u0456\u0440\u043D\u0430 \u0446\u0456\u043D\u0430, \u041A\u0411-2\u0432, \u041A\u0411-3 (\u0441\u043A\u0440\u0438\u043F\u0442 normy/tools/kb_forms.py \u0443 \u0440\u0435\u043F\u043E\u0437\u0438\u0442\u043E\u0440\u0456\u0457 konsull1987-lab/oblik). \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0438 \u2014 \u0432\u0456\u0434 \u0456\u043C\u0435\u043D\u0456 \u0444\u0456\u0440\u043C\u0438, \u043D\u0435 \u0432\u0438\u0434\u0430\u0432\u0430\u0442\u0438 \u0437\u0430 \u0410\u0412\u041A.",
    inputSchema: { type: "object", properties: {
      name: { type: "string" },
      items: { type: "array", items: { type: "object", properties: {
        zb: { type: "string" }, c: { type: "string" }, q: { type: "number" },
        k: { type: "array", items: { type: "string" } }, demontazh: { type: "string" }, remont: { type: "boolean" }
      }, required: ["zb", "c", "q"] } },
      vat_payer: { type: "boolean", description: "\u0447\u0438 \u043F\u043B\u0430\u0442\u043D\u0438\u043A \u041F\u0414\u0412 \u0444\u0456\u0440\u043C\u0430/\u0424\u041E\u041F, \u0447\u0435\u0440\u0435\u0437 \u044F\u043A\u0443 \u043F\u043E\u0434\u0430\u0454\u0442\u044C\u0441\u044F \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441" },
      ciny: { type: "object", description: "{\xAB\u043A\u043E\u0434|\u043E\u0434\u0438\u043D\u0438\u0446\u044F\xBB: \u0446\u0456\u043D\u0430}" },
      details: { type: "boolean", description: "\u0434\u043E\u0434\u0430\u0442\u0438 \u0440\u043E\u0437\u043A\u043B\u0430\u0434 \u0440\u0435\u0441\u0443\u0440\u0441\u0456\u0432 \u043F\u043E \u043A\u043E\u0436\u043D\u0456\u0439 \u043F\u043E\u0437\u0438\u0446\u0456\u0457 (\u043F\u043E\u0442\u0440\u0456\u0431\u043D\u043E \u0434\u043B\u044F \u0444\u043E\u0440\u043C Excel)" },
      zvv_pct: { type: "number" }, adm_pct: { type: "number" }, profit_pct: { type: "number" }, risk_pct: { type: "number" }
    }, required: ["items"] },
    run: /* @__PURE__ */ __name(async (a) => {
      const r = await normyCalc(a);
      if (!a.details) for (const x of r.rows) delete x.det;
      return r;
    }, "run")
  }
];

var TOOLS = [...BASE_TOOLS, ...EXTRA, ...TG_TOOLS, ...CONTACT_TOOLS, ...PRICE_TOOLS, ...NORMY_TOOLS];

// src/mcp.ts
var PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
var json = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }), "json");
async function handle(msg, ctx) {
  const { id, method, params } = msg || {};
  const ok2 = /* @__PURE__ */ __name((result) => ({ jsonrpc: "2.0", id, result }), "ok");
  const err2 = /* @__PURE__ */ __name((code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }), "err");
  if (!method) return err2(-32600, "Invalid request");
  if (id === void 0 || id === null) return null;
  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return ok2({
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "oblik", title: "\u041E\u0431\u043B\u0456\u043A", version: "0.5.0" },
        instructions: "\u0417\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043E\u043A \xAB\u041E\u0431\u043B\u0456\u043A\xBB \u0431\u0443\u0434\u0456\u0432\u0435\u043B\u044C\u043D\u043E\u0457 \u0444\u0456\u0440\u043C\u0438 (\u041F\u043E\u043B\u0442\u0430\u0432\u0430). \u0414\u0430\u0442\u0438 YYYY-MM-DD \u0437\u0430 \u041A\u0438\u0454\u0432\u043E\u043C. base: trio \u2014 \u0441\u043F\u0456\u043B\u044C\u043D\u0430 \u0431\u0430\u0437\u0430 \u043D\u0430 \u0442\u0440\u044C\u043E\u0445, duo \u2014 \u043E\u0431\u0449\u0430\u043A \u043D\u0430 \u0434\u0432\u043E\u0445. \u041F\u0435\u0440\u0435\u0434 \u0441\u0442\u0432\u043E\u0440\u0435\u043D\u043D\u044F\u043C \u0437\u043D\u0430\u0439\u0434\u0456\u0442\u044C \u043E\u0431'\u0454\u043A\u0442 \u0447\u0438 \u043B\u044E\u0434\u0438\u043D\u0443 \u043F\u043E\u0448\u0443\u043A\u043E\u043C \u0456 \u043F\u0435\u0440\u0435\u043F\u0438\u0442\u0430\u0439\u0442\u0435, \u044F\u043A\u0449\u043E \u0437\u0431\u0456\u0433\u0456\u0432 \u043A\u0456\u043B\u044C\u043A\u0430. \u0413\u0440\u043E\u0448\u0456 (\u043D\u0430\u0440\u0430\u0445\u0443\u0432\u0430\u043D\u043D\u044F, \u0432\u0438\u043F\u043B\u0430\u0442\u0438, \u043F\u0440\u0438\u0445\u0456\u0434, \u0437\u043C\u0456\u043D\u0438 \u0439 \u0432\u0438\u0434\u0430\u043B\u0435\u043D\u043D\u044F \u0437\u0430\u043F\u0438\u0441\u0456\u0432) \u0437\u0430\u043F\u0438\u0441\u0443\u0439\u0442\u0435 \u043B\u0438\u0448\u0435 \u043F\u0456\u0441\u043B\u044F \u0442\u043E\u0433\u043E, \u044F\u043A \u043D\u0430\u0437\u0432\u0430\u043B\u0438 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u0441\u0443\u043C\u0443, \u043B\u044E\u0434\u0438\u043D\u0443, \u043E\u0431'\u0454\u043A\u0442 \u0456 \u0434\u0430\u0442\u0443 \u0439 \u043E\u0442\u0440\u0438\u043C\u0430\u043B\u0438 \u0439\u043E\u0433\u043E \u0437\u0433\u043E\u0434\u0443. \u041F\u043E\u0432\u0456\u0434\u043E\u043C\u043B\u0435\u043D\u043D\u044F \u0432 Telegram (oblik_tg_send) \u043D\u0430\u0434\u0441\u0438\u043B\u0430\u0439\u0442\u0435 \u043B\u0438\u0448\u0435 \u043F\u0456\u0441\u043B\u044F \u0442\u043E\u0433\u043E, \u044F\u043A \u043F\u043E\u043A\u0430\u0437\u0430\u043B\u0438 \u043A\u043E\u0440\u0438\u0441\u0442\u0443\u0432\u0430\u0447\u0443 \u0442\u043E\u0447\u043D\u0438\u0439 \u0442\u0435\u043A\u0441\u0442 \u0456 \u043E\u0442\u0440\u0438\u043C\u0443\u0432\u0430\u0447\u0430 \u0439 \u043E\u0442\u0440\u0438\u043C\u0430\u043B\u0438 \u0439\u043E\u0433\u043E \xAB\u0442\u0430\u043A\xBB."
      });
    }
    case "ping":
      return ok2({});
    case "tools/list":
      return ok2({ tools: TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: { readOnlyHint: !t.write, destructiveHint: /delete|edit|update/.test(t.name), openWorldHint: false }
      })) });
    case "tools/call": {
      const t = TOOLS.find((x) => x.name === params?.name);
      if (!t) return err2(-32602, "\u041D\u0435\u0432\u0456\u0434\u043E\u043C\u0430 \u0434\u0456\u044F: " + params?.name);
      try {
        const res = await t.run(params?.arguments || {}, ctx);
        return ok2({ content: [{ type: "text", text: JSON.stringify(res, null, 1) }], structuredContent: Array.isArray(res) ? { items: res } : res });
      } catch (e) {
        return ok2({ content: [{ type: "text", text: "\u041F\u043E\u043C\u0438\u043B\u043A\u0430: " + String(e?.message || e) }], isError: true });
      }
    }
    default:
      return err2(-32601, "Method not found: " + method);
  }
}
__name(handle, "handle");
var mcpHandler = {
  async fetch(request, env, ctx) {
    if (request.method === "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
    if (request.method === "DELETE") return new Response(null, { status: 204 });
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
    const props = ctx.props;
    if (!props?.email) return json({ error: "unauthorized" }, 401);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
    }
    const c = { fs: new Fs(env), props, env: { ...env, ORIGIN: new URL(request.url).origin } };
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => handle(m, c)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const r = await handle(body, c);
    return r ? json(r) : new Response(null, { status: 202 });
  }
};

// src/index.ts
var list3 = /* @__PURE__ */ __name((s) => String(s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean), "list");
var html = /* @__PURE__ */ __name((t, status = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;padding:24px">${t}</body>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } }), "html");
function redirectAllowed(uri, env) {
  try {
    const h = new URL(uri).hostname;
    const ok2 = list3(env.ALLOWED_REDIRECT_HOSTS).length ? list3(env.ALLOWED_REDIRECT_HOSTS) : ["claude.ai", "claude.com"];
    return new URL(uri).protocol === "https:" && ok2.some((d) => h === d || h.endsWith("." + d));
  } catch {
    return false;
  }
}
__name(redirectAllowed, "redirectAllowed");
var authHandler = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") return html("\u041A\u043E\u043D\u0435\u043A\u0442\u043E\u0440 \xAB\u041E\u0431\u043B\u0456\u043A\xBB \u0434\u043B\u044F Claude \u043F\u0440\u0430\u0446\u044E\u0454.");
    if (url.pathname === "/tg") return tgWebhook(request, env);
    if (url.pathname === "/authorize") {
      const req = await env.OAUTH_PROVIDER.parseAuthRequest(request);
      if (!redirectAllowed(req.redirectUri, env)) return html("\u0426\u0435\u0439 \u0437\u0430\u0441\u0442\u043E\u0441\u0443\u043D\u043E\u043A \u043D\u0435 \u043C\u043E\u0436\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u0442\u0438\u0441\u044F \u0434\u043E \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB.", 400);
      const state = crypto.randomUUID();
      await env.OAUTH_KV.put("st:" + state, JSON.stringify(req), { expirationTtl: 600 });
      const g = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      g.search = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: url.origin + "/callback",
        response_type: "code",
        scope: ["openid", "email", "profile", ...CONTACT_SCOPES].join(" "),
        state,
        prompt: "consent select_account",
        access_type: "offline",
        include_granted_scopes: "true"
      }).toString();
      return Response.redirect(g.toString(), 302);
    }
    if (url.pathname === "/callback") {
      const state = url.searchParams.get("state") || "";
      const code = url.searchParams.get("code") || "";
      const saved = state && await env.OAUTH_KV.get("st:" + state);
      if (!saved || !code) return html("\u0412\u0445\u0456\u0434 \u043D\u0435 \u0432\u0434\u0430\u0432\u0441\u044F \u0430\u0431\u043E \u0437\u0430\u0441\u0442\u0430\u0440\u0456\u0432. \u0421\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u043F\u0456\u0434'\u0454\u0434\u043D\u0430\u0442\u0438\u0441\u044F \u0449\u0435 \u0440\u0430\u0437.", 400);
      await env.OAUTH_KV.delete("st:" + state);
      const tr = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + "/callback", grant_type: "authorization_code" })
      });
      if (!tr.ok) return html("Google \u043D\u0435 \u043F\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0432 \u0432\u0445\u0456\u0434.", 400);
      const tok = await tr.json();
      const ui = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + tok.access_token } });
      if (!ui.ok) return html("\u041D\u0435 \u0432\u0434\u0430\u043B\u043E\u0441\u044F \u043E\u0442\u0440\u0438\u043C\u0430\u0442\u0438 \u0434\u0430\u043D\u0456 \u0430\u043A\u0430\u0443\u043D\u0442\u0430 Google.", 400);
      const u = await ui.json();
      const email = String(u.email || "").toLowerCase();
      if (!u.email_verified || !list3(env.ALLOWED_EMAILS).includes(email)) return html("\u0426\u044C\u043E\u043C\u0443 \u0430\u043A\u0430\u0443\u043D\u0442\u0443 Google \u0434\u043E\u0441\u0442\u0443\u043F \u0434\u043E \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB \u0447\u0435\u0440\u0435\u0437 Claude \u043D\u0435 \u043D\u0430\u0434\u0430\u043D\u043E.", 403);
      const req = JSON.parse(saved);
      const props = { email, name: u.name || "", duo: list3(env.DUO_EMAILS).includes(email), gRefresh: tok.refresh_token || void 0, gScopes: String(tok.scope || "") };
      const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({ request: req, userId: encodeURIComponent(email), metadata: { email }, scope: req.scope || [], props });
      return Response.redirect(redirectTo, 302);
    }
    return new Response("Not found", { status: 404 });
  }
};
var provider = null;
var providerOrigin = "";
function getProvider(origin) {
  if (!provider || providerOrigin !== origin) {
    providerOrigin = origin;
    provider = new oauth_provider_default({
      apiRoute: "/mcp",
      apiHandler: mcpHandler,
      defaultHandler: authHandler,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/token",
      clientRegistrationEndpoint: "/register",
      accessTokenTTL: 3600,
      resourceMetadata: { resource: origin + "/mcp", resource_name: "\u041E\u0431\u043B\u0456\u043A" }
    });
  }
  return provider;
}
__name(getProvider, "getProvider");
var index_default = {
  fetch(request, env, ctx) {
    return getProvider(new URL(request.url).origin.toLowerCase()).fetch(request, env, ctx);
  }
};
export {
  index_default as default
};

