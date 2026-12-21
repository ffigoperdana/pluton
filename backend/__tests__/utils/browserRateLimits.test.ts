import { readFileSync } from 'node:fs';
import path from 'node:path';
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import {
	API_RATE_LIMIT_CODE,
	AUTH_RATE_LIMIT_CODE,
	SETUP_RATE_LIMIT_CODE,
	createAuthLimiter,
	createBrowserApiLimiter,
	createSetupLimiter,
} from '../../src/utils/browserRateLimits';

function limitedApp(limiter: RequestHandler) {
	const app = express();
	app.use('/api/', limiter);
	app.get('/api/plans', (_req, res) => {
		res.json({ success: true });
	});
	return app;
}

describe('browser API rate limits', () => {
	it.each([
		[
			'shared API',
			createBrowserApiLimiter(2),
			API_RATE_LIMIT_CODE,
			/Too many requests from this address/,
		],
		['setup', createSetupLimiter(2), SETUP_RATE_LIMIT_CODE, /Too many setup attempts/],
		['sign-in', createAuthLimiter(2), AUTH_RATE_LIMIT_CODE, /Too many sign-in attempts/],
	])(
		'the %s limit answers JSON with its code and when to retry',
		async (_name, limiter, code, error) => {
			const app = limitedApp(limiter);
			await request(app).get('/api/plans').expect(200);
			await request(app).get('/api/plans').expect(200);
			const refused = await request(app).get('/api/plans').expect(429);
			expect(refused.headers['content-type']).toMatch(/application\/json/);
			expect(refused.body).toEqual({ success: false, code, error: expect.stringMatching(error) });
			expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
			expect(refused.headers['x-ratelimit-limit']).toBeUndefined();
		}
	);

	it('keeps the shared limit at 1000 requests per 15 minutes per address', async () => {
		const response = await request(limitedApp(createBrowserApiLimiter()))
			.get('/api/plans')
			.expect(200);
		expect(response.headers['ratelimit-limit']).toBe('1000');
		expect(Number(response.headers['ratelimit-reset'])).toBeGreaterThan(14 * 60);
	});

	it('counts each address separately', async () => {
		const app = express();
		app.set('trust proxy', 1);
		app.use('/api/', createBrowserApiLimiter(1));
		app.get('/api/plans', (_req, res) => {
			res.json({ success: true });
		});
		await request(app).get('/api/plans').set('X-Forwarded-For', '192.0.2.10').expect(200);
		await request(app).get('/api/plans').set('X-Forwarded-For', '192.0.2.10').expect(429);
		await request(app).get('/api/plans').set('X-Forwarded-For', '192.0.2.11').expect(200);
	});

	it('is the limiter the server mounts on /api, /api/setup and sign-in', () => {
		const source = readFileSync(path.join(__dirname, '../../src/createApp.ts'), 'utf8');
		expect(source).toContain('const apiLimiter = createBrowserApiLimiter();');
		expect(source).toContain('const setupLimiter = createSetupLimiter();');
		expect(source).toContain('const authLimiter = createAuthLimiter();');
		expect(source).not.toMatch(/\brateLimit\(/);
	});
});
