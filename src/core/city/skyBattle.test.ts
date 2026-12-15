import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { CITY } from './layout';
import {
	battleTilt,
	cityTilt,
	easeTilt,
	GLASS_X,
	glassInView,
	heldTilt,
	pickSkyBattle,
	pickSkyHold,
	screenReach,
	SKY_BATTLE,
	skylineAngle,
	skylineOf,
	type SkyGaze,
	type SkyHold
} from './skyBattle';
import { eyesOf, sightReport } from './skyBattle.checks';

const city = macrossCity(7);
const sky = skylineOf(city);
const boulevard = city.streets.find((s) => s.median > 0)!;
const lane = boulevard.at + boulevard.median / 2 + (boulevard.width - boulevard.median) / 4;

describe('the battle seen from the city (#1013)', () => {
	it('is raised unless the link asks for the old placement', () => {
		expect(pickSkyBattle('')).toBe('high');
		expect(pickSkyBattle('?skybattle=low')).toBe('low');
		expect(pickSkyBattle('?skybattle=LOW')).toBe('low');
		expect(pickSkyBattle('?skybattle=what')).toBe('high');
	});

	it('climbs over the roofs from the street, within its clamp', () => {
		const eye = { x: 0, y: 2, z: lane };
		expect(skylineAngle(sky, eye)).toBeGreaterThan(0);
		const tilt = battleTilt(sky, eye);
		expect(tilt).toBeGreaterThan(4 * (Math.PI / 180));
		expect(tilt).toBeLessThanOrEqual(SKY_BATTLE.max);
	});

	it('stays level where nothing stands between the eye and the glass', () => {
		expect(skylineAngle(sky, { x: CITY.x1 - 60, y: 2, z: 0 })).toBe(-Infinity);
		expect(battleTilt(sky, { x: CITY.x1 - 60, y: 120, z: 0 })).toBe(0);
		// Facing nothing but a side wall: nothing to clear.
		expect(battleTilt(sky, { x: CITY.x1 + 50, y: 2, z: 0 })).toBe(0);
	});

	it('takes the first frame at once and eases after', () => {
		expect(easeTilt(null, 0.3, 0)).toBe(0.3);
		const step = easeTilt(0, 0.3, 1 / 60);
		expect(step).toBeGreaterThan(0);
		expect(step).toBeLessThan(0.05);
		expect(easeTilt(0, 0.3, 10)).toBeCloseTo(0.3, 6);
		expect(easeTilt(0.2, 0.3, 0)).toBe(0.2);
	});

	// The category, not the one shot: every viewpoint against the real roofs of a seeded sample.
	for (const seed of [7, 1234]) {
		it(`shows more of itself than before from every viewpoint, city ${seed}`, () => {
			const layout = seed === 7 ? city : macrossCity(seed);
			const r = sightReport(layout, eyesOf(layout));
			expect(r.worse).toEqual([]);
			expect(r.needless).toEqual([]);
			// The `city-window` kind of view, open to the glass: level, as it was.
			const sky = skylineOf(layout);
			for (const eye of eyesOf(layout).filter((e) => e.what === 'near the glass'))
				expect(battleTilt(sky, eye), `${eye.x} ${eye.y} ${eye.z}`).toBeLessThan(
					2 * (Math.PI / 180)
				);
			// On the horizon, the street saw none of it; raised, a good share clears the roofs.
			expect(r.low['on foot']).toBeLessThan(0.05);
			for (const what of ['on foot', 'battloid', 'guardian', 'fighter', 'footbridge'])
				expect(r.high[what], what).toBeGreaterThan(0.25);
			for (const what of Object.keys(r.low))
				expect(r.high[what]!, what).toBeGreaterThanOrEqual(r.low[what]! - 0.02);
		});
	}
});

/** The camera's own vertical jitter (#1234): a step's bob, a Battloid's stride, a shake. */
const JITTER = [-0.15, -0.08, -0.03, 0.03, 0.08, 0.15];

/** How many times the battle re-seats along `path`, holding from its first eye. */
function reseats(sky: ReturnType<typeof skylineOf>, path: { x: number; y: number; z: number }[]) {
	let held = heldTilt(sky, path[0]!, null),
		moves = 0;
	for (const eye of path.slice(1)) {
		const next = heldTilt(sky, eye, held);
		if (next.tilt !== held.tilt) moves++;
		held = next;
	}
	return moves;
}

