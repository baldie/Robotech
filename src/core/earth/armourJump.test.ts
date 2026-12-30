// The Cyclone's armour jumps (#3299), as the game plays it: the pilot's hands through
// `stepRun`, in the real town.
import { describe, expect, it } from 'vitest';
import type { Building } from '../city/layout';
import { driveOffer, stepRun, type Run, type RunStep } from '../run';
import { inArmour, standsArmoured } from '../drive/armour';
import { floorBelow } from '../collision/floor';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { startRun } from '../net/start';
import { hands, use } from '../players/hands.checks';
import {
	armoured,
	besides,
	CHANGE,
	checkFolds,
	checkLeaves,
	checkNoWayOff,
	checkOpened,
	checkRoofs,
	checkStands,
	go,
	JUMP,
	jumpAhead,
	layoutOf,
	openingOf,
	over,
	play,
	roofKind,
	rulesOf,
	STILL,
	storeysOf,
	topsOf
} from './armourJump.checks';
import { fromMesa, TUNNEL } from './passage';
import { SCOUT, scoutAt } from './scout';
import { apart, townOf } from './scout.checks';
import { STORM } from './storm';

const SEED = 5;
const rules = rulesOf(SEED);
/** Bare ground past the town's end. */
const OPEN = { x: 380, z: 0 };
const out = (heading = Math.PI / 2) => armoured(rules, OPEN.x, OPEN.z, heading);
const height = (steps: readonly RunStep[]) => Math.max(...steps.map((s) => s.run.drive!.y));
const jumped = (run: Run) => {
	const first = stepRun(run, go({ jump: true, up: true }), rules);
	const burn = play(rules, first.run, 35, go({ up: true }));
	return [first, ...burn, ...play(rules, burn.at(-1)!.run, 165, STILL)];
};
const houses = layoutOf(SEED).buildings;
/** Towns with, among them, a roof of every kind on the houses round the middle (#2912), and a water tank. */
const TOWNS = [SEED, 6, 10];
/** Stood on a roof of so many storeys, a little off its middle, in the first of the towns to have one. */
function onRoof(storeys: number, kind?: string) {
	let found: { seed: number; b: Building } | undefined;
	// No town is built that is not looked in.
	for (const seed of TOWNS) {
		const b = layoutOf(seed).buildings.find(
			(h) =>
				!h.prefab &&
				storeysOf(h) === storeys &&
				(!kind || roofKind(h) === kind) &&
				besides(seed, h).length > 0
		);
		if (!b) continue;
		found = { seed, b };
		break;
	}
	const { seed, b } = found!;
	const p = besides(seed, b)[0]!;
	const rules = rulesOf(seed);
	const run = jumpAhead(rules, armoured(rules, p.x, p.z, p.heading), b).at(-1)!.run;
	expect(over(b, run.drive!)).toBe(true);
	return { run, b, seed, rules };
}

describe('how high (#3299)', () => {
	it('clears a three-storey roof and its parapet, and not a fourth storey', () => {
		const top = height(jumped(out()));
		expect(top).toBeGreaterThan(13.2);
		expect(top).toBeLessThan(15);
	});

	it('gets onto the roofs of the town from a standstill beside them: flat, slanted or with a parapet', () => {
		// One house of every height and kind of roof, and a few homes: every one is the sweep's.
		const met = new Set<string>();
		const seen = checkRoofs(SEED, (b, i) => {
			if (b.prefab) return i % 8 === 0;
			const kind = `${storeysOf(b)} ${roofKind(b)}`;
			return besides(SEED, b).length > 0 && !met.has(kind) && !!met.add(kind);
		});
		expect([...seen.keys()].some((k) => k.startsWith('2'))).toBe(true);
		expect([...seen.keys()].some((k) => k.startsWith('3'))).toBe(true);
	}, 60_000);
});

