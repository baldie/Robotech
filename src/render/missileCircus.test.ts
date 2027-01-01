/** How the Cyclone armour's missiles are drawn on their way (#4088): curling, and home by the time they burst. */
import { describe, expect, it } from 'vitest';
import { ARMOUR, launcherAt } from '../core/drive/armour';
import {
	createMissiles,
	stepMissiles,
	type Missile,
	type MissileTuning
} from '../core/missile/missile';
import { createPilot } from '../core/onfoot/pilot';
import { CIRCUS, createCircus } from './missileCircus';

const TICK = 1000 / 60;
const FOE = { x: 0, y: 1.2, z: 45 };

/** One salvo of `salvo` at a foe 45 m ahead (gone after `dies` steps): where each is, and is drawn, each step. */
function flown(salvo: number, dies = Infinity) {
	const state = createMissiles(16);
	const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
	const craft = launcherAt(pilot, FOE, ARMOUR, ARMOUR.loft);
	const tuning = { ...ARMOUR.missiles, salvo } as unknown as MissileTuning;
	const circus = createCircus();
	const tracks = new Map<number, { core: Missile['position']; drawn: Missile['position'] }[]>();
	for (let t = 0; t < 130; t++) {
		const up = t < dies;
		const target = up ? FOE : null;
		const foes = up ? [{ id: 1, at: FOE }] : [];
		const world = { occluders: null, target, targetId: up ? 1 : null, foes, share: up ? [1] : [] };
		stepMissiles(state, t === 0, true, craft, world, TICK, tuning);
		state.slots.forEach((m, i) => {
			if (!m.live) return;
			const drawn = { ...m.position };
			circus.bend(drawn, i, m, 1, TICK, m.homing ? target : null);
			const track = tracks.get(i) ?? [];
			tracks.set(i, [...track, { core: { ...m.position }, drawn }]);
		});
	}
	return [...tracks.values()];
}
const off = ({ core, drawn }: { core: Missile['position']; drawn: Missile['position'] }) =>
	Math.hypot(drawn.x - core.x, drawn.y - core.y, drawn.z - core.z);

describe('the armour’s missiles as an Itano circus (#4088)', () => {
	it.each([4, 8])('fans %i out, both sides and over the top, and brings each home', (salvo) => {
		const tracks = flown(salvo);
		expect(tracks).toHaveLength(salvo);
		const wide = tracks.map((t) => t.map((p) => p.drawn.x));
		expect(Math.min(...wide.flat())).toBeLessThan(-1.2);
		expect(Math.max(...wide.flat())).toBeGreaterThan(1.2);
		for (const t of tracks) {
			expect(Math.max(...t.map(off))).toBeGreaterThan(1);
			// Drawn where core bursts it, or within the last step's flight of it.
			expect(off(t.at(-1)!)).toBeLessThan(0.6);
			// Never into the road.
			expect(Math.min(...t.map((p) => p.drawn.y))).toBeGreaterThan(0.2);
		}
		// Each its own way.
		const at = tracks.map((t) => t[Math.min(20, t.length - 1)]!.drawn);
		for (let i = 0; i < at.length; i++)
			for (let j = 0; j < i; j++)
				expect(Math.hypot(at[i]!.x - at[j]!.x, at[i]!.y - at[j]!.y)).toBeGreaterThan(0.1);
	});

	it('jumps nowhere when its foe dies on the way', () => {
		for (const t of flown(4, 34))
			for (let i = 1; i < t.length; i++) {
				const [a, b] = [t[i - 1]!, t[i]!];
				const slid = Math.hypot(
					b.drawn.x - b.core.x - a.drawn.x + a.core.x,
					b.drawn.y - b.core.y - a.drawn.y + a.core.y
				);
				expect(slid).toBeLessThan((CIRCUS.rate * TICK) / 1000 + 0.7);
			}
	});
});