describe('the battle seen from the city sits at infinity (#1234)', () => {
	it('takes the best tilt at once on a cut', () => {
		for (const eye of eyesOf(city))
			expect(heldTilt(sky, eye, null).tilt).toBe(battleTilt(sky, eye));
	});

	it('never moves for the camera bob or a shake, from any viewpoint', () => {
		for (const eye of eyesOf(city)) {
			const held = heldTilt(sky, eye, null);
			for (const dy of JITTER)
				expect(heldTilt(sky, { ...eye, y: eye.y + dy }, held).tilt, `${eye.what} ${dy}`).toBe(
					held.tilt
				);
		}
	});

	it('holds still while bobbing in place, on foot and in a Battloid', () => {
		for (const y of [1.7, 6]) {
			const path = Array.from({ length: 240 }, (_, i) => ({
				x: 0,
				y: y + 0.15 * Math.abs(Math.sin(i * 0.4)) + 0.03 * Math.sin(i * 3.1),
				z: lane
			}));
			expect(reseats(sky, path)).toBe(0);
		}
	});

	it('climbs and walks without following the eye, re-seating only now and then', () => {
		// Today's per-frame best tilt changed on every few metres of a walk and
		// every few metres of a climb, each change a glide up or down on screen.
		const walk = Array.from({ length: 1200 }, (_, i) => ({ x: -600 + i, y: 1.7, z: lane }));
		const climb = Array.from({ length: 800 }, (_, i) => ({ x: 0, y: 1.7 + i * 0.3, z: lane }));
		const followed = (path: typeof walk) =>
			path.filter((e, i) => i > 0 && battleTilt(sky, e) !== battleTilt(sky, path[i - 1]!)).length;
		for (const path of [walk, climb]) {
			expect(reseats(sky, path)).toBeLessThan(followed(path) / 3);
			expect(reseats(sky, path)).toBeLessThanOrEqual(8);
		}
	});

	it('re-seats where the roofs would hide the battle it held', () => {
		const eye = { x: 0, y: 2, z: lane };
		const level = { tilt: 0, y: eye.y };
		expect(heldTilt(sky, eye, level).tilt).toBe(battleTilt(sky, eye));
		expect(heldTilt(sky, eye, level).tilt).toBeGreaterThan(4 * (Math.PI / 180));
	});
});

type Eye = { x: number; y: number; z: number };
/** A gaze yawed off +x (toward +z) and pitched up, with a 16:9 screen's reach at the game's lens. */
const REACH = screenReach(0.83, 1920, 1080);
function gaze(yaw: number, pitch = 0, reach = REACH): SkyGaze {
	return {
		forward: {
			x: Math.cos(pitch) * Math.cos(yaw),
			y: Math.sin(pitch),
			z: Math.cos(pitch) * Math.sin(yaw)
		},
		reach
	};
}
const DEG = Math.PI / 180;

/**
 * Every way play moves the eye near the window (#1511): walking, driving and
 * flying up to the glass and along it at every height, climbing and coming
 * down (a fighter's descent, a Guardian or Battloid landing, the stairs down
 * to the esplanade), with the step's bob, and turning while it moves.
 */
function playPaths(): { what: string; eyes: Eye[] }[] {
	const out: { what: string; eyes: Eye[] }[] = [];
	const bob = (i: number) => 0.15 * Math.abs(Math.sin(i * 0.4)) + 0.03 * Math.sin(i * 3.1);
	for (const z of [-300, 0, lane, 250]) {
		for (const y of [1.7, 2.5, 12, 40, 120]) {
			out.push({
				what: `up to the glass at ${y} m, z ${z.toFixed(0)}`,
				eyes: Array.from({ length: 700 }, (_, i) => ({
					x: GLASS_X - 1000 + i * 1.4,
					y: y + bob(i),
					z
				}))
			});
		}
		for (const d of [20, 60, 150, 300, 600]) {
			out.push({
				what: `coming down ${d} m from the glass, z ${z.toFixed(0)}`,
				eyes: Array.from({ length: 600 }, (_, i) => ({ x: GLASS_X - d, y: 302 - i * 0.5, z }))
			});
			out.push({
				what: `climbing ${d} m from the glass, z ${z.toFixed(0)}`,
				eyes: Array.from({ length: 600 }, (_, i) => ({ x: GLASS_X - d, y: 2 + i * 0.5, z }))
			});
			out.push({
				what: `a dive toward the glass from ${d + 300} m`,
				eyes: Array.from({ length: 300 }, (_, i) => ({
					x: GLASS_X - d - 300 + i,
					y: 200 - i * 0.6,
					z
				}))
			});
		}
	}
	for (const y of [1.7, 12, 60, 120])
		for (const d of [20, 60, 150, 300])
			out.push({
				what: `along the glass ${d} m off at ${y} m`,
				eyes: Array.from({ length: 520 }, (_, i) => ({
					x: GLASS_X - d,
					y: y + bob(i),
					z: -650 + i * 2.5
				}))
			});
	return out;
}

/** The tilts shown along `eyes`, the gaze at each step from `look`. */
function shown(eyes: Eye[], look: (i: number) => SkyGaze, policy = cityTilt): number[] {
	let held: SkyHold | null = null;
	return eyes.map((eye, i) => (held = policy(sky, eye, held, look(i))).tilt);
}