describe('one push, and no flight (#3299)', () => {
	it('says as it pushes off and as it lands, once each, and how hard', () => {
		const steps = jumped(out());
		expect(steps[0]!.armour?.jumped).toBe(true);
		expect(steps.filter((s) => s.armour?.jumped)).toHaveLength(1);
		const landed = steps.flatMap((s) => s.armour?.landed ?? []);
		expect(landed).toHaveLength(1);
		expect(landed[0]).toBeGreaterThan(20);
	});

	it('burns from the push for part of the way up, and never on the way down', () => {
		const steps = jumped(out());
		const lit = steps.map((s) => (s.run.drive!.armour!.burnMs ?? 0) > 0);
		const outAt = lit.indexOf(false);
		const topAt = steps.findIndex((s) => s.run.drive!.y === height(steps));
		expect(outAt).toBeGreaterThan(15);
		expect(outAt).toBeLessThan(topAt);
		expect(lit.slice(outAt)).not.toContain(true);
	});

	it('does nothing more pressed again in the air, or pressed all the way', () => {
		const once = jumped(out());
		const down = once.findIndex((s) => s.armour?.landed);
		const again = [stepRun(out(), go({ jump: true, up: true }), rules)];
		// All but the last of it: a press just before it lands is kept for the ground, as on foot.
		again.push(...play(rules, again[0]!.run, down - 12, go({ jump: true, up: true })));
		again.push(...play(rules, again.at(-1)!.run, 40, STILL));
		expect(again.filter((s) => s.armour?.jumped)).toHaveLength(1);
		expect(height(again)).toBeCloseTo(height(once), 6);
	});

	it('takes a hard landing on its knees, and only then jumps again', () => {
		const once = jumped(out());
		const at = once.findIndex((s) => s.armour?.landed);
		const again = play(rules, once[at]!.run, 60, JUMP).findIndex((s) => s.armour?.jumped);
		expect(again).toBeGreaterThan(25);
		expect(again).toBeLessThan(35);
		// Pressed once while they are bent, it goes as they are done.
		const kept = stepRun(play(rules, once[at]!.run, 10, STILL).at(-1)!.run, JUMP, rules).run;
		expect(play(rules, kept, 60, STILL).filter((s) => s.armour?.jumped)).toHaveLength(1);
	});

	/** Folds `run`, waits on its wheels, stands it up again: it never jumps by itself. */
	function neverLeaps(run: Run): void {
		const steps = [stepRun(run, CHANGE, rules)];
		steps.push(...play(rules, steps[0]!.run, 90, STILL));
		expect(inArmour(steps.at(-1)!.run.drive)).toBe(false);
		steps.push(stepRun(steps.at(-1)!.run, CHANGE, rules));
		steps.push(...play(rules, steps.at(-1)!.run, 120, STILL));
		expect(standsArmoured(steps.at(-1)!.run.drive)).toBe(true);
		expect(steps.filter((s) => s.armour?.jumped)).toHaveLength(0);
	}

	it('one kept till its knees are done is dropped as it folds (#3387)', () => {
		const once = jumped(out());
		const at = once.findIndex((s) => s.armour?.landed);
		const bent = stepRun(play(rules, once[at]!.run, 5, STILL).at(-1)!.run, JUMP, rules).run;
		expect(bent.drive!.armour!.bent?.jump).toBe(true);
		neverLeaps(bent);
	});

	it('one kept from the air for the ground is dropped as it folds (#3387)', () => {
		const once = jumped(out());
		const at = once.findIndex((s) => s.armour?.landed);
		const air = stepRun(once[at - 3]!.run, JUMP, rules).run;
		expect(air.foot!.jumpBuffer).toBeGreaterThan(0);
		neverLeaps(air);
	});

	it('folding and straight back spares its knees nothing (#3387)', () => {
		const once = jumped(out());
		const at = once.findIndex((s) => s.armour?.landed);
		let { run } = once[at]!;
		for (const press of [CHANGE, CHANGE]) run = stepRun(run, press, rules).run;
		expect(play(rules, run, 60, JUMP).findIndex((s) => s.armour?.jumped)).toBeGreaterThan(20);
	});

	it('is nothing on its wheels', () => {
		const bike = play(rules, stepRun(out(), CHANGE, rules).run, 60, STILL).at(-1)!.run;
		expect(inArmour(bike.drive)).toBe(false);
		expect(height(play(rules, bike, 40, JUMP))).toBeLessThan(0.1);
	});

	it('a running jump carries on ahead, and the stick steers a standing one', () => {
		const run = play(rules, out(), 60, go({ forward: 1, sprint: true })).at(-1)!.run;
		const steps = [stepRun(run, go({ forward: 1, sprint: true, jump: true, up: true }), rules)];
		steps.push(...play(rules, steps[0]!.run, 35, go({ up: true })));
		steps.push(...play(rules, steps.at(-1)!.run, 165, STILL));
		const down = steps.find((s) => s.armour?.landed)!.run.drive!;
		expect(down.x - run.drive!.x).toBeGreaterThan(20);
		const first = stepRun(out(), go({ jump: true, up: true }), rules).run;
		const aside = play(rules, first, 60, go({ right: 1, up: true })).at(-1)!.run.drive!;
		expect(Math.abs(aside.z - OPEN.z)).toBeGreaterThan(3);
	});

	it('hurts nobody coming down from its own highest', () => {
		const run = out();
		const end = jumped(run).at(-1)!.run;
		expect(end.death.mia).toBeNull();
		expect(end.drive!.health).toBe(run.drive!.health);
	});
});

