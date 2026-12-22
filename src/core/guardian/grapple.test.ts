/**
 * Battloid's grapple and throw (#2313): the offer, the mash, the throw's arc
 * and its stop at a wall, the stun, the slam.
 */
import { describe, expect, it } from 'vitest';
import { defaultCarryTuning } from './carry';
import { pickGuardian } from './mode';
import {
	defaultGrappleTuning,
	bowledInto,
	brokeApart,
	flightAt,
	grabOffer,
	gripHands,
	gripStrain,
	groundAt,
	heldAt,
	newGrip,
	pickGrapple,
	shovedBack,
	slamDamage,
	stepGrappled,
	stepGrip,
	throwFrom,
	type GrabCandidate,
	type Grappled
} from './grapple';

const t = defaultGrappleTuning;
const at = { x: 0, y: 10, z: 0 };
const foe = (id: number, x: number, z: number, role: GrabCandidate['role'] = 'tactical') => ({
	id,
	slot: id,
	position: { x, y: 8, z },
	role
});

describe('the grapple switch (#2313)', () => {
	it('is on for everyone, `?grapple=off` the kill switch for it and the car (#2476)', () => {
		expect(pickGrapple('')).toBe(true);
		// An old link's or a stored pick's word changes nothing.
		expect(pickGrapple('?grapple=on')).toBe(true);
		expect(pickGuardian('', 'city')?.grapple).toEqual(defaultGrappleTuning);
		expect(pickGuardian('', 'city')?.carry).toEqual(defaultCarryTuning);
		for (const word of ['off', 'OFF', '0', 'false']) {
			expect(pickGrapple(`?grapple=${word}`), word).toBe(false);
			expect(pickGuardian(`?grapple=${word}`, 'city')?.grapple, word).toBeNull();
			expect(pickGuardian(`?grapple=${word}`, 'city')?.carry, word).toBeNull();
		}
	});
});

describe('the grab (#2313)', () => {
	it('takes the nearest foe in front within arm’s reach', () => {
		const offer = grabOffer(at, 0, [foe(1, 0, 15), foe(2, 1, 10)], t);
		expect(offer).toEqual({ id: 2, slot: 2, need: 5 });
	});

	it('not one behind, off to the side, out of reach, or flying high over it', () => {
		expect(grabOffer(at, 0, [foe(1, 0, -10)], t)).toBeNull();
		expect(grabOffer(at, 0, [foe(1, 12, 3)], t)).toBeNull();
		expect(grabOffer(at, 0, [foe(1, 0, t.arm + 1)], t)).toBeNull();
		const high = { ...foe(1, 0, 10), position: { x: 0, y: at.y + t.rise + 1, z: 10 } };
		expect(grabOffer(at, 0, [high], t)).toBeNull();
	});

	it('faces where the Battloid faces: turned right, the foe on its right', () => {
		expect(grabOffer(at, Math.PI / 2, [foe(1, 10, 0)], t)?.id).toBe(1);
		expect(grabOffer(at, Math.PI / 2, [foe(1, 0, 10)], t)).toBeNull();
	});

	it('grunts take 5 presses, the officer and the intruder 10; the boss can’t be held', () => {
		expect(grabOffer(at, 0, [foe(1, 0, 10, 'officer')], t)?.need).toBe(10);
		expect(grabOffer(at, 0, [foe(1, 0, 10, 'armour')], t)?.need).toBe(10);
		expect(grabOffer(at, 0, [foe(1, 0, 10, 'boss')], t)?.need).toBeNull();
		expect(grabOffer(at, 0, [foe(1, 0, 10, 'siege')], t)?.need).toBeNull();
	});
});

