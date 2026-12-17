// A building's four damage stages and its last leg's floor (#1632).
import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import {
	DAMAGE_STAGES,
	feelsTremor,
	pickRuinFloor,
	pickRuinStages,
	RUIN,
	RUIN_STAGES,
	Ruins,
	toughness,
	volumeOf,
	type RuinEvent
} from './ruin';
import { roundsTo, wallPoint } from './ruinPose';
import { fireWindows } from './burnWindows';

const layout = macrossCity(5, { avenue: false, hull: false });
const byVolume = layout.buildings
	.map((b, id) => ({ id, v: volumeOf(b), bunker: !!b.bunker }))
	.filter((b) => !b.bunker && b.v > 0)
	.sort((a, b) => a.v - b.v);
const small = byVolume[0]!.id;
const median = byVolume[Math.floor(byVolume.length / 2)]!.id;
const tower = byVolume.at(-1)!.id;

/** A point in the building's first part, half way up: every round lands on it alone. */
function onWall(i: number, city = layout) {
	const p = city.buildings[i]!.parts[0]!;
	return { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, z: (p.z0 + p.z1) / 2 };
}

const STEP = 1 / 60;

/**
 * The boss's full fire on building `id` from 0 s, stepped on the 60 Hz tick:
 * its pulse guns' rounds every step and a missile every `missileS`, and a
 * dumbfire at the start. Returns every event with its time.
 */
function underFire(ruins: Ruins, id: number, untilS: number, missileS = 0.25, dumbfire = true) {
	const at = onWall(id, ruins.layout);
	const out: { t: number; e: RuinEvent }[] = [];
	if (dumbfire) ruins.hit('dumbfire', at, 0);
	let nextMissile = 0;
	for (let k = 0; k * STEP <= untilS; k++) {
		const t = k * STEP;
		if (ruins.standing(id)) {
			ruins.hit('round', at, t);
			if (t >= nextMissile) {
				ruins.hit('missile', at, t);
				nextMissile += missileS;
			}
		}
		for (const e of ruins.step(t)) out.push({ t, e });
	}
	return out;
}

describe('toughness (#1632)', () => {
	it('is about twice #454s, a depot bunker too', () => {
		const on = new Ruins(layout);
		const off = new Ruins(layout, { floor: false });
		for (const id of [small, median, tower])
			expect(on.max[id]).toBe(toughness(layout.buildings[id]!, { mul: RUIN_STAGES.hpMul }));
		expect(on.max[median]! / off.max[median]!).toBeCloseTo(2, 1);
		layout.buildings.forEach((b, id) => {
			if (b.bunker) expect(on.max[id]).toBe(Math.round(2 * off.max[id]!));
		});
	});
});

describe('the four damage stages (#1632)', () => {
	it('each share left raises its stage event once, in order, with the building id', () => {
		const ruins = new Ruins(layout);
		const id = median;
		const at = onWall(id);
		const max = ruins.max[id]!;
		const seen: RuinEvent[] = [];
		let t = 0;
		for (const stage of DAMAGE_STAGES) {
			// Just past this stage's share, by rounds.
			while (ruins.health(id).hp > max * RUIN_STAGES.share[stage]) {
				ruins.hit('round', at, t);
				seen.push(...ruins.step(t).filter((e) => e.kind === 'stage'));
				t += STEP;
			}
			expect(ruins.damageStage(id)).toBe(stage);
		}
		expect(seen).toEqual(DAMAGE_STAGES.map((stage) => ({ kind: 'stage', building: id, stage })));
		// Its neighbours untouched.
		expect(ruins.damageStage(id + 1)).toBeNull();
	});

	it('one big hit raises every stage it passes, each once', () => {
		const ruins = new Ruins(layout);
		ruins.hit('dumbfire', onWall(small), 0);
		const stages = ruins
			.step(0)
			.filter((e) => e.kind === 'stage' && e.building === small)
			.map((e) => e.stage);
		expect(stages).toEqual([...DAMAGE_STAGES]);
		expect(ruins.step(0.1).filter((e) => e.kind === 'stage' && e.building === small)).toEqual([]);
	});

	it('is wounded (every window gone) at the last leg, not at #454s 45%', () => {
		const ruins = new Ruins(layout);
		const id = median;
		const n = roundsTo(ruins.health(id), 'heavy');
		for (let k = 0; k < n; k++) ruins.hit('round', onWall(id), 0);
		ruins.step(0);
		expect(ruins.health(id).hp / ruins.max[id]!).toBeLessThan(RUIN.wounded);
		expect(ruins.stage(id)).toBe('standing');
		const m = roundsTo(ruins.health(id), 'lastleg');
		for (let k = 0; k < m; k++) ruins.hit('round', onWall(id), 1);
		expect(ruins.step(1).map((e) => e.kind)).toEqual(['stage', 'wounded']);
		expect(ruins.stage(id)).toBe('wounded');
	});

	it('the same building burns from the same windows on one seed', () => {
		const a = fireWindows(macrossCity(5, { avenue: false, hull: false }), median, 8);
		const b = fireWindows(macrossCity(5, { avenue: false, hull: false }), median, 8);
		expect(a).toEqual(b);
		expect(fireWindows(layout, median + 1, 8)).not.toEqual(a);
	});
});

