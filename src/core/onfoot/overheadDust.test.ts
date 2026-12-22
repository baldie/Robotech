import { describe, expect, it } from 'vitest';
import type { Stomp } from '../body/stomp';
import { foeEvents } from '../body/report';
import { seeded } from '../breach/random';
import { bunkersOf } from '../city/bunker';
import { citySim } from '../city/simCity';
import { TUNNEL } from '../city/tunnel';
import { defaultGrazeTuning } from '../collision/graze';
import { createHealth } from '../combat/damage';
import { standOf } from '../foes/bodies';
import { asWalker, FOE_LOOKS, GAIT, PODS, type FoeModelId } from '../foes/pods';
import type { Lead } from '../guide/lead';
import { ceilingDustCapacity, createCeilingDust } from './ceilingDust';
import { OVERHEAD_DUST, overheadShowers, undergroundAt, undergrounds } from './overheadDust';

const { layout } = citySim('?cityseed=5', 5, { lowPower: false, graze: defaultGrazeTuning });
const spaces = undergrounds(layout);
const tunnel = layout.tunnel!;
const { bunker } = bunkersOf(layout)[0]!;
const hangar = layout.spacyHangars![0]!;
const mid = (r: { x0: number; x1: number; z0: number; z1: number }) => ({
	x: (r.x0 + r.x1) / 2,
	z: (r.z0 + r.z1) / 2
});

/** A foe's foot down on the street at (x, z), its soles `up` over it. */
const step = (x: number, z: number, up = 0, model: FoeModelId = 'regult'): Stomp => ({
	kind: 'step',
	who: { foe: 1, model },
	at: { x, y: up + standOf(model), z },
	weight: FOE_LOOKS[model].weight
});

const inTunnel = {
	x: (tunnel.mouths[0].portal + tunnel.mouths[1].portal) / 2,
	y: tunnel.road,
	z: tunnel.z
};
const past = mid({ ...bunker.room });
const inBunker = { x: past.x, y: bunker.deep, z: past.z };
const hall = mid(hangar.hall);
const inHall = { x: hall.x, y: hangar.floor, z: hall.z };
const places = [
	{ name: 'the tunnel', at: inTunnel, ceiling: -TUNNEL.roof, street: 0, hall: true },
	{
		name: 'the bunker',
		at: inBunker,
		ceiling: bunker.ground,
		street: bunker.ground,
		hall: false
	},
	{
		name: 'the hangar hall',
		at: inHall,
		ceiling: hangar.ceiling,
		street: hangar.ground,
		hall: true
	}
];