describe('the mash (#2313), a ring that fills and drains (#2418)', () => {
	const start = newGrip(1, 5, 10, t);
	const ms = 16;

	it('starts part full, and each press fills a share of it', () => {
		expect(start.fill).toBe(t.start);
		const s = stepGrip(start, true, ms, t);
		expect(s.outcome).toBeNull();
		expect(s.grip!.fill).toBeCloseTo(t.start + 1 / 5 - (t.drain * ms) / 1000, 9);
		expect(s.grip!.presses).toBe(1);
	});

	it('drains between presses as the foe fights back', () => {
		const s = stepGrip(start, false, 500, t);
		expect(s.grip!.fill).toBeCloseTo(t.start - t.drain / 2, 9);
		expect(s.grip!.presses).toBe(0);
	});

	it('wins the step it fills', () => {
		let grip = start;
		let won = false;
		for (let k = 0; k < 10 && !won; k++) {
			const s = stepGrip(grip, true, ms, t);
			won = s.outcome === 'won';
			if (!won) grip = s.grip!;
		}
		expect(won).toBe(true);
		// From the start's share, fewer than `need` presses: a quick masher wins sooner.
		expect(grip.presses).toBeLessThan(5);
	});

	it('stopping midway: it drains empty and the foe wins', () => {
		let grip = stepGrip(start, true, ms, t).grip!;
		let out: 'won' | 'lost' | null = null;
		let steps = 0;
		while (!out && steps < 10_000) {
			const s = stepGrip(grip, false, ms, t);
			out = s.outcome;
			if (s.grip) grip = s.grip;
			steps++;
		}
		expect(out).toBe('lost');
		expect(steps * ms).toBeLessThan(t.windowMs);
	});

	it('a slow masher still loses when the window shuts', () => {
		const s = stepGrip({ ...start, ms: t.windowMs - 10, fill: 0.5 }, false, ms, t);
		expect(s).toEqual({ grip: null, outcome: 'lost' });
	});

	it('an intruder (10 presses) falls to a quick masher in a few seconds, and beats a slow one', () => {
		const mash = (perSecond: number) => {
			let grip = newGrip(1, 10, 10, t);
			const every = Math.round(60 / perSecond);
			for (let k = 1; k < 60 * 10; k++) {
				const s = stepGrip(grip, k % every === 0, 1000 / 60, t);
				if (s.outcome) return { outcome: s.outcome, seconds: k / 60 };
				grip = s.grip!;
			}
			return { outcome: null, seconds: 10 };
		};
		const quick = mash(7.5);
		expect(quick.outcome).toBe('won');
		expect(quick.seconds).toBeLessThan(3);
		expect(mash(2).outcome).toBe('lost');
	});

	it('the foe that wins parts the two past arm’s reach, never less than the shove', () => {
		expect(10 + brokeApart(10, t)).toBeGreaterThan(t.arm);
		expect(brokeApart(t.arm + 10, t)).toBe(t.shove);
	});
});

describe('the strain (#2418)', () => {
	const grip = newGrip(1, 10, 10, t);

	it('pushes along the facing toward whoever is losing, nothing at an even ring', () => {
		const late = t.handMs * 2;
		expect(gripStrain({ ...grip, fill: 0.9 }, late, t).push).toBeGreaterThan(0);
		expect(gripStrain({ ...grip, fill: 0.1 }, late, t).push).toBeLessThan(0);
		expect(gripStrain({ ...grip, fill: 0.5 }, late, t).push).toBeCloseTo(0, 9);
	});

	it('shakes and twists while in contact, the same twice, and none before the hands close', () => {
		const shakes = Array.from({ length: 60 }, (_, k) => gripStrain(grip, 300 + k * 16, t));
		expect(Math.max(...shakes.map((s) => Math.abs(s.shake)))).toBeGreaterThan(0.05);
		expect(Math.max(...shakes.map((s) => Math.abs(s.twist)))).toBeGreaterThan(0.03);
		expect(gripStrain(grip, 777, t)).toEqual(gripStrain(grip, 777, t));
		const none = gripStrain(grip, 0, t);
		expect([none.push, none.shake, none.twist].map(Math.abs)).toEqual([0, 0, 0]);
		const still = gripStrain(grip, 777, t, 0);
		expect([still.push, still.shake, still.twist].map(Math.abs)).toEqual([0, 0, 0]);
	});
});