describe('hold length sets jump height (#3596)', () => {
	/** Jump pressed on tick 0, held for `hold` ticks total (including tick 0), then released. */
	const upFor = (
		start: Run,
		hold: number,
		move: { readonly forward?: number; readonly sprint?: boolean } = {},
		total = 220
	): RunStep[] => {
		const steps: RunStep[] = [];
		for (let t = 0; t < total; t++) {
			const prev = steps.at(-1)?.run ?? start;
			const input = go({
				...move,
				jump: t === 0,
				up: t < hold
			} as Parameters<typeof go>[0]);
			steps.push(stepRun(prev, input, rules));
			if (steps.at(-1)!.run.death.mia) break;
		}
		return steps;
	};

	it('tap, medium hold and full hold reach three noticeably different heights, standing and moving (#3596)', () => {
		for (const [label, move] of [
			['standing', {}],
			['walking', { forward: 1 }],
			['sprinting', { forward: 1, sprint: true }]
		] as const) {
			const start = move.forward ? play(rules, out(), 45, go(move)).at(-1)!.run : out();
			const tapSteps = upFor(start, 2, move);
			const medSteps = upFor(start, 16, move);
			const fullSteps = upFor(start, 36, move);
			const overSteps = upFor(start, 220, move);

			// Starts immediately on press.
			expect(tapSteps[0]!.armour?.jumped, `${label}: tap jumps on tick 0`).toBe(true);
			expect(tapSteps[0]!.run.drive!.y, `${label}: lifts on tick 0`).toBeGreaterThan(0);

			const tap = height(tapSteps);
			const med = height(medSteps);
			const full = height(fullSteps);
			const over = height(overSteps);

			// Three noticeably different heights from the same starting point.
			expect(tap, `${label}: tap short hop`).toBeGreaterThan(0.8);
			expect(tap, `${label}: tap short hop`).toBeLessThan(3);
			expect(med, `${label}: medium clearly higher than tap`).toBeGreaterThan(tap + 2.5);
			expect(med, `${label}: medium clearly below full`).toBeLessThan(full - 3);
			expect(full, `${label}: full clears three storeys`).toBeGreaterThan(13.2);
			expect(full, `${label}: full stays under four storeys`).toBeLessThan(15);

			// Holding past the maximum adds no height and never triggers another jump on landing.
			expect(over, `${label}: holding past max adds no height`).toBeCloseTo(full, 6);
			expect(
				overSteps.filter((s) => s.armour?.jumped),
				`${label}: holding through landing does not jump again`
			).toHaveLength(1);
			expect(overSteps.at(-1)!.run.foot!.grounded, `${label}: lands cleanly`).toBe(true);
		}
	});

	it('releasing early during ascent cuts thrust and limits remaining rise without mid-air re-ignition (#3596)', () => {
		const start = out();
		const early = upFor(start, 10);
		const full = upFor(start, 36);

		// Thrust cuts immediately when released on tick 10.
		expect(early[9]!.run.drive!.armour!.burnMs ?? 0).toBeGreaterThan(0);
		expect(early[10]!.run.drive!.armour!.burnMs ?? 0).toBe(0);
		expect(height(early)).toBeLessThan(height(full) - 6);

		// Re-pressing and holding jump in mid-air after releasing early does not reignite.
		const steps: RunStep[] = [];
		for (let t = 0; t < 220; t++) {
			const prev = steps.at(-1)?.run ?? start;
			const held = t < 10 || (t >= 18 && t < 50);
			const input = go({
				jump: t === 0 || t === 18,
				up: held
			} as Parameters<typeof go>[0]);
			steps.push(stepRun(prev, input, rules));
		}
		expect(steps[18]!.run.drive!.armour!.burnMs ?? 0).toBe(0);
		expect(height(steps)).toBeCloseTo(height(early), 6);
		expect(steps.filter((s) => s.armour?.jumped)).toHaveLength(1);
	});
});

