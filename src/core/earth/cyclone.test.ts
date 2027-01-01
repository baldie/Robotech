// The Cyclone in the Earth town (#2894), ridden as the game rides it: the
// pilot's hands through `stepRun`, from the spot a run starts on.
import { describe, expect, it } from 'vitest';
import { dressCity, footprint } from '../city/dressing';
import { citySim } from '../city/simCity';
import { kitSolidity } from '../city/solids';
import { CYCLONE_FLAT_OUT, DRIVE, forwardSpeed, type Drive } from '../drive';
import { footStick } from '../input/foot';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { applyHit, driveOffer, stepRun, type Run, type RunInput, type RunStep } from '../run';
import { isRuinId } from './ruinPlans';
import { EARTH_TOWN, TOWN, townLayout } from './town';
import { earthBikeOnRadar, parkedCyclone } from './garageStep';
import { CYCLONE_LOOK } from '../onfoot/loot';
import { createRadar, RADAR } from '../onfoot/radar';

function earth(search: string, seed = 5) {
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, seed, { lowPower: false, graze: data.graze })
	});
}
const rules = earth('?biome=earth&cityseed=5');
/** ...with nobody thrown off it (#4093, ./thrown.test), for what the bike alone does at a wall. */
const held = earth('?biome=earth&cityseed=5&thrown=off');
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const bikeOf = (r = rules) => r.drive!.cars.find((c) => c.cls === 'cyclone');
const stick = (forward: number, right = 0, sprint = false) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, right, sprint, gas: forward > 0 }) });
const FLAT_OUT = stick(1, 0, true);
const BRAKE = stick(-1);
const STILL = hands();

function play(run: Run, ticks: number, input: RunInput, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput, r = rules) =>
	play(run, ticks, input, r).at(-1)!.run;
/** On the brake until it stands, then hands off. */
function stopped(run: Run): Run {
	for (let t = 0; t < 600 && run.drive && forwardSpeed(run.drive) > 0.5; t++)
		run = after(run, 1, BRAKE);
	return after(run, 60, STILL);
}
/** In the saddle where it stands as the run starts. */
function mounted(r = rules): Run {
	const run = begin(r);
	const left = run.cars?.find((c) => c.id === bikeOf(r)?.id);
	expect(left, 'a Cyclone standing somewhere').toBeDefined();
	const beside = placePilot(run, r, { x: left!.x, y: left!.y, z: left!.z - 0.9 }, 0);
	const on = after(beside, 1, use, r);
	expect(on.drive?.cls).toBe('cyclone');
	return on;
}
/** In the saddle at (x, z), facing `heading`, at `speed`. */
const riding = (x: number, z: number, heading: number, speed = 0, r = rules): Run => {
	const run = mounted(r);
	const at: Partial<Drive> = {
		x,
		z,
		heading,
		vx: Math.sin(heading) * speed,
		vz: Math.cos(heading) * speed
	};
	return { ...run, drive: { ...run.drive!, ...at } };
};

