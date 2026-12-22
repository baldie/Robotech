import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DEV_BUILD } from '../src/core/build/builds.ts';
import { readBuildInfo } from './build-info-plugin.ts';

describe('readBuildInfo', () => {
	it('is the dev build outside a repository, never an error', () => {
		const dir = mkdtempSync(join(tmpdir(), 'build-info-'));
		expect(readBuildInfo(dir, {})).toEqual(DEV_BUILD);
	});
	it('reads this checkout: a commit and up to five builds', () => {
		const info = readBuildInfo(process.cwd(), {});
		expect(info.known).toBe(true);
		expect(info.commit).toMatch(/^[0-9a-f]{7,}$/);
		expect(info.builds.length).toBeGreaterThan(0);
		expect(info.builds.length).toBeLessThanOrEqual(5);
	});
});
