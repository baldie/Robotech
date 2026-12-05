import { describe, expect, it } from 'vitest';
import type { VariantConfig } from './config';
import type { ManifestEntry } from './manifest';
import { checkBudget } from './run';

const settings: VariantConfig = {
	targetTriangles: null,
	maxTriangles: null,
	pivot: 'centre',
	maxTextureSize: 1024,
	keepMaps: ['baseColor'],
	join: false,
	bakePose: false,
	compress: 'none',
	textureCompress: 'webp'
};

function entry(id: string, variant: 'slice' | 'rig', bytes: number): ManifestEntry {
	return {
		id,
		variant,
		source: `assets/source/${id}/scene.gltf`,
		sourceHash: '0123456789abcdef',
		outputs: ['scene.gltf'],
		bytes,
		sourceTriangles: 5,
		triangles: 2,
		primitives: 1,
		images: 0,
		settings
	};
}

/** The single failure checkBudget is expected to return, failing the test if it is not exactly one. */
function onlyFinding(entries: ManifestEntry[], limit: number) {
	const findings = checkBudget(entries, limit);
	expect(findings).toHaveLength(1);
	return findings[0]!;
}

describe('checkBudget', () => {
	it('fails when slice-variant outputs exceed 10 MB in total', () => {
		const entries = [entry('a', 'slice', 6_000_000), entry('b', 'slice', 4_000_001)];
		const finding = onlyFinding(entries, 10_000_000);
		expect(finding.severity).toBe('fail');
		expect(finding.check).toBe('budget');
		expect(finding.detail).toContain('10000001');
	});

	it('passes at exactly the limit', () => {
		const entries = [entry('a', 'slice', 6_000_000), entry('b', 'slice', 4_000_000)];
		expect(checkBudget(entries, 10_000_000)).toEqual([]);
	});

	it('ignores rig variants, which do not ship with the slice', () => {
		const entries = [entry('a', 'slice', 1_000), entry('a', 'rig', 50_000_000)];
		expect(checkBudget(entries, 10_000_000)).toEqual([]);
	});

	it('says the total is slice-only, and does not count rig bytes in it', () => {
		const entries = [entry('a', 'slice', 11_000_000), entry('a', 'rig', 5_000_000)];
		const detail = onlyFinding(entries, 10_000_000).detail;
		expect(detail).toContain('slice-only');
		expect(detail).toContain('11000000');
		expect(detail).not.toContain('16000000');
	});

	it('names the largest contributors in the failure detail', () => {
		const entries = [
			entry('tiny', 'slice', 100),
			entry('big', 'slice', 7_000_000),
			entry('mid', 'slice', 3_000_000),
			entry('small', 'slice', 500),
			entry('huge', 'rig', 99_000_000)
		];
		const detail = onlyFinding(entries, 5_000_000).detail;
		expect(detail).toContain('big/slice');
		expect(detail).toContain('7000000');
		expect(detail.indexOf('big/slice')).toBeLessThan(detail.indexOf('mid/slice'));
		expect(detail).toContain('mid/slice');
		expect(detail).not.toContain('huge');
	});
});
