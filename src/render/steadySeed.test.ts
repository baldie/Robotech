import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { glslSteadySeed, SEED_STEPS, steadySeed } from './steadySeed';

describe('steady seeds (#486, #1107)', () => {
	it('stores every seed on a whole step, exact in a float', () => {
		for (const seed of [0, 0.17, 0.52, 0.618034, 0.999999, 1.25, -0.3, Math.PI]) {
			const s = steadySeed(seed);
			expect(s).toBeGreaterThanOrEqual(0);
			expect(s).toBeLessThan(1);
			expect(Number.isInteger(s * SEED_STEPS)).toBe(true);
			expect(Math.fround(s)).toBe(s);
		}
	});

	it("gives the stored seed back exactly from a varying a hair off it, as the shader's rounding does", () => {
		const back = (v: number) => Math.floor(v * SEED_STEPS + 0.5) / SEED_STEPS;
		for (const seed of [0.17, 0.618034, 0.236068, 0.854102]) {
			const s = steadySeed(seed);
			// Interpolation error is a few ulps; take a far bigger hair either way.
			for (const hair of [-1e-6, -1e-7, 0, 1e-7, 1e-6]) expect(back(Math.fround(s + hair))).toBe(s);
		}
		expect(glslSteadySeed('vMark.x')).toBe(
			`(floor(vMark.x * ${SEED_STEPS.toFixed(1)} + 0.5) / ${SEED_STEPS.toFixed(1)})`
		);
	});
});

/** Every non-test source under src/render. */
function sources(dir: string): string[] {
	const out: string[] = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) out.push(...sources(path));
		else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(path);
	}
	return out;
}

describe('no shader hashes a raw interpolated seed (#1107)', () => {
	// A shader with a sine hash function, reading a seed straight off a varying
	// (`seed = vMark.x`), hashes a different seed at every pixel: the crack
	// ink crawled in torn dashes as the camera moved. Round it first
	// (glslSteadySeed). Shaders without a hash (the scorch, the holes) only
	// turn their seed through a low sine, where the hair is nothing.
	const root = join(__dirname);
	const hashes = /float\s+(hash|h1)\s*\(|fract\s*\(\s*sin\s*\(/;
	const rawSeed = /\b\w*[sS]eed\s*=\s*v[A-Z]\w*\.[xyzw]\b/;
	it.each(
		sources(root)
			.filter((path) => /float\s+(hash|h1)\s*\(/.test(readFileSync(path, 'utf8')))
			.map((path) => path.slice(root.length + 1))
	)('%s rounds every seed it reads from a varying before hashing it', (rel) => {
		const text = readFileSync(join(root, rel), 'utf8');
		expect(hashes.test(text)).toBe(true);
		const raw = text.split('\n').filter((line) => rawSeed.test(line));
		expect(raw).toEqual([]);
	});

	it('finds the shaders it guards', () => {
		const guarded = sources(root).filter((p) =>
			/float\s+(hash|h1)\s*\(/.test(readFileSync(p, 'utf8'))
		);
		expect(guarded.some((p) => p.endsWith('crackView.ts'))).toBe(true);
		expect(guarded.some((p) => p.endsWith('glassView.ts'))).toBe(true);
	});
});