describe('up on a roof (#3299)', () => {
	it('stands, walks and fights there', () => {
		const { run, b, seed, rules } = onRoof(2);
		checkStands(seed, run, 'landed');
		const mid = { x: (b.lot.x0 + b.lot.x1) / 2, z: (b.lot.z0 + b.lot.z1) / 2 };
		const yaw = Math.atan2(mid.x - run.drive!.x, mid.z - run.drive!.z);
		const steps = play(rules, { ...run, foot: { ...run.foot!, yaw } }, 30, go({ forward: 1 }));
		for (const s of steps) expect(s.run.foot!.grounded).toBe(true);
		const end = steps.at(-1)!.run;
		expect(over(b, end.drive!)).toBe(true);
		expect(Math.hypot(end.drive!.x - run.drive!.x, end.drive!.z - run.drive!.z)).toBeGreaterThan(2);
		checkStands(seed, end, 'walked');
		expect(stepRun(end, hands({ fire: () => true }), rules).armour?.shot).toBeDefined();
		expect(stepRun(end, hands({ missile: () => true }), rules).armour?.salvo).toBe(true);
	});

	it('gets down off one three storeys up, unhurt: off its edge, or in a hop over its rail', () => {
		for (const [kind, jump] of [
			['slanted', false],
			['flat', true]
		] as const) {
			const { run, b, rules } = onRoof(3, kind);
			const before = run.drive!.health;
			const off = [stepRun(run, go({ forward: 1, sprint: true, jump }), rules)];
			off.push(...play(rules, off[0]!.run, 260, go({ forward: 1, sprint: true })));
			const end = off.at(-1)!.run;
			expect(over(b, end.drive!), kind).toBe(false);
			expect(Math.min(...off.map((s) => s.run.drive!.y)), kind).toBeLessThan(1);
			expect(end.death.mia).toBeNull();
			expect(end.drive!.health).toBe(before);
		}
	});

	it('nobody gets off it up there, where they could never get back to it', () => {
		const { run, rules } = onRoof(2);
		const bike = play(rules, stepRun(run, CHANGE, rules).run, 90, STILL).at(-1)!.run;
		expect(inArmour(bike.drive)).toBe(false);
		expect(bike.drive!.y).toBeGreaterThan(4);
		expect(driveOffer(bike, rules)).toBeNull();
		expect(play(rules, bike, 5, use).at(-1)!.run.drive).toBeTruthy();
		// Down in the street, as ever.
		const street = play(rules, stepRun(out(), CHANGE, rules).run, 90, STILL).at(-1)!.run;
		expect(driveOffer(street, rules)).toBe('out');
	});

	it('run dry there, on its feet or its wheels, it still gets down, and only then folds', () => {
		const { run, b, rules } = onRoof(2);
		const bike = play(rules, stepRun(run, CHANGE, rules).run, 90, STILL).at(-1)!.run;
		for (const up of [run, bike]) {
			const dry = {
				...up,
				tank: { level: 0, max: 10 },
				drive: { ...up.drive!, dry: true as const }
			};
			const stays = play(rules, dry, 120, STILL).at(-1)!.run;
			expect(standsArmoured(stays.drive)).toBe(true);
			// It fights no more.
			expect(stepRun(stays, hands({ fire: () => true }), rules).armour?.shot).toBeUndefined();
			const off = [stepRun(stays, go({ forward: 1, sprint: true, jump: true }), rules)];
			for (let t = 0; t < 400 && off.at(-1)!.run.drive; t++)
				off.push(stepRun(off.at(-1)!.run, go({ forward: t < 120 ? 1 : 0, sprint: true }), rules));
			const end = off.at(-1)!.run;
			expect(end.drive, 'put off it, as ever, once it is down').toBeNull();
			expect(end.foot!.position.y).toBeLessThan(1);
			expect(over(b, end.foot!.position)).toBe(false);
			expect(end.death.mia).toBeNull();
		}
	});
});

