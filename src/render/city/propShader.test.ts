import { describe, expect, it } from 'vitest';
import { CAR_WRECK } from '../../core/city/breakables';
import { BLOOMS } from '../bloom/looks';
import { PROP_BANDS } from './kitView';
import { PROP_FRAGMENT, PROP_LIT_CAP, PROP_VERTEX, propFragment, propVertex } from './propShader';
import { HAZARDS } from '../../core/city/hazards';

describe('prop shader distance fade (#353)', () => {
	it('never scales a vertex by the fade', () => {
		expect(PROP_VERTEX).not.toMatch(/position\s*\*/);
		expect(PROP_VERTEX).toContain('finalWorld * vec4(position, 1.0)');
	});

	it('dissolves by a screen door instead, near and stand-in on complementary thresholds', () => {
		expect(PROP_FRAGMENT).toContain('discard');
		expect(PROP_FRAGMENT).toContain('vFade.x <= t');
		expect(PROP_FRAGMENT).toContain('vFade.y < 1.0 - t');
		expect(PROP_FRAGMENT).toMatch(/gl_FragColor = vec4\(.*, 1\.0\)/);
	});

	it('Bayer index covers 0-15 once', () => {
		const idx = new Set<number>();
		for (let x = 0; x < 4; x++)
			for (let y = 0; y < 4; y++) {
				const lx = x % 2,
					ly = y % 2,
					hx = x >> 1,
					hy = y >> 1;
				idx.add(8 * Math.abs(lx - ly) + 4 * ly + 2 * Math.abs(hx - hy) + hx);
			}
		expect(idx.size).toBe(16);
		expect(Math.max(...idx)).toBe(15);
	});
});

describe('lit surfaces stay under the bloom (#348)', () => {
	// The office wall panels' skirting is a pure-white texel (255) on a face
	// turned to the key: 1.0 in the top band, past the bloom threshold, so it
	// glowed like a light strip.
	it('caps a banded surface below every bloom threshold', () => {
		for (const look of Object.values(BLOOMS))
			expect(PROP_LIT_CAP * PROP_BANDS[1]).toBeLessThan(look.threshold);
	});

	it('caps only inside the banded branch, so a light (vertex alpha 0) still blooms', () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const src = propFragment(mode);
			expect(src).toContain('float banded = vColor.a;');
			const branch = src.indexOf('if (banded > 0.5)');
			const cap = src.indexOf(`vec3(${PROP_LIT_CAP.toFixed(2)})`);
			expect(branch).toBeGreaterThan(0);
			expect(cap).toBeGreaterThan(branch);
		}
	});
});

describe('car hazard lights (#807)', () => {
	it('takes the hazard from the tint’s fourth channel, per instance', () => {
		expect(PROP_VERTEX).toContain('attribute vec4 tint;');
		expect(PROP_VERTEX).toContain('vHazard = tint.a;');
	});

	it('lights only a lamp (body -1) amber, unbanded, before the banded branch', () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const src = propFragment(mode);
			const amber = src.indexOf(`vec3(${HAZARDS.amber.map((v) => v.toFixed(3)).join(', ')})`);
			// A lamp only (-1): never a wheel (-2, #1335).
			expect(src).toContain('vPaint.a < -0.5 && vPaint.a > -1.5 && vHazard > 0.5');
			expect(amber).toBeGreaterThan(0);
			expect(amber).toBeLessThan(src.indexOf('if (banded > 0.5)'));
			// Body paint never weighs in below zero, so a lamp is never painted.
			expect(src).toContain('max(vPaint.a, 0.0)');
		}
	});

	it('is bright enough to read as a lamp: past the bloom threshold in its strongest channel', () => {
		for (const look of Object.values(BLOOMS))
			expect(Math.max(...HAZARDS.amber)).toBeGreaterThan(look.threshold);
	});
});

describe('slot tint (#1043)', () => {
	it('tints by a per-vertex paint weight under one define, for cars and slotted kits alike', () => {
		for (const mode of ['off', 'contact', 'full'] as const) {
			const vertex = propVertex(mode);
			const fragment = propFragment(mode);
			expect(vertex).toContain('#ifdef SLOT_TINT\nattribute float paint;\nattribute vec4 tint;');
			expect(vertex).toContain('vPaint = vec4(tint.rgb, paint);');
			expect(fragment).toContain('\talbedo = mix(albedo, vPaint.rgb, paint);');
			expect(vertex + fragment).not.toContain('CAR_TINT');
		}
	});
});

describe('a wrecked car (#1335)', () => {
	it('carries its local position and normal for the broken glass, under CHAR only', () => {
		expect(PROP_VERTEX).toMatch(/#ifdef CHAR[^#]*vLocal = position;[^#]*vLocalN = normal;/);
	});

	it('loses its wheels (paint -2) and breaks its glass past brokenAt, keeping some shards', () => {
		const src = propFragment('off');
		expect(src).toContain(`step(${CAR_WRECK.brokenAt.toFixed(2)}, vChar)`);
		expect(src).toContain('if (vPaint.a < -1.5 && broken > 0.5) discard;');
		expect(src).toContain(`${CAR_WRECK.glassLeft.toFixed(2)})`);
		expect(src).toContain(`/ ${CAR_WRECK.shardM.toFixed(3)}`);
	});

	it('chars its body but not its glass, and leaves its lamps lit for the hazards', () => {
		const src = propFragment('off');
		const glass = src.indexOf('vec2 shard = shards(vLocal, vLocalN);');
		const char = src.indexOf('if (banded > 0.5)\n\t\talbedo = mix(albedo, vec3(');
		expect(glass).toBeGreaterThan(0);
		expect(char).toBeGreaterThan(glass);
		// The char sits in the #else of GLASS.
		expect(src.slice(glass, char)).toContain('#else');
	});
});
