import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { localTop, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	level,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from '../guardian/guardian';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import type { Vec3 } from '../math';
import { cityProxies, createCityGraze } from './biome';
import { deckCars } from './dressing';
import { itemSize } from './kits';
import { levelsOf, macrossCity, TERRACE_RISE, TRAM_STAIR, type Ramp } from './levels';

/**
 * The levels hold every form (#297, as #295's hold.test.ts holds the hold): a
 * Guardian and a Battloid walk up and down the ramps and stairs and across
 * the road bridges without snagging, floating or sinking, the terrace walls
 * stop them, and the fighter's sweep holds against every new surface at full
 * boost.
 */
// The grid city (#664's avenue off): the buildings and spots below were picked in it.
const city = macrossCity(7, { avenue: false, hull: false });
const lv = levelsOf(city);
const proxies = cityProxies(city);
const graze = createCityGraze(city, defaultGrazeTuning);
const world: GuardianWorld = {
	graze,
	grazeRadius: defaultGrazeTuning.radius,
	ground: proxies,
	minSpeed: 40
};

/** The highest box top under (x, z) at or below `y`: the surface the soles should be on. */
function surfaceUnder(x: number, z: number, y: number): number {
	let top = -Infinity;
	for (const b of proxies) {
		const q = b.orientation;
		if (Math.abs(q.x) > 1e-9 || Math.abs(q.z) > 1e-9 || Math.abs(q.y) > 1e-9) continue;
		if (Math.abs(x - b.center.x) > b.half.x || Math.abs(z - b.center.z) > b.half.z) continue;
		const t = b.center.y + b.half.y;
		if (t <= y + 1e-6) top = Math.max(top, t);
	}
	return top;
}

const walk = (forward: number, yaw = 0): InputIntent => ({
	pitch: -forward,
	yaw,
	roll: 0,
	throttle: 0,
	boost: false
});

interface Walked {
	mode: ModeState;
	craft: FlightState;
	/** The worst gap between the soles and the surface under them, while grounded. */
	float: number;
	/** The deepest the soles went into the surface under them. */
	sink: number;
}

function stroll(
	tuning: GuardianTuning,
	mode: ModeState,
	craft: FlightState,
	intent: InputIntent,
	seconds: number,
	until: (p: Vec3) => boolean = () => false
): Walked {
	let float = 0,
		sink = 0;
	for (let t = 0; t < seconds * 1000; t += STEP_MS) {
		({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world));
		const foot = mode.stand > 0.99 ? tuning.battloid!.footHeight : tuning.footHeight;
		const sole = craft.position.y - foot;
		const under = surfaceUnder(craft.position.x, craft.position.z, sole + 0.05);
		if (mode.grounded) float = Math.max(float, sole - under);
		sink = Math.max(sink, under - sole);
		if (until(craft.position)) break;
	}
	return { mode, craft, float, sink };
}

const guardian = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const battloid = (): ModeState => ({ ...guardian(), form: 'battloid', stand: 1 });
const G = { ...defaultGuardianTuning };
const B = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };

/** Standing at the low end of a ramp, facing up it, a few metres out from the wall. */
function atFoot(r: Ramp, foot: number, back = 8): FlightState {
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1' ? 1 : -1;
	const across = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
	const start = alongX ? (up > 0 ? r.x0 : r.x1) : up > 0 ? r.z0 : r.z1;
	const psi = alongX ? (up > 0 ? Math.PI / 2 : -Math.PI / 2) : up > 0 ? 0 : Math.PI;
	const s = start - up * back;
	return {
		position: alongX ? { x: s, y: foot, z: across } : { x: across, y: foot, z: s },
		orientation: level(psi),
		speed: 0
	};
}

/** How far the ramp's top is from the high end, along its climb: positive past it. */
function pastTop(r: Ramp, p: Vec3): number {
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1' ? 1 : -1;
	const end = alongX ? (up > 0 ? r.x1 : r.x0) : up > 0 ? r.z1 : r.z0;
	return ((alongX ? p.x : p.z) - end) * up;
}

const road = lv.ramps.find((r) => r.kind === 'road')!;
const stairs = lv.ramps.find((r) => r.kind === 'stairs' && r.y1 === TERRACE_RISE)!;