describe('what stops it (#3299)', () => {
	it('bumps its head on the roof of the mesa’s tunnel', () => {
		const { x, z } = fromMesa('town', -22, 0);
		const steps = jumped(armoured(rules, x, z, Math.PI / 2));
		expect(height(steps)).toBeGreaterThan(0.5);
		expect(height(steps)).toBeLessThan(TUNNEL.tall - 1.8);
		expect(steps.at(-1)!.run.drive!.y).toBeLessThan(0.5);
		// ...and its burn goes out as it does.
		const top = steps.findIndex((s) => s.run.drive!.y === height(steps));
		expect(steps[top + 1]!.run.drive!.armour!.burnMs ?? 0).toBe(0);
	});

	it('comes down in no tree, lamp or car', () => {
		const props = layoutOf(SEED).props.filter(
			(p) => p.y === 0 && ['tree', 'lamp', 'car', 'van', 'sedan'].includes(p.kind)
		);
		expect(props.length).toBeGreaterThan(10);
		for (const p of props.slice(0, 40)) {
			const run = armoured(rules, p.x - 5, p.z, Math.PI / 2);
			const end = jumpAhead(rules, run).at(-1)!.run;
			if (end.foot!.grounded) checkStands(SEED, end, `${p.kind} at ${p.x}, ${p.z}`);
		}
	});

	it('keeps its feet on no tree, lamp post or water tank, where no Invid could reach it', () => {
		for (const kind of ['tree', 'lamp', 'tank']) {
			let picked:
				| {
						seed: number;
						p: typeof layoutOf extends (s: number) => { props: readonly (infer Q)[] } ? Q : never;
						y: number;
				  }
				| undefined;
			for (const seed of TOWNS) {
				const { near } = rulesOf(seed).foot!.world;
				for (const q of layoutOf(seed).props) {
					if (q.kind !== kind) continue;
					const y = floorBelow(near(q.x, q.z, 1, q.y, q.y + 12), q.x, q.y + 12, q.z);
					if (y > q.y + 2.6) {
						picked = { seed, p: q, y };
						break;
					}
				}
				if (picked) break;
			}
			expect(picked, kind).toBeDefined();
			const { seed, p, y } = picked!;
			const rules = rulesOf(seed);
			expect(y, p.kind).toBeGreaterThan(p.y + 2.6);
			const steps = play(rules, armoured(rules, p.x, p.z, 0, y), 150, STILL);
			expect(steps.at(-1)!.run.drive!.y, p.kind).toBeLessThan(p.y + 2);
			checkStands(seed, steps.at(-1)!.run, p.kind);
		}
	});

	it('stays on none of them on its feet or its wheels, whichever way it faces (#3387)', () => {
		for (const kind of ['tree', 'lamp', 'tank']) {
			const of = (seed: number) => topsOf(seed).filter(({ p }) => p.kind === kind);
			const seed = TOWNS.find((n) => of(n).length)!;
			expect(seed, kind).toBeDefined();
			const some = of(seed);
			// The highest and the lowest of them: a full-grown tree, and a sapling.
			some.sort((a, b) => b.y - b.p.y - (a.y - a.p.y));
			checkLeaves(seed, some[0]!);
			checkLeaves(seed, some.at(-1)!);
		}
	}, 60_000);

	it('stays on no water tank beside a house either (#3387)', () => {
		// Seed 7 has one as wide as they come, close by a taller house.
		const tanks = topsOf(7).filter(({ p }) => p.kind === 'tank');
		expect(tanks.length).toBeGreaterThan(0);
		for (const top of tanks) checkLeaves(7, top);
	}, 60_000);

	it('nobody gets off it on a water tank, the widest there is (#3387)', () => {
		// Pick a town with a wide water tank (>= 1.19); every other town's are the sweep's.
		let widest: { seed: number; top: ReturnType<typeof topsOf>[number] } | undefined;
		for (const seed of [7, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12]) {
			const tanks = topsOf(seed).filter(({ p }) => p.kind === 'tank');
			tanks.sort((a, b) => b.p.size - a.p.size);
			if (tanks[0] && tanks[0].p.size > 1.19) {
				widest = { seed, top: tanks[0] };
				break;
			}
		}
		expect(widest).toBeDefined();
		expect(widest!.top.p.size).toBeGreaterThan(1.19);
		checkNoWayOff(widest!.seed, widest!.top);
	}, 60_000);

	it('never leaves the world over its edge', () => {
		const past = STORM.turn;
		const run = play(
			rules,
			armoured(rules, past - 30, 0, Math.PI / 2),
			30,
			go({ forward: 1, sprint: true })
		).at(-1)!.run;
		const steps = [stepRun(run, go({ forward: 1, sprint: true, jump: true }), rules)];
		steps.push(...play(rules, steps[0]!.run, 200, go({ forward: 1, sprint: true })));
		for (const s of steps) expect(s.run.drive!.y).toBeGreaterThan(-3);
	});

	it('folded anywhere on the way up, over or down, it is somewhere sane', () => {
		// More houses, at more moments, are the sweep's.
		const hurt = houses.findIndex((b) => openingOf(b) && besides(SEED, b).length);
		expect(hurt).toBeGreaterThan(0);
		checkFolds(SEED, (_, i) => i === 0 || i === hurt, [10, 80]);
	}, 60_000);

	it('comes down in a home with its roof open on the floor in there, and gets out again (#2912)', () => {
		// All six are the sweep's.
		expect(checkOpened(SEED, 2)).toBe(2);
	}, 60_000);
});

