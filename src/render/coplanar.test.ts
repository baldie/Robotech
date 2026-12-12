import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Scene } from '@babylonjs/core/scene';
import {
	coplanar,
	OVERLAY_KINDS,
	OVERLAYS,
	overlayKindOf,
	overlayLayer,
	overlayPull,
	STEPS_PER_LAYER,
	type OverlayKind
} from './coplanar';

const SRC = join(__dirname, '..');
function sources(dir = SRC): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
	});
}
const RULE = join(SRC, 'render', 'coplanar.ts');
const files = sources().map((path) => ({ path, text: readFileSync(path, 'utf8') }));

describe('the coplanar rule (#1028)', () => {
	it.each(OVERLAY_KINDS)('%s carries its pull, square on and at a slant, and is tagged', (kind) => {
		const m = new StandardMaterial(kind, new Scene(new NullEngine()));
		coplanar(m, kind);
		const layer = overlayLayer(kind);
		expect(layer).toBeGreaterThanOrEqual(1);
		// Toward the eye: the slope factor for a slant, whole depth steps for square on.
		expect(m.zOffset).toBe(-OVERLAYS[kind].slope * layer);
		expect(m.zOffsetUnits).toBe(-STEPS_PER_LAYER * layer);
		expect(overlayPull(kind)).toEqual({ zOffset: m.zOffset, zOffsetUnits: m.zOffsetUnits });
		expect(overlayKindOf(m)).toBe(kind);
	});

	it.each(OVERLAY_KINDS)(
		'%s is pulled further than everything it lies on, at any slant',
		(kind) => {
			for (const under of OVERLAYS[kind].on as readonly OverlayKind[]) {
				expect(overlayLayer(kind)).toBeGreaterThan(overlayLayer(under));
				expect(overlayPull(kind).zOffsetUnits).toBeLessThan(overlayPull(under).zOffsetUnits);
				expect(overlayPull(kind).zOffset).toBeLessThan(overlayPull(under).zOffset);
			}
		}
	);

	it('orders the stacks that flickered: a hop crack over lane paint, a door edge over its leaf over space over the wound', () => {
		expect(overlayLayer('hopCrack')).toBeGreaterThan(overlayLayer('lanePaint'));
		expect(overlayLayer('doorEdge')).toBeGreaterThan(overlayLayer('doorLeaf'));
		expect(overlayLayer('doorLeaf')).toBeGreaterThan(overlayLayer('doorSpace'));
		expect(overlayLayer('doorSpace')).toBeGreaterThan(overlayLayer('breachWound'));
	});

	it.each(OVERLAY_KINDS)(
		'%s is drawn somewhere: a kind nothing registers is dead weight',
		(kind) => {
			const used = files.some(
				({ path, text }) => path !== RULE && new RegExp(`['"]${kind}['"]`).test(text)
			);
			expect(used, `nothing in src/ registers '${kind}'`).toBe(true);
		}
	);

	it('is the only place that sets a depth offset: every overlay goes through coplanar()', () => {
		const loose = files
			.filter(({ path }) => path !== RULE)
			.flatMap(({ path, text }) =>
				text
					.split('\n')
					.map((line, i) => ({ line, i }))
					.filter(({ line }) => /\.zOffset(Units)?\s*=[^=]/.test(line))
					.map(({ i }) => `${relative(SRC, path).split(sep).join('/')}:${i + 1}`)
			);
		expect(loose, 'register the overlay kind in render/coplanar.ts instead').toEqual([]);
	});
});