describe('the throw (#2313)', () => {
	const from = { x: 0, y: 8, z: 10 };

	it('carries the full range out in the open, where the Battloid faces', () => {
		const g = throwFrom(from, 0, t, () => null);
		expect(g).toMatchObject({ phase: 'flying', wall: false, to: { x: 0, y: 8, z: 10 + t.range } });
	});

	it('stops short at a wall in its way, the heavier slam', () => {
		const g = throwFrom(from, 0, t, () => 20);
		expect(g).toMatchObject({ phase: 'flying', wall: true });
		if (g.phase !== 'flying') throw new Error('not flying');
		expect(g.to.z).toBeCloseTo(10 + 20 - t.wallStop, 6);
	});

	it('arcs up over its ends', () => {
		const g = throwFrom(from, 0, t, null);
		if (g.phase !== 'flying') throw new Error('not flying');
		const mid = flightAt({ ...g, ms: t.flightMs / 2 }, t);
		expect(mid.y).toBeCloseTo(from.y + t.arc, 6);
	});

	it('flies, lands once, lies stunned, then is free', () => {
		let g: Grappled | null = throwFrom(from, 0, t, null);
		let pos = from;
		let landed = 0;
		let ms = 0;
		while (g && ms < 10_000) {
			const s = stepGrappled(g, pos, 16, t);
			g = s.grappled;
			pos = s.position;
			if (g?.phase === 'stunned' && g.landed) landed++;
			ms += 16;
		}
		expect(landed).toBe(1);
		expect(pos.z).toBeCloseTo(10 + t.range, 6);
		expect(ms).toBeGreaterThanOrEqual(t.flightMs + t.stunMs);
		expect(ms).toBeLessThan(t.flightMs + t.stunMs + 64);
	});

	it('held, it stays put', () => {
		expect(stepGrappled({ phase: 'held' }, from, 16, t)).toEqual({
			grappled: { phase: 'held' },
			position: from
		});
	});

	it('halved (#2475): 27.5% in the open, 37.5% into a wall, a grunt half of all it has', () => {
		expect(slamDamage('officer', 20, false, t)).toBeCloseTo(20 * 0.275, 9);
		expect(slamDamage('officer', 20, true, t)).toBeCloseTo(20 * 0.375, 9);
		expect(slamDamage('armour', 20, false, t)).toBeCloseTo(20 * 0.275, 9);
		expect(slamDamage('armour', 20, true, t)).toBeCloseTo(20 * 0.375, 9);
		expect(slamDamage('tactical', 6, false, t)).toBe(3);
		expect(slamDamage('tactical', 6, true, t)).toBe(3);
		expect(t.bowled).toBeCloseTo(0.15, 9);
	});

	it('a shove is straight back from the facing', () => {
		expect(shovedBack(at, 0, t)).toEqual({ x: 0, y: 10, z: -t.shove });
	});
});

describe('slice 2 part 2 (#2355)', () => {
	it('a throw into a wall says where it meets the face', () => {
		const g = throwFrom(at, 0, t, () => 20);
		expect(g).toMatchObject({ wall: true, face: { x: 0, y: at.y, z: 20 } });
		expect(throwFrom(at, 0, t, () => null)).not.toHaveProperty('face');
	});

	it('the held foe is in front as the Battloid turns, short of a wall there', () => {
		expect(heldAt(at, 0, 10, 8, null)).toEqual({ x: 0, y: 8, z: 10 });
		const turned = heldAt(at, Math.PI, 10, 8, null);
		expect(turned.z).toBeCloseTo(-10, 9);
		expect(heldAt(at, 0, 10, 8, () => 6).z).toBeCloseTo(5, 9);
	});

	it('the hands close on the foe as the grip starts', () => {
		const grip = newGrip(1, 5, 10, t);
		expect(gripHands(grip, t)).toBe(0);
		expect(gripHands({ ...grip, ms: t.handMs / 2 }, t)).toBeCloseTo(0.5, 9);
		expect(gripHands({ ...grip, ms: t.windowMs }, t)).toBe(1);
	});

	it('a thrown foe flies into the nearest foe within its reach, not one far off or high above', () => {
		const p = { x: 0, y: 8, z: 0 };
		const near = { slot: 1, position: { x: 3, y: 8, z: 0 } };
		const nearer = { slot: 2, position: { x: 0, y: 8, z: 2 } };
		const far = { slot: 3, position: { x: t.bowl + 1, y: 8, z: 0 } };
		const high = { slot: 4, position: { x: 1, y: 8 + t.rise + 1, z: 0 } };
		expect(bowledInto(p, [near, nearer, far], t)).toBe(nearer);
		expect(bowledInto(p, [far, high], t)).toBeNull();
	});

	it('stopped mid-flight, it comes down on its line, off the arc', () => {
		const g = {
			...(throwFrom(at, 0, t, null) as Extract<Grappled, { phase: 'flying' }>),
			ms: t.flightMs / 2
		};
		expect(groundAt(g, t)).toEqual({ x: 0, y: at.y, z: t.range / 2 });
	});

	it('a grunt’s slam counts its shield too: half of both (#2475)', () => {
		expect(slamDamage('tactical', 4, false, t, 7)).toBe(3.5);
		expect(slamDamage('tactical', 4, false, t)).toBe(2);
		expect(slamDamage('officer', 10, false, t, 99)).toBeCloseTo(10 * t.slam.open, 9);
	});
});