describe('an Invid Scout after somebody up there (#3299)', () => {
	const { world } = townOf(SEED, '&saddlegun=off');
	it('is no safer for it: the Scout flies up and is on them, and never shakes on the spot', () => {
		for (const kind of ['flat', 'parapet', 'slanted']) {
			const { run, b, seed, rules } = onRoof(2, kind);
			const { world } = townOf(seed, '&saddlegun=off');
			const { x0, z0, z1 } = b.lot;
			const scout = scoutAt(world, { x: x0 - 14, z: (z0 + z1) / 2 }, Math.PI / 2);
			const steps = play(rules, { ...run, scouts: [scout] }, 60 * 25, STILL);
			const seen = steps.map((s) => s.run.scouts![0]!);
			// It hurts them: a claw takes a share of the armour, or the run.
			const struck = steps.some((s) => s.armour?.hurt || s.run.death.mia);
			expect(struck, `${kind}: gets to them`).toBe(true);
			// Until it does it is going somewhere, or standing still: no turning to and fro.
			let flips = 0;
			let last = 0;
			for (let t = 1; t < seen.length; t++) {
				const by = seen[t]!.heading - seen[t - 1]!.heading;
				const turn = Math.atan2(Math.sin(by), Math.cos(by));
				if (Math.abs(turn) < 1e-3) continue;
				if (last && Math.sign(turn) !== Math.sign(last)) flips++;
				last = turn;
			}
			expect(flips / (seen.length / 60), `${kind}: turns to and fro a second`).toBeLessThan(1);
		}
	}, 60_000);

	it('under somebody who only ever jumps on the spot, it waits beneath and claws them as they land', () => {
		let run: Run = {
			...out(),
			scouts: [scoutAt(world, { x: OPEN.x + 12, z: OPEN.z }, -Math.PI / 2)]
		};
		let hurt = false;
		for (let t = 0; t < 60 * 12 && !hurt && !run.death.mia; t++) {
			const s = stepRun(run, JUMP, rules);
			hurt = !!s.armour?.hurt;
			run = s.run;
			expect(run.scouts![0]!.position.y).toBeLessThan(16);
		}
		expect(hurt || !!run.death.mia).toBe(true);
		expect(apart(run.scouts![0]!.position, run.drive!)).toBeLessThan(SCOUT.claw.reach + 6);
	});
});