describe('the last legs floor (#1632)', () => {
	for (const seed of [5, 7, 11])
		it(`holds at least ${RUIN_STAGES.floorS} s under the boss's full fire (city ${seed})`, () => {
			const city = macrossCity(seed, { avenue: false, hull: false });
			const ruins = new Ruins(city);
			const ids = city.buildings
				.map((b, id) => ({ id, v: volumeOf(b), bunker: !!b.bunker }))
				.filter((b) => !b.bunker && b.v > 0)
				.sort((a, b) => a.v - b.v)
				.map((b) => b.id);
			for (const id of [ids[0]!, ids[Math.floor(ids.length / 2)]!, ids.at(-1)!]) {
				const log = underFire(ruins, id, RUIN_STAGES.floorS + 30);
				const leg = log.find(
					(x) => x.e.kind === 'stage' && x.e.stage === 'lastLeg' && x.e.building === id
				);
				const rumble = log.find((x) => x.e.kind === 'rumble' && x.e.building === id);
				expect(leg, `building ${id}`).toBeDefined();
				expect(rumble, `building ${id}`).toBeDefined();
				expect(rumble!.t - leg!.t).toBeGreaterThanOrEqual(RUIN_STAGES.floorS - 1e-9);
				// And no longer than a step past it: the damage past the floor was wasted, not banked.
				expect(rumble!.t - leg!.t).toBeLessThan(RUIN_STAGES.floorS + 2 * STEP);
			}
		});

	it('light fire takes longer than the floor', () => {
		const ruins = new Ruins(layout);
		const id = median;
		const at = onWall(id);
		// The Veritech's gun pod at its weight: a round every third step.
		let legAt = -1,
			rumbleAt = -1;
		for (let k = 0; k * STEP < 600 && rumbleAt < 0; k++) {
			const t = k * STEP;
			if (k % 3 === 0) ruins.hit('round', at, t, 1, 0, 1 / 8);
			for (const e of ruins.step(t)) {
				if (e.kind === 'stage' && e.stage === 'lastLeg') legAt = t;
				if (e.kind === 'rumble') rumbleAt = t;
			}
		}
		expect(legAt).toBeGreaterThan(0);
		expect(rumbleAt - legAt).toBeGreaterThan(RUIN_STAGES.floorS);
	});

	it('with ?ruinfloor=off: #454s toughness and no floor', () => {
		const ruins = new Ruins(layout, { floor: false });
		const log = underFire(ruins, median, 3);
		const rumble = log.find((x) => x.e.kind === 'rumble');
		expect(rumble!.t).toBeLessThan(1);
		// Wounded at #454's 45%.
		expect(ruins.health(median).wounded).toBe(RUIN.wounded);
		expect(pickRuinFloor('')).toBe(true);
		expect(pickRuinFloor('?ruinfloor=off')).toBe(false);
	});

	it('a captures waive brings it down as soon as it is finished off', () => {
		const ruins = new Ruins(layout);
		ruins.waive(small);
		const n = roundsTo(ruins.health(small), 'rumbling');
		for (let k = 0; k < n; k++) ruins.hit('round', wallPoint(layout, small)!, 0);
		ruins.step(0);
		expect(ruins.stage(small)).toBe('rumbling');
	});
});