describe('the battle seen through the window holds still as the eye moves (#1511)', () => {
	it('knows when the window wall can be on screen', () => {
		expect(glassInView(gaze(0))).toBe(true);
		// Side on to the glass, its near edge is in the picture.
		expect(glassInView(gaze(90 * DEG))).toBe(true);
		expect(glassInView(gaze(-90 * DEG))).toBe(true);
		// Looking straight up or down the hold's height, the glass is at the picture's edge.
		expect(glassInView(gaze(0, 89 * DEG))).toBe(true);
		// Back to it, the whole picture behind the plane across the eye.
		expect(glassInView(gaze(180 * DEG))).toBe(false);
		expect(glassInView(gaze(150 * DEG))).toBe(false);
		// A portrait phone sees as far off its line of sight up and down.
		const tall = screenReach(0.83, 1080, 1920);
		expect(tall).toBeCloseTo(REACH, 6);
		expect(glassInView(gaze(90 * DEG + REACH + 1 * DEG))).toBe(true);
		expect(glassInView(gaze(90 * DEG + REACH + 4 * DEG))).toBe(false);
		// A wider screen reaches further.
		expect(screenReach(0.83, 2560, 1080)).toBeGreaterThan(REACH);
	});

	it('never moves while the glass can be seen, along every path play takes', () => {
		const turns: [string, (i: number) => SkyGaze][] = [
			['looking at the glass', () => gaze(0)],
			[
				'turning while moving',
				(i) => gaze(Math.sin(i * 0.05) * 95 * DEG, Math.sin(i * 0.031) * 0.5)
			],
			['looking down the window side on', (i) => gaze((i % 2 ? 1 : -1) * 120 * DEG)]
		];
		for (const path of playPaths())
			for (const [how, look] of turns) {
				const tilts = shown(path.eyes, look);
				expect(new Set(tilts).size, `${path.what}, ${how}`).toBe(1);
			}
	});

	it('moved with the eye before: the re-seat followed the sill down', () => {
		// The class #1511 was: coming down toward the glass, the sill hid the
		// front's low rays one by one and the battle climbed with each metre.
		const down = playPaths().filter((p) => p.what.startsWith('coming down'));
		const moves = down.map((p) => new Set(shown(p.eyes, () => gaze(0), heldTilt)).size - 1);
		expect(Math.max(...moves)).toBeGreaterThanOrEqual(10);
	});

	it('re-seats once the eye looks away, and holds that when it looks back', () => {
		// Landed on the esplanade 60 m from the glass after coming down from 150 m.
		const eyes = Array.from({ length: 300 }, (_, i) => ({
			x: GLASS_X - 60,
			y: 150 - i * 0.49,
			z: 0
		}));
		const facing = shown(eyes, () => gaze(0));
		const ground = eyes.at(-1)!;
		const best = heldTilt(sky, ground, { tilt: facing.at(-1)!, y: eyes.at(-2)!.y });
		expect(best.tilt).not.toBe(facing.at(-1));
		// Turned round: the battle re-seats where nobody sees it...
		const away = cityTilt(sky, ground, { tilt: facing.at(-1)!, y: ground.y }, gaze(180 * DEG));
		expect(away.tilt).toBe(best.tilt);
		// ...and holds it, turned back and walking about.
		let held = away;
		for (let i = 0; i < 200; i++)
			held = cityTilt(
				sky,
				{ ...ground, z: i * 0.7, y: ground.y + 0.1 * Math.sin(i) },
				held,
				gaze(0)
			);
		expect(held.tilt).toBe(away.tilt);
	});

	it('takes the best tilt at once on a cut, wherever it looks', () => {
		for (const eye of eyesOf(city).slice(0, 40))
			for (const look of [gaze(0), gaze(180 * DEG)])
				expect(cityTilt(sky, eye, null, look).tilt).toBe(battleTilt(sky, eye));
	});
});

describe('how the city battle re-seats is an open card (#1532)', () => {
	it('re-seats as shipped unless the link asks it to hold still', () => {
		expect(pickSkyHold('')).toBe('reseat');
		expect(pickSkyHold('?skyhold=still')).toBe('still');
		expect(pickSkyHold('?skyhold=STILL')).toBe('still');
		expect(pickSkyHold('?skyhold=what')).toBe('reseat');
	});

	it('costs this much: held still, a descent facing the glass ends low; looking away raises it', () => {
		// The card's trade-off, kept visible: down from 300 m to the street, 60 m
		// and 300 m from the glass, facing it all the way.
		for (const d of [60, 300]) {
			const eyes = Array.from({ length: 600 }, (_, i) => ({
				x: GLASS_X - d,
				y: 302 - i * 0.5,
				z: 0
			}));
			const still = shown(eyes, () => gaze(0)).at(-1)!;
			const reseat = shown(eyes, () => gaze(0), heldTilt).at(-1)!;
			expect(still, `${d} m`).toBe(0);
			expect(reseat, `${d} m`).toBeGreaterThan(8 * DEG);
			const turned = cityTilt(
				sky,
				eyes.at(-1)!,
				{ tilt: still, y: eyes.at(-1)!.y },
				gaze(180 * DEG)
			);
			expect(turned.tilt, `${d} m`).toBeGreaterThan(8 * DEG);
		}
	});
});