describe('falling Cyclone never parks in mid-air (#3777)', () => {
	const asBike = (run: Run) => {
		const d = { ...run.drive! };
		delete (d as { armour?: unknown }).armour;
		return d;
	};

	it('refuses Use in the last moment of a fall and lands on the ground', () => {
		const b = armoured(rules, -60, 0, 0, 0.34);
		const d = asBike(b);
		const falling: Run = { ...b, drive: { ...d, air: true, vy: -18.86 } };
		expect(driveOffer(falling, rules)).toBe('slow');
		const off = stepRun(falling, use, rules).run;
		expect(off.drive).toBeTruthy();
		const end = play(rules, off, 60, STILL).at(-1)!.run;
		const at = end.drive ?? end.cars!.find((c) => c.id === d.id)!;
		expect(at.y).toBe(0);
	});

	it('running dry in the last moment of a fall lands before putting its rider off', () => {
		const b = armoured(rules, -60, 0, 0, 0.34);
		const d = asBike(b);
		const dryFalling: Run = {
			...b,
			tank: { level: 0, max: 10 },
			drive: { ...d, dry: true, air: true, vy: -18.86 }
		};
		const first = stepRun(dryFalling, STILL, rules).run;
		expect(first.drive).toBeTruthy();
		const end = play(rules, first, 60, STILL).at(-1)!.run;
		expect(end.drive).toBeNull();
		expect(end.cars!.find((c) => c.id === d.id)!.y).toBe(0);
	});

	it('a full armour jump folded in mid-air never leaves the bike hanging on Use', () => {
		const start = armoured(rules, -60, 0, 0, 0);
		// Jump straight up, then fold back to the bike while airborne.
		let cur = stepRun(start, go({ jump: true, up: true }), rules).run;
		cur = play(rules, cur, 35, go({ up: true })).at(-1)!.run;
		cur = stepRun(cur, CHANGE, rules).run;
		// Wait until folded back to bike and in the last ~0.4 m of the fall.
		let pressed = false;
		for (let t = 0; t < 240; t++) {
			const d = cur.drive!;
			if (d.air && !inArmour(d) && d.vy < -5 && d.y > 0.05 && d.y < 0.45) {
				expect(driveOffer(cur, rules)).toBe('slow');
				cur = stepRun(cur, use, rules).run;
				expect(cur.drive).toBeTruthy();
				pressed = true;
				break;
			}
			cur = stepRun(cur, STILL, rules).run;
		}
		expect(pressed, 'reached the last moment of the fall').toBe(true);
		const end = play(rules, cur, 60, STILL).at(-1)!.run;
		expect(end.drive!.y).toBe(0);
		expect(end.drive!.air).toBeUndefined();
	});
});

describe('in a shared world (#3299)', () => {
	it('jumps, steers and lands the very same as alone, with a friend about and over the wire', () => {
		const p = besides(
			SEED,
			houses.find((h) => storeysOf(h) === 2 && besides(SEED, h).length)!
		)[0]!;
		const run = armoured(rules, p.x, p.z, p.heading);
		const script = (t: number) =>
			t === 3
				? go({ forward: 1, jump: true, up: true })
				: t < 38
					? go({ forward: 1, turn: 0.004, up: true })
					: t < 90
						? go({ forward: 1, turn: 0.004 })
						: t === 170
							? go({ jump: true, up: true })
							: STILL;
		const alone: Run[] = [];
		for (let t = 0; t < 260; t++) alone.push(stepRun(alone.at(-1) ?? run, script(t), rules).run);
		expect(Math.max(...alone.map((r) => r.drive!.y))).toBeGreaterThan(13);
		const friend = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		let world = joinWorld(createWorld(run, SOLO), 'ben', friend);
		for (let t = 0; t < 260; t++) {
			world = stepWorld(world, { [SOLO]: script(t), ben: STILL }, rules).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const { x, y, z, vx, vy, vz } = seatOf(world, SOLO).drive!;
			const mine = alone[t]!.drive!;
			expect({ x, y, z, vx, vy, vz }, `tick ${t}`).toEqual({
				...{ x: mine.x, y: mine.y, z: mine.z },
				...{ vx: mine.vx, vy: mine.vy, vz: mine.vz }
			});
			expect(seatOf(world, SOLO).drive!.armour).toEqual(JSON.parse(JSON.stringify(mine.armour)));
		}
	});
});