describe('the Cyclone (#2894)', () => {
	it('stands a few steps from where the pilot starts, clear of everything, at its true size', () => {
		for (const seed of [1, 5, 42]) {
			const search = `?biome=earth&cityseed=${seed}`;
			const r = seed === 5 ? rules : earth(search, seed);
			const run = begin(r);
			const bike = bikeOf(r);
			expect(bike, `seed ${seed}`).toMatchObject({ hw: 0.25, hd: 1.2, h: 1.2 });
			// The one vehicle that runs: every car the town has is dead (#2893), and its spare is shut away (#2902).
			const found = r.drive!.cars.filter((c) => !c.seized && r.drive!.condition(c.id) !== 'gone');
			expect(found.filter((c) => c.id !== bike!.id)).toEqual([]);
			expect(run.cars!.map((c) => c.id)).toEqual([bike!.id]);
			const { x, y, z } = bike!;
			const { position } = run.foot!;
			const away = Math.hypot(x - position.x, z - position.z);
			expect(away).toBeGreaterThan(2);
			expect(away).toBeLessThan(8);
			const near = r
				.foot!.world.near(x, z, 1.5, y + 0.3, y + 1.2)
				.filter((b) => b.center.y + b.half.y > y + 0.3);
			expect(near, `seed ${seed}, something in its way`).toEqual([]);
			// Walked into, not through.
			const met = placePilot(run, r, { x, y, z: z - 2 }, 0);
			expect(after(met, 90, stick(1), r).foot!.position.z).toBeLessThan(z - 0.4);
		}
	});

	it('is ridden, left, walked away from, come back to and ridden again, out on the sand', () => {
		let run = mounted();
		expect(driveOffer(run, rules)).toBe('out');
		// Out of town the short way, off the end of the road.
		run = riding(-TOWN.mainReach - 5, 30, -Math.PI / 2);
		run = stopped(after(run, 240, FLAT_OUT));
		const spot = { x: run.drive!.x, z: run.drive!.z };
		expect(spot.x).toBeLessThan(-TOWN.mainReach - 100);
		run = after(run, 1, use);
		expect(run.drive ?? null).toBeNull();
		run = after(run, 300, stick(1));
		const left = () => run.cars!.find((c) => c.id === bikeOf()!.id)!;
		expect(
			Math.hypot(run.foot!.position.x - spot.x, run.foot!.position.z - spot.z)
		).toBeGreaterThan(15);
		expect(left()).toMatchObject({ x: spot.x, z: spot.z, dead: false });
		// Back to it, and on again.
		run = placePilot(run, rules, { x: spot.x, y: 0, z: spot.z - 0.9 }, 0);
		run = after(run, 1, use);
		expect(run.drive?.id).toBe(bikeOf()!.id);
		expect(rules.drive!.code.engineOn(run.drive!)).toBe(true);
		expect(forwardSpeed(after(run, 60, stick(1)).drive!)).toBeGreaterThan(8);
	});

	it('gets on from either side, always to the saddle', () => {
		const run = begin();
		const bike = bikeOf();
		expect(bike).toBeDefined();
		for (const side of [-0.9, 0.9]) {
			const across = { x: bike!.x + Math.cos(bike!.heading) * side, y: 0 };
			const at = { ...across, z: bike!.z - Math.sin(bike!.heading) * side };
			const step = play(placePilot(run, rules, at, 0), 1, use).at(-1)!;
			expect(step.drive?.in).toMatchObject({ runs: true, seat: 'driver', bike: true });
		}
	});

	it('runs flat out at canon’s 200 km/h across the sand, over twice any car', () => {
		const out = after(riding(-250, 520, Math.PI / 2), 360, FLAT_OUT).drive!;
		expect(forwardSpeed(out)).toBeCloseTo(CYCLONE_FLAT_OUT, 1);
		const { car, sedan, van, cyclone } = DRIVE.classes;
		// At its own top speed too it leaves the quickest car behind.
		expect(cyclone.top).toBeGreaterThan(Math.max(car.top, sedan.top, van.top) * DRIVE.boost.top);
	});

	it('goes anywhere outdoors: over a yard, off the road’s end and out to the edge of the map', () => {
		// Off the main street between two houses, through the yards and out of town.
		const town = townLayout(5);
		// ...and past the trees, rocks and cacti (#3407), which stop it.
		const stops = dressCity(town, { lowPower: false }).filter(
			(p) => p.item.startsWith('nature/') && kitSolidity(p.item) !== 'open' && p.z > 0
		);
		const clear = (x: number) =>
			town.buildings.every((b) => x < b.lot.x0 - 2 || x > b.lot.x1 + 2) &&
			stops.every((p) => Math.abs(p.x - x) > footprint(p.item, p.scale) + 2);
		let lane = -TOWN.mainReach + 20;
		while (lane < TOWN.mainReach && !clear(lane)) lane++;
		// The storm (#2899) turns it round before that: here with none.
		const calm = earth('?biome=earth&cityseed=5&sandstorm=off');
		const out = after(riding(lane, 8, 0, 0, calm), 1200, FLAT_OUT, calm).drive!;
		expect(out.z).toBeGreaterThan(EARTH_TOWN.ground.z1 - 40);
		expect(out.z).toBeLessThanOrEqual(EARTH_TOWN.ground.z1);
	});

	it('never goes indoors, nor through a wall or a post, however fast, and keeps its rider', () => {
		const { buildings } = townLayout(5);
		for (const [i, b] of buildings.entries()) {
			// Standing ruins (#3405) are meant to be entered through their open gaps, canopies and legs.
			if (b.prefab && isRuinId(b.prefab.id)) continue;
			// Under a home's porch roof (#2912) it may: its walls are its last part.
			const lot = b.prefab ? b.parts.at(-1)! : b.lot;
			const x = (lot.x0 + lot.x1) / 2;
			const z = (lot.z0 + lot.z1) / 2;
			const run = riding(x, lot.z0 - 25, 0, CYCLONE_FLAT_OUT, held);
			for (const { run: now } of play(run, 90, FLAT_OUT, held)) {
				expect(now.drive, `house ${i}: off it`).toBeTruthy();
				const d = now.drive!;
				const inside = d.x > lot.x0 && d.x < lot.x1 && d.z > lot.z0 && d.z < lot.z1;
				expect(inside, `house ${i} (${x}, ${z}): indoors`).toBe(false);
				expect(d.dead || d.health < DRIVE.classes.cyclone.health, `house ${i}: hurt`).toBe(false);
				expect(now.death.mia).toBeNull();
			}
		}
	}, 20_000);

	it('stops at a post in its way at full speed, and is slowed by it', () => {
		// A tree's trunk is thinner than a step at 200 km/h is long.
		// With nothing else in the way up to it: a yard's fence (#2912) would slow it first.
		const all = [...rules.foot!.world.near(0, 0, 200, 0.6, 1)];
		const posts = all.filter(
			(b) =>
				b.half.x < 0.35 &&
				b.half.z < 0.35 &&
				b.half.y > 1 &&
				!all.some(
					({ center: c, half: h }) =>
						Math.abs(c.x - b.center.x) < Math.max(h.x, h.z) + 1 &&
						c.z < b.center.z - 0.1 &&
						c.z + Math.max(h.x, h.z) > b.center.z - 7
				)
		);
		let met = 0;
		for (const post of posts.slice(0, 12)) {
			const { x, z } = post.center;
			const steps = play(riding(x, z - 6, 0, CYCLONE_FLAT_OUT, held), 20, stick(1), held);
			const first = steps.findIndex((s) => s.drive?.step?.bump !== undefined);
			if (first >= 0 && Math.abs(steps[first]!.run.drive!.z - z) < 3) met++;
		}
		expect(posts.length).toBeGreaterThan(5);
		expect(met, 'posts met').toBe(Math.min(12, posts.length));
	});

	it('leans into a turn, where a car leans out of it', () => {
		const right = after(riding(-300, 300, 0, 15), 40, stick(1, 1)).drive!;
		expect(right.steer).toBeGreaterThan(0.5);
		// + is the right side up: out of a right turn. Into it is the right side down.
		expect(right.roll).toBeLessThan(-0.3);
		const left = after(riding(-300, 300, 0, 15), 40, stick(1, -1)).drive!;
		expect(left.roll).toBeGreaterThan(0.3);
	});

	it('turns round inside a crossroads at town speed', () => {
		let run = riding(-300, 300, 0, 12);
		const from = run.drive!;
		let wide = 0;
		for (let t = 0; t < 240 && Math.cos(run.drive!.heading) > -0.95; t++) {
			run = after(run, 1, stick(Number(forwardSpeed(run.drive!) < 0.35 * 34), 1));
			wide = Math.max(wide, Math.abs(run.drive!.x - from.x));
		}
		expect(Math.cos(run.drive!.heading)).toBeLessThan(-0.9);
		expect(wide).toBeLessThan(13);
	});

	it('rides over what is left of a house that came down', () => {
		// (A lamp post past it would have them off, #4093.)
		const r = earth('?biome=earth&cityseed=5&shotruin=0:rubble&thrown=off');
		const { lot } = townLayout(5).buildings[0]!;
		const x = (lot.x0 + lot.x1) / 2;
		let run = after(begin(r), 600, STILL, r);
		expect(r.ruins!.fallen(0)).toBe(true);
		const seated = riding(x, lot.z0 - 6, 0, 12, r).drive!;
		run = { ...run, drive: seated };
		let [over, high] = [false, 0];
		for (const { run: now } of play(run, 400, stick(1), r)) {
			const d = now.drive!;
			over ||= d.z > lot.z0 + 4 && d.z < lot.z1 - 4;
			high = Math.max(high, d.y);
		}
		expect(over, 'on the rubble').toBe(true);
		expect(high).toBeGreaterThan(0.5);
	}, 20_000);

	it('hides its rider from nothing: a hit is the rider’s, as on foot', () => {
		const run = mounted();
		const hit = { victim: { kind: 'pilot' }, damage: 1 } as const;
		const struck = applyHit(run, hit, rules).run;
		expect(struck.death.mia).not.toBeNull();
	});

	it('rides on a phone’s button, steered by the left thumb (#3294)', () => {
		const RADIUS = 90;
		const drag = (dx: number, dy: number) =>
			hands({ foot: () => ({ ...onFoot.STAND_STILL, ...footStick(dx, dy, RADIUS), gas: true }) });
		const run = riding(-250, 200, Math.PI);
		const d = after(run, 120, drag(0, 0)).drive!;
		expect(d.boost).toBe(1);
		expect(forwardSpeed(d)).toBeGreaterThan(DRIVE.classes.cyclone.top);
		const bent = after(run, 90, drag(RADIUS, 0)).drive!;
		expect(Math.sin(bent.heading - run.drive!.heading)).not.toBeCloseTo(0, 1);
	});

	it('is back where it started on a retry', () => {
		const first = begin();
		expect(first.cars).toHaveLength(1);
		expect(first.cars![0]).toMatchObject({ id: bikeOf()!.id, x: bikeOf()!.x, z: bikeOf()!.z });
		expect(begin().cars).toEqual(first.cars);
	});
});