describe('tremors (#1632)', () => {
	it('shake a heavy building now and then, and its last leg more often, on the sim clock', () => {
		const ruins = new Ruins(layout);
		const id = tower;
		const at = onWall(id);
		const gaps = (from: number, to: number) => {
			const times: number[] = [];
			for (let k = Math.round(from / STEP); k * STEP < to; k++) {
				const t = k * STEP;
				for (const e of ruins.step(t)) if (e.kind === 'tremor' && e.building === id) times.push(t);
			}
			return times;
		};
		const n = roundsTo(ruins.health(id), 'heavy');
		for (let k = 0; k < n; k++) ruins.hit('round', at, 0);
		expect(gaps(0, 0.5)).toEqual([]);
		const heavy = gaps(0.5, 60.5);
		const m = roundsTo(ruins.health(id), 'lastleg');
		for (let k = 0; k < m; k++) ruins.hit('round', at, 60.5);
		const last = gaps(60.5, 60.5 + RUIN_STAGES.floorS - 0.1);
		const [hlo, hhi] = RUIN_STAGES.tremor.heavy;
		expect(heavy.length).toBeGreaterThanOrEqual(Math.floor(60 / hhi) - 1);
		expect(heavy.length).toBeLessThanOrEqual(Math.ceil(60 / hlo) + 1);
		const rate = (ts: number[], over: number) => ts.length / over;
		expect(rate(last, RUIN_STAGES.floorS)).toBeGreaterThan(2 * rate(heavy, 60));
		// The same run again: the same tremors.
		const again = new Ruins(layout);
		for (let k = 0; k < n; k++) again.hit('round', at, 0);
		const times: number[] = [];
		for (let k = 0; k * STEP < 60.5; k++)
			for (const e of again.step(k * STEP)) if (e.kind === 'tremor') times.push(k * STEP);
		expect(times).toEqual(heavy);
	});

	it('none before the heavy stage, none once it is coming down', () => {
		const ruins = new Ruins(layout, { floor: false });
		const id = median;
		const n = roundsTo(ruins.health(id), 'medium');
		for (let k = 0; k < n; k++) ruins.hit('round', onWall(id), 0);
		for (let k = 0; k < 1200; k++)
			expect(ruins.step(k * STEP).some((e) => e.kind === 'tremor' && e.building === id)).toBe(
				false
			);
		ruins.hit('dumbfire', onWall(id), 20);
		ruins.step(20);
		expect(ruins.stage(id)).toBe('rumbling');
		for (let k = 0; k < 240; k++)
			expect(ruins.step(20 + k * STEP).some((e) => e.kind === 'tremor' && e.building === id)).toBe(
				false
			);
	});

	it('are felt inside the building and on its roof, not on the street beside it', () => {
		const p = layout.buildings[median]!.parts[0]!;
		const mid = { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 };
		expect(feelsTremor(layout, median, { ...mid, y: p.y0 + 1 })).toBe(true);
		expect(feelsTremor(layout, median, { ...mid, y: p.y1 + 0.2 })).toBe(true);
		expect(feelsTremor(layout, median, { ...mid, y: p.y1 + 5 })).toBe(false);
		expect(feelsTremor(layout, median, { ...mid, y: p.y1 + 5 }, 8)).toBe(true);
		expect(feelsTremor(layout, median, { x: p.x0 - 3, y: p.y0 + 1, z: mid.z })).toBe(false);
	});
});

describe('the rubble (#1632)', () => {
	it('burns and smokes longer than #454s; ?ruinstages=off is todays', () => {
		const long = new Ruins(layout);
		const today = new Ruins(layout, { longSmoke: false });
		for (const r of [long, today]) {
			r.waive(small);
			r.hit('dumbfire', onWall(small), 0);
			r.step(0);
			r.step(RUIN.rumbleS);
		}
		const after = RUIN.rumbleS;
		expect(today.phase(small, after + RUIN.burnS + 1)).toBe('smoking');
		expect(long.phase(small, after + RUIN.burnS + 1)).toBe('burning');
		expect(today.phase(small, after + RUIN.smokeS + 1)).toBe('quiet');
		expect(long.phase(small, after + RUIN.smokeS + 1)).toBe('smoking');
		expect(long.phase(small, after + RUIN_STAGES.smokeS + 1)).toBe('quiet');
		expect(pickRuinStages('')).toBe(true);
		expect(pickRuinStages('?ruinstages=off')).toBe(false);
	});

	it('a new run puts every stage, floor and tremor back', () => {
		const ruins = new Ruins(layout);
		underFire(ruins, median, 3);
		expect(ruins.damageStage(median)).toBe('lastLeg');
		ruins.reset();
		expect(ruins.damageStage(median)).toBeNull();
		expect(ruins.lastLeg(median, 4)).toBeNull();
		expect(ruins.health(median).hp).toBe(ruins.max[median]);
		for (let k = 0; k < 600; k++) expect(ruins.step(4 + k * STEP)).toEqual([]);
	});
});