describe('dust from an underground ceiling (#2460)', () => {
	for (const p of places) {
		const { at } = p;
		it(`falls in ${p.name} from the ceiling under each foot overhead`, () => {
			for (const model of Object.keys(FOE_LOOKS) as FoeModelId[]) {
				const e = step(at.x + 3, at.z + 2, p.street, model);
				const [s, ...more] = overheadShowers(spaces, at, [e], false);
				expect(more, model).toEqual([]);
				expect(s!.hall).toBe(p.hall);
				expect(s!.puffs).toBeGreaterThan(0);
				expect(s!.at.y).toBeCloseTo(p.ceiling - OVERHEAD_DUST.under, 5);
				expect(s!.at.y).toBeGreaterThan(at.y + 2);
				// Beneath the foe, or as near as the well's edge lets it be.
				expect(Math.hypot(s!.at.x - e.at.x, s!.at.z - e.at.z)).toBeLessThan(8);
			}
		});

		it(`none in ${p.name} from a far foot, one below the street, on a roof, or none at all`, () => {
			// Past a hall's range from the player; past the bunker's reach from its walls.
			const far = OVERHEAD_DUST.range + 20;
			for (const e of [
				step(at.x + far, at.z, p.street),
				step(at.x, at.z + far, p.street),
				step(at.x, at.z, at.y),
				step(at.x, at.z, p.street + 12)
			])
				expect(overheadShowers(spaces, at, [e], false)).toEqual([]);
			expect(overheadShowers(spaces, at, [], false)).toEqual([]);
			// The same foot, the player up on the street beside it.
			expect(
				overheadShowers(spaces, { ...at, y: p.street + 1 }, [step(at.x, at.z, p.street)], false)
			).toEqual([]);
		});
	}

	it('none from a foot on the street beside the tunnel', () => {
		const off = tunnel.z1 + OVERHEAD_DUST.beside + 1;
		const at = { ...inTunnel, z: tunnel.z1 - 2 };
		expect(overheadShowers(spaces, at, [step(at.x, off)], false)).toEqual([]);
		expect(overheadShowers(spaces, at, [step(at.x, off - 2)], false)).toHaveLength(1);
	});

	it('falls in the bunker for a foe on the street past its lot, thinner, on that side', () => {
		// The street in front: out of the blockhouse's front, where the wave's pods really walk.
		const [ox, oz] = bunker.out;
		const front = {
			x: past.x + ox * ((bunker.room.x1 - bunker.room.x0) / 2 + 34),
			z: past.z + oz * ((bunker.room.z1 - bunker.room.z0) / 2 + 34)
		};
		const over = overheadShowers(spaces, inBunker, [step(past.x, past.z, bunker.ground)], false);
		const [s] = overheadShowers(spaces, inBunker, [step(front.x, front.z, bunker.ground)], false);
		expect(s!.puffs).toBeGreaterThanOrEqual(3);
		expect(s!.puffs).toBeLessThan(over[0]!.puffs);
		// As it passes along the street, the dust crosses the room with it.
		const [a, b] = [-3, 3].map(
			(d) =>
				overheadShowers(
					spaces,
					inBunker,
					[step(front.x + oz * d, front.z + ox * d, bunker.ground)],
					false
				)[0]!.at
		);
		expect((b!.x - a!.x) * oz + (b!.z - a!.z) * ox).toBeGreaterThan(4);
	});

	it('never falls from an open well or shaft, nor through a wall', () => {
		for (const s of spaces) {
			if (!s.open) continue;
			const c = mid(s.open);
			const at = { x: c.x, y: s.floor, z: c.z };
			expect(undergroundAt(spaces, at)).not.toBeNull();
			for (let dx = -8; dx <= 8; dx += 2)
				for (let dz = -8; dz <= 8; dz += 2)
					for (const shower of overheadShowers(
						[s],
						at,
						[step(c.x + dx, c.z + dz, s.street)],
						false
					)) {
						const { x, z } = shower.at;
						const o = s.open;
						expect(x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1).toBe(false);
						expect(x > s.plan.x0 && x < s.plan.x1 && z > s.plan.z0 && z < s.plan.z1).toBe(true);
					}
		}
	});

	it('lets go on the step the foot comes down, follows the walker, and stops when it does', () => {
		// A pod walking the street over the tunnel for 4 s, then standing for 4.
		const speed = 12,
			ms = 1000 / 60;
		const x0 = inTunnel.x - 24;
		const base: Lead = {
			travelled: 0,
			position: { x: x0, y: 0, z: inTunnel.z },
			before: { x: x0, y: 0, z: inTunnel.z },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('grunt')
		};
		const walker = asWalker(base, PODS);
		const stand = standOf('regult');
		let foe: Lead = {
			...walker,
			position: { x: x0, y: stand, z: inTunnel.z },
			walker: { ...walker.walker!, grounded: true, stride: 0 }
		};
		const dust = createCeilingDust({ lowPower: false, rnd: seeded(1) });
		let falls = 0,
			showers = 0,
			lastFall = 0;
		for (let k = 1; k <= 8 * 60; k++) {
			const now = (k * ms) / 1000;
			const d = k <= 4 * 60 ? (speed * ms) / 1000 : 0;
			const next: Lead = {
				...foe,
				position: { ...foe.position, x: foe.position.x + d },
				walker: { ...foe.walker!, stride: foe.walker!.stride + d }
			};
			const stomps = foeEvents(foe, next, 0, PODS, ms).filter(
				(e): e is Stomp => e.kind === 'step' || e.kind === 'land'
			);
			foe = next;
			const births = dust.system.births;
			const list = overheadShowers(spaces, inTunnel, stomps, false);
			dust.shower(list, now);
			dust.step(now, ms / 1000);
			falls += stomps.length;
			showers += list.length;
			for (const s of list) expect(s.at.x).toBeCloseTo(foe.position.x, 5);
			if (stomps.length) lastFall = now;
			// New dust on a footfall's own step, and on no other.
			expect(dust.system.births > births).toBe(stomps.length > 0);
			expect(dust.system.liveCount).toBeLessThanOrEqual(dust.capacity);
			if (now > lastFall + 3 && lastFall > 0) expect(dust.busy).toBe(false);
		}
		expect(falls).toBe(Math.floor((speed * 4) / GAIT.stride));
		expect(showers).toBe(falls);
	});

	it('gives a crowd of feet a shower each, thinner, never past the pool', () => {
		for (const lowPower of [false, true]) {
			const dust = createCeilingDust({ lowPower, rnd: seeded(2) });
			const crowd = [0, 4, 8, 12].map((d) => step(inTunnel.x + d, inTunnel.z));
			const list = overheadShowers(spaces, inTunnel, crowd, lowPower);
			expect(list).toHaveLength(4);
			for (const s of list) {
				const before = dust.system.births;
				dust.shower([s], 0);
				expect(dust.system.births).toBeGreaterThan(before);
			}
			expect(dust.system.liveCount).toBeLessThanOrEqual(ceilingDustCapacity(lowPower));
		}
	});

	it('shakes more loose under a heavier foe', () => {
		const puffs = (model: FoeModelId) =>
			overheadShowers(spaces, inTunnel, [step(inTunnel.x, inTunnel.z, 0, model)], false)[0]!.puffs;
		expect(puffs('torrak')).toBeGreaterThan(puffs('regult'));
	});
});
