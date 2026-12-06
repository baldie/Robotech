import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { APP, buildAppJwt } from './app-token.ts';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();

const decode = (part: string): Record<string, unknown> =>
	JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;

describe('buildAppJwt', () => {
	it('signs an RS256 JWT GitHub accepts: iss, backdated iat, exp under 10 minutes', () => {
		const jwt = buildAppJwt('Iv23liTEST', pem, 1_000_000);
		const [h, p, s] = jwt.split('.');
		expect(decode(h!)).toEqual({ alg: 'RS256', typ: 'JWT' });
		expect(decode(p!)).toEqual({ iss: 'Iv23liTEST', iat: 1_000_000 - 60, exp: 1_000_000 + 540 });
		const ok = verify(
			'RSA-SHA256',
			Buffer.from(`${h}.${p}`),
			createPublicKey(pem),
			Buffer.from(s!, 'base64url')
		);
		expect(ok).toBe(true);
	});
});

describe('APP', () => {
	it('names the Robotech Runner app and keeps its key outside the repo', () => {
		expect(APP.appId).toBe(6079714);
		expect(APP.clientId).toBe('Iv23lidEZuJsNy0bvUNS');
		expect(APP.keyPath).toMatch(/\.robotech-runner[\\/]app\.pem$/);
	});
});