describe('the levels hold a walker (#297)', () => {
	for (const [name, tuning, mode] of [
		['Guardian', G, guardian],
		['Battloid', B, battloid]
	] as const) {
		const foot = mode().stand > 0 ? B.battloid.footHeight : G.footHeight;

		it(`${name} walks up a road ramp to its top without floating or sinking`, () => {
			// Up to just short of its open high end (step off sideways onto the terrace there).
			const out = stroll(
				tuning,
				mode(),
				atFoot(road, foot),
				walk(1),
				30,
				(p) => pastTop(road, p) > -2
			);
			expect(pastTop(road, out.craft.position)).toBeGreaterThan(-2);
			// It climbed: the soles reached the terrace's height somewhere along the top.
			expect(out.craft.position.y - foot).toBeGreaterThan(road.y1 - road.riser - 1e-6);
			expect(out.float).toBeLessThanOrEqual(road.riser + 1e-6);
			expect(out.sink).toBeLessThan(1e-6);
		});

		it(`${name} climbs a flight of stairs onto its terrace, then walks back down`, () => {
			const len = stairs.x1 - stairs.x0 + stairs.z1 - stairs.z0;
			const up = stroll(
				tuning,
				mode(),
				atFoot(stairs, foot),
				walk(1),
				30,
				(p) => pastTop(stairs, p) > -2
			);
			expect(pastTop(stairs, up.craft.position)).toBeGreaterThan(-2);
			expect(up.craft.position.y - foot).toBeGreaterThan(stairs.y1 - stairs.riser - 1e-6);
			expect(up.float).toBeLessThanOrEqual(stairs.riser + 1e-6);
			expect(up.sink).toBeLessThan(1e-6);
			// Turn about and walk down.
			const turned = { ...up.craft, orientation: level(Math.PI + Math.atan2(...dirOf(stairs))) };
			const down = stroll(tuning, up.mode, turned, walk(1), (len + 10) / (tuning.walkSpeed * 0.6));
			expect(down.craft.position.y - foot).toBeLessThan(stairs.y1);
			expect(down.sink).toBeLessThan(1e-6);
			expect(down.mode.grounded).toBe(true);
		});

		it(`${name} is stopped by a terrace's wall from the street`, () => {
			const t = lv.terraces.find((t) => t.kind === 'district')!;
			// Square on to its z0 wall, from the street, away from any ramp.
			const x = (t.x0 + t.x1) / 2;
			const craft: FlightState = {
				position: { x, y: foot, z: t.z0 - 8 },
				orientation: level(0),
				speed: 0
			};
			const free = lv.ramps.every((r) => r.x1 < x - 12 || r.x0 > x + 12 || r.z1 < t.z0 - 12);
			if (!free) craft.position.x = t.x0 + 6;
			const out = stroll(tuning, mode(), craft, walk(1), 4);
			expect(out.craft.position.z).toBeLessThan(t.z0);
			expect(out.craft.position.y - foot).toBeCloseTo(0, 3);
		});

		it(`${name} crosses a road bridge over a cut from one terrace to the next`, () => {
			const o = lv.overpasses[0]!;
			const alongX = o.axis === 'x';
			const across = alongX ? (o.z0 + o.z1) / 2 : (o.x0 + o.x1) / 2;
			const from = (alongX ? o.x0 : o.z0) - 10;
			const craft: FlightState = {
				position: alongX
					? { x: from, y: TERRACE_RISE + foot, z: across }
					: { x: across, y: TERRACE_RISE + foot, z: from },
				orientation: level(alongX ? Math.PI / 2 : 0),
				speed: 0
			};
			const span = alongX ? o.x1 - o.x0 : o.z1 - o.z0;
			const out = stroll(tuning, mode(), craft, walk(1), (span + 30) / (tuning.walkSpeed * 0.6));
			const p = out.craft.position;
			// Over the cut to the far kerb, where the buildings beyond keep its graze sphere off.
			expect((alongX ? p.x : p.z) - (alongX ? o.x1 : o.z1)).toBeGreaterThan(-2);
			expect(p.y - foot).toBeCloseTo(TERRACE_RISE, 3);
			expect(out.float).toBeLessThan(1e-6);
			expect(out.sink).toBeLessThan(1e-6);
		});

		it(`${name} walks into a car left on the highway, never through it (#322)`, () => {
			const hw = city.highway!;
			// A car on a straight run, walked at down its own line from 24 m back.
			const straight = (x: number, z: number, yaw: number) =>
				hw.spans.some(
					(s) =>
						Math.abs(s.yaw - yaw) < 1e-9 &&
						Math.abs((x - s.x) * Math.sin(s.yaw) + (z - s.z) * Math.cos(s.yaw)) < s.length / 2
				);
			const pick = deckCars(city)
				.filter((c) => c.y === hw.y)
				.map((c) => {
					const s = hw.spans.reduce((a, b) =>
						Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a
					);
					const back = { x: c.x - Math.sin(s.yaw) * 24, z: c.z - Math.cos(s.yaw) * 24 };
					return { c, s, back };
				})
				.find(({ s, back }) => straight(back.x, back.z, s.yaw))!;
			expect(pick).toBeDefined();
			const { c: car, s, back } = pick;
			const [, h] = itemSize(car.item);
			const craft: FlightState = {
				position: { x: back.x, y: hw.y + foot, z: back.z },
				orientation: level(s.yaw),
				speed: 0
			};
			// The legs keep their reach off it (footWalls); a Battloid steps up onto a car lower
			// than its step, and stands on its roof.
			const step = mode().stand > 0 ? B.battloid.stepUp : G.stepUp;
			let closest = Infinity,
				onRoof = false;
			stroll(tuning, mode(), craft, walk(1), 3, (p) => {
				const d = Math.hypot(p.x - car.x, p.z - car.z);
				if (p.y - foot < car.y + h - 0.05) closest = Math.min(closest, d);
				else if (d < 1) onRoof = true;
				return false;
			});
			if (h < step) expect(onRoof || closest > 2.5, `${car.item}: ${closest}`).toBe(true);
			else expect(closest, car.item).toBeGreaterThan(2.5);
		});
	}
});

