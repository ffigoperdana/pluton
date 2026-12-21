import rateLimit from 'express-rate-limit';

/**
 * Codes of the per-address limits in front of the browser API. The answers are
 * JSON like every other API error, so the UI can tell this server's shared
 * limit (pause every request until Retry-After) from a feature's own 429 and
 * from a proxy's HTML page. express-rate-limit's default answer was plain text,
 * which the UI showed as `Unexpected token 'T'`.
 */
export const API_RATE_LIMIT_CODE = 'api-rate-limited';
export const SETUP_RATE_LIMIT_CODE = 'setup-rate-limited';
export const AUTH_RATE_LIMIT_CODE = 'auth-rate-limited';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

function limiter(max: number, code: string, error: string, windowMs = FIFTEEN_MINUTES) {
	return rateLimit({
		windowMs,
		max,
		standardHeaders: true,
		legacyHeaders: false,
		message: { success: false, code, error },
	});
}

/** Every browser API route, per address: 1000 requests per 15 minutes. */
export const createBrowserApiLimiter = (max = 1000, windowMs?: number) =>
	limiter(
		max,
		API_RATE_LIMIT_CODE,
		'Too many requests from this address. Wait until the limit resets before trying again.',
		windowMs
	);

/** Unauthenticated setup routes: 10 attempts per 15 minutes. */
export const createSetupLimiter = (max = 10, windowMs?: number) =>
	limiter(
		max,
		SETUP_RATE_LIMIT_CODE,
		'Too many setup attempts. Wait 15 minutes before trying again.',
		windowMs
	);

/** Sign-in and verification: 10 attempts per 15 minutes, against password guessing. */
export const createAuthLimiter = (max = 10, windowMs?: number) =>
	limiter(
		max,
		AUTH_RATE_LIMIT_CODE,
		'Too many sign-in attempts. Wait 15 minutes before trying again.',
		windowMs
	);