describe('parked Cyclone radar marker (#3730)', () => {
	const layout = townLayout(5);
	const emptyWorld = { layout, at: () => [] as number[] };
	const makeRadar = () =>
		createRadar({ known: () => [], collected: new Set<string>() }, emptyWorld, () => []);

	it('marks the Cyclone on dismount, tracks it while walking and turning, removes it on remount, and marks only the latest parking spot', () => {
		let run = mounted();
		// Mounted: no parked Cyclone marker.
		expect(earthBikeOnRadar(run, rules)).toBeNull();
		expect(parkedCyclone(run, rules)).toBeNull();

		// Ride to spot A and dismount.
		run = riding(-TOWN.mainReach - 5, 30, -Math.PI / 2);
		run = stopped(after(run, 180, FLAT_OUT));
		const spotA = { x: run.drive!.x, y: run.drive!.y, z: run.drive!.z };
		run = after(run, 1, use);
		expect(run.drive ?? null).toBeNull();
		const markA = earthBikeOnRadar(run, rules);
		expect(markA).toMatchObject({
			x: spotA.x,
			y: spotA.y,
			z: spotA.z,
			shape: 'cyclone',
			colour: CYCLONE_LOOK.colour
		});

		// Walk away and turn: radar contact stays tied to spot A (on scope, then held on rim).
		const radar = makeRadar();
		const walked = after(run, 240, stick(1));
		expect(
			Math.hypot(walked.foot!.position.x - spotA.x, walked.foot!.position.z - spotA.z)
		).toBeGreaterThan(10);
		const markWalked = earthBikeOnRadar(walked, rules)!;
		expect(markWalked).toMatchObject({ x: spotA.x, z: spotA.z, shape: 'cyclone' });
		const facingNorth = radar
			.foot(walked.foot!.position, 0, 16, [], markWalked)
			.contacts.filter((k) => k.kind === 'spare');
		expect(facingNorth).toHaveLength(1);
		expect(facingNorth[0]).toMatchObject({
			shape: 'cyclone',
			colour: CYCLONE_LOOK.colour,
			held: true
		});
		const dx = spotA.x - walked.foot!.position.x;
		const dz = spotA.z - walked.foot!.position.z;
		expect(facingNorth[0]!.right).toBeCloseTo(dx / RADAR.range, 5);
		expect(facingNorth[0]!.ahead).toBeCloseTo(dz / RADAR.range, 5);

		// Turning 90° clockwise (facing +x) rotates the contact 90° counter-clockwise on the heading-up scope.
		const facingEast = radar
			.foot(walked.foot!.position, Math.PI / 2, 16, [], markWalked)
			.contacts.filter((k) => k.kind === 'spare');
		expect(facingEast[0]!.right).toBeCloseTo(-dz / RADAR.range, 5);
		expect(facingEast[0]!.ahead).toBeCloseTo(dx / RADAR.range, 5);

		// Walking well past scope range pins the marker on the edge in spot A's direction.
		const farPilot = placePilot(walked, rules, { x: spotA.x - 140, y: 0, z: spotA.z }, 0);
		const farContact = radar
			.foot(farPilot.foot!.position, 0, 16, [], earthBikeOnRadar(farPilot, rules))
			.contacts.find((k) => k.kind === 'spare')!;
		expect(farContact).toMatchObject({ rim: true, held: true, shape: 'cyclone', lit: 1 });
		expect(farContact.right).toBeCloseTo(1, 5);
		expect(farContact.ahead).toBeCloseTo(0, 5);

		// Return to spot A and remount: marker disappears immediately.
		run = placePilot(walked, rules, { x: spotA.x, y: 0, z: spotA.z - 0.9 }, 0);
		run = after(run, 1, use);
		expect(run.drive?.id).toBe(bikeOf()!.id);
		expect(earthBikeOnRadar(run, rules)).toBeNull();
		expect(
			radar
				.foot(run.foot!.position, run.foot!.yaw, 16, [], earthBikeOnRadar(run, rules))
				.contacts.filter((k) => k.kind === 'spare')
		).toHaveLength(0);

		// Ride to spot B and dismount again: only spot B is marked.
		run = riding(-TOWN.mainReach - 40, -60, Math.PI);
		run = stopped(after(run, 120, FLAT_OUT));
		const spotB = { x: run.drive!.x, y: run.drive!.y, z: run.drive!.z };
		expect(Math.hypot(spotB.x - spotA.x, spotB.z - spotA.z)).toBeGreaterThan(50);
		run = after(run, 1, use);
		expect(run.drive ?? null).toBeNull();
		const markB = earthBikeOnRadar(run, rules)!;
		expect(markB).toMatchObject({
			x: spotB.x,
			y: spotB.y,
			z: spotB.z,
			shape: 'cyclone',
			colour: CYCLONE_LOOK.colour
		});
		const contactsB = radar
			.foot(run.foot!.position, 0, 16, [], markB)
			.contacts.filter((k) => k.kind === 'spare');
		expect(contactsB).toHaveLength(1);
	});

	it('marks the Cyclone after running dry so the pilot can find it with Protoculture, and hides it when MIA or ridden by another player', () => {
		let run = riding(-TOWN.mainReach - 20, 20, 0, 0);
		// Tank runs dry -> forced dismount.
		run = { ...run, tank: { ...run.tank!, level: 0 }, drive: { ...run.drive!, dry: true } };
		const off = after(run, 5, STILL);
		expect(off.drive ?? null).toBeNull();
		const mark = earthBikeOnRadar(off, rules);
		expect(mark).toMatchObject({ shape: 'cyclone', colour: CYCLONE_LOOK.colour });

		// Another player riding it in multiplayer is not marked as our parked bike.
		const theirs: Run = {
			...off,
			cars: off.cars!.map((c) => (c.id === bikeOf()!.id ? { ...c, drivenBy: 2 } : c))
		};
		expect(earthBikeOnRadar(theirs, rules)).toBeNull();

		// Dead pilot sees no parked bike marker.
		const dead = applyHit(off, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
		expect(dead.death.mia).not.toBeNull();
		expect(earthBikeOnRadar(dead, rules)).toBeNull();
	});
});