function dirOf(r: Ramp): [number, number] {
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1' ? 1 : -1;
	return alongX ? [up, 0] : [0, up];
}

/** Is the point inside any of the boxes (the hold's slabs aside)? */
function insideAny(boxes: readonly Box[], p: Vec3): boolean {
	return boxes.some((b) => {
		const q = b.orientation;
		if (Math.abs(q.x) > 1e-9 || Math.abs(q.z) > 1e-9) return false;
		const yaw = 2 * Math.atan2(q.y, q.w);
		const dx = p.x - b.center.x,
			dz = p.z - b.center.z;
		const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
		const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
		return (
			Math.abs(lx) < b.half.x - 1e-6 &&
			Math.abs(lz) < b.half.z - 1e-6 &&
			p.y - b.center.y > -b.half.y + 1e-6 &&
			// Under a slanted roof (#793), under the slant.
			p.y - b.center.y < localTop(b, lx, lz) - 1e-6
		);
	});
}

describe('the levels hold the fighter at full boost (#297)', () => {
	const boost = 320;
	const fly = (from: Vec3, to: Vec3) => {
		const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
		const orientation = lookRotation(dir);
		const length = Math.hypot(dir.x, dir.y, dir.z);
		const step = (boost * STEP_MS) / 1000;
		let state = { position: from, orientation, speed: boost };
		let contacts = 0;
		for (let s = 0; s < length + 60; s += step) {
			const next = {
				...state,
				position: {
					x: state.position.x + (dir.x / length) * step,
					y: state.position.y + (dir.y / length) * step,
					z: state.position.z + (dir.z / length) * step
				}
			};
			const out = graze(state, next, STEP_MS);
			if (out.contact) contacts++;
			state = out.state;
			expect(
				insideAny(proxies, state.position),
				`inside a box at ${JSON.stringify(state.position)}`
			).toBe(false);
		}
		return { state, contacts };
	};

	it('stops it at a terrace wall, a ramp, a road bridge, the tram’s beam, a pylon and a station', () => {
		const t = lv.terraces.find((t) => t.kind === 'district')!;
		const o = lv.overpasses[0]!;
		const tram = lv.tram!;
		const station = tram.stations[1]!;
		const targets: [string, Vec3][] = [
			['terrace wall', { x: (t.x0 + t.x1) / 2, y: 4, z: t.z0 + 5 }],
			['road ramp', { x: (road.x0 + road.x1) / 2, y: 1, z: (road.z0 + road.z1) / 2 }],
			['road bridge', { x: (o.x0 + o.x1) / 2, y: TERRACE_RISE - 0.5, z: (o.z0 + o.z1) / 2 }],
			['tram beam', { x: (tram.pylons[3]! + tram.pylons[4]!) / 2, y: tram.y - 1, z: tram.z }],
			['tram pylon', { x: tram.pylons[5]!, y: 12, z: tram.z }],
			['station', { x: (station.x0 + station.x1) / 2, y: tram.y + 1, z: tram.z + 4 }]
		];
		for (const [name, at] of targets) {
			for (const from of [
				{ x: at.x - 150, y: at.y + 60, z: at.z - 40 },
				{ x: at.x + 40, y: at.y + 150, z: at.z + 30 },
				{ x: at.x, y: at.y + 5, z: at.z - 160 }
			]) {
				const { contacts } = fly(from, at);
				expect(contacts, name).toBeGreaterThan(0);
			}
		}
	});

	it('lets it fly the tram’s street at 16 m under the beam, untouched', () => {
		const tram = lv.tram!;
		const a = tram.x0 + 40,
			b = tram.x1 - 60;
		// Down the lanes, the 7 m graze sphere clear of the pylons down the crown,
		// on the side away from the stations' stairs (#932), which take the other.
		const z = tram.z - TRAM_STAIR.side * 9.5;
		expect(lv.tram!.stations.every((s) => s.stair.side === TRAM_STAIR.side)).toBe(true);
		const { contacts } = fly({ x: a, y: 16, z }, { x: b, y: 16, z });
		expect(contacts).toBe(0);
	});
});
