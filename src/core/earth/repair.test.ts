// Earth's roadside stops (#3435): three stops per town, each pairing a garage,
// Lunk's truck, its blue pole, and an outdoor repair kit rack — and refuelling
// stops mending the Cyclone.
import { describe, expect, it } from 'vitest';
import { DRIVE } from '../drive';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import {
	activeHold,
	driveOffer,
	heldBy,
	racksOut,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { WAVES } from '../waves/waves';
import { chipActions, useChips } from '../../ui/hud/chips';
import {
	GARAGE,
	garageApron,
	garageFor,
	garageFront,
	garagePlan,
	rectApart,
	spotFrom,
	within
} from './garage';
import { apart, dataOf, townOf } from './scout.checks';
import { scoutAt } from './scout';
import { TOWN } from './town';
import { TRUCK, truckApron, truckPlan } from './trucks';
import { truckNow } from './truckStep';

const { sim } = townOf(5);
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `&scout=off${more}`), code, { sim });
const rules = rulesFor();
const STILL = hands();
const HOLD = hands({ exitHeld: () => true });
const RIDE = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, gas: true }) });
const OPENS = Math.ceil((TRUCK.gateMs / 1000) * 60) + 2;

function play(run: Run, ticks: number, input: RunInput = STILL, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const last = (steps: readonly RunStep[]) => steps.at(-1)!.run;
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const bikeId = rules.drive!.cars.find((c) => c.cls === 'cyclone')!.id;
const bikeOf = (run: Run) => run.cars!.find((c) => c.id === bikeId)!;
const hurtBike = (run: Run, health = 1): Run => ({
	...run,
	cars: run.cars!.map((c) => (c.id === bikeId ? { ...c, health } : c))
});
const besideBikeAt = (run: Run, r = rules): Run => {
	const b = bikeOf(run);
	return placePilot(run, r, { x: b.x, y: b.y, z: b.z - 0.9 }, 0);
};
const faceSpot = (from: { x: number; z: number }, to: { x: number; z: number }) =>
	Math.atan2(to.x - from.x, to.z - from.z);

const WRECKS = [-1, 0, 1].flatMap((i) =>
	[-1, 0, 1].map((j) => ({ x: i * TOWN.mainReach, z: j * TOWN.sideReach }))
);

describe('Earth roadside stops and repair kits (#3435)', () => {
	it('every town has three roadside stops pairing a garage, a truck, its blue pole, and a repair kit rack', () => {
		for (const seed of [1, 5, 42]) {
			const town = townOf(seed);
			const r = buildCityRules(dataOf(seed, '&scout=off'), code, { sim: town.sim });
			const garages = town.sim.layout.garages ?? [];
			const trucks = town.sim.layout.trucks ?? [];
			expect(garages, `seed ${seed} garages`).toHaveLength(3);
			expect(trucks, `seed ${seed} trucks`).toHaveLength(3);
			expect(r.repair, `seed ${seed} repair rules`).toBeTruthy();
			expect(r.repair!.racks, `seed ${seed} racks`).toHaveLength(3);

			const [main] = town.sim.layout.streets;
			expect(Math.abs(garages[0]!.z - main!.at), `seed ${seed} first stop on main`).toBeLessThan(
				15
			);
			expect(
				apart(garages[0]!, town.sim.spawn.position),
				`seed ${seed} first stop early`
			).toBeLessThan(130);

			for (let k = 0; k < 3; k++) {
				const g = garages[k]!;
				const t = trucks[k]!;
				const rack = r.repair!.racks[k]!;
				// Truck sits right beside its garage, same facing, clear of each other's footprints and aprons.
				expect(t.yaw, `seed ${seed} stop ${k} yaw`).toBeCloseTo(g.yaw, 5);
				expect(apart(g, t), `seed ${seed} stop ${k} paired`).toBeLessThan(12);
				expect(apart(g, t), `seed ${seed} stop ${k} distinct`).toBeGreaterThan(3);
				expect(
					rectApart(garagePlan(g), truckPlan(t)),
					`seed ${seed} stop ${k} plans clear`
				).toBeGreaterThan(0);
				expect(
					rectApart(garageApron(g), truckApron(t)),
					`seed ${seed} stop ${k} aprons clear`
				).toBeGreaterThan(0);
				// Repair kit rack sits on the garage's side wall facing the truck.
				expect(apart(rack.at, g), `seed ${seed} stop ${k} rack by garage`).toBeLessThan(6);
				expect(apart(rack.at, t), `seed ${seed} stop ${k} rack toward truck`).toBeLessThan(
					apart(g, t)
				);
			}
			// Stops are well apart, and the garage that opens is always well across town from any wreck.
			for (let i = 0; i < 3; i++)
				for (let j = i + 1; j < 3; j++)
					expect(apart(garages[i]!, garages[j]!), `seed ${seed} stops ${i}-${j}`).toBeGreaterThan(
						80
					);
			for (const wreck of WRECKS) {
				const k = garageFor(garages, wreck)!;
				expect(apart(garages[k]!, wreck), `seed ${seed} across town`).toBeGreaterThan(130);
			}
		}
	});

	it('takes a kit with the garage shut even during a wave, carries it, and holds to mend a hurt Cyclone (keys, pad, touch)', () => {
		expect(rules.repair, 'Earth has repair rules').toBeTruthy();
		const rack = rules.repair!.racks[0]!;
		const g = sim.layout.garages![0]!;
		// Active wave, all garages shut.
		const waving: RunRules = { ...rules, waves: WAVES };
		let run: Run = {
			...hurtBike(begin(waving), 1),
			waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [] }
		};
		expect(run.garages!.open).toEqual([]);
		// Stand just out from the rack toward the truck, facing it.
		const t = sim.layout.trucks![0]!;
		const dx = t.x - rack.at.x;
		const dz = t.z - rack.at.z;
		const d = Math.hypot(dx, dz) || 1;
		const stand = { x: rack.at.x + (dx / d) * 1.1, y: 0, z: rack.at.z + (dz / d) * 1.1 };
		run = placePilot(run, waving, stand, faceSpot(stand, rack.at));
		expect(apart(stand, g)).toBeGreaterThan(1);
		expect(useOffer(run, waving)).toBe('kit');
		const took = play(run, 1, use, waving)[0]!;
		expect(took.repair).toEqual({ taken: true, repaired: false });
		run = took.run;
		expect(run.repair!.toolkit).toBe(true);
		expect(heldBy(run, waving)).toMatchObject({ kind: 'kit', rack: rack.building });
		expect(racksOut(run)).toContain(rack.building);

		// Move beside the hurt Cyclone: offered on keys, pad, and touch.
		run = besideBikeAt(run, waving);
		expect(useOffer(run, waving)).toBe('repair');
		expect(driveOffer(run, waving)).toBe('in');
		expect(activeHold(run, waving)?.action).toBe('repair');
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const chips = useChips('repair', 'in', device, false, 0, null, true);
			const repairChip = chips.find((c) => c.word === 'Repair');
			expect(repairChip, `${device} has Repair chip`).toMatchObject({ hold: true, role: 'hold' });
			expect(
				chips.find((c) => c.word === 'Get on'),
				`${device} keeps Get on tap`
			).toMatchObject({
				role: 'tap'
			});
		}
		// Touch chip hold sends holdOn (exitHeld without initial exit press).
		expect(chipActions('hold', 'down')).toEqual(['holdOn']);
		const ticks = Math.ceil(HOLDS.repair / STEP_MS) + 2;
		const steps = play(run, ticks, HOLD, waving);
		expect(steps.filter((s) => s.repair?.repaired)).toHaveLength(1);
		const mended = last(steps);
		expect(bikeOf(mended).health).toBe(DRIVE.classes.cyclone.health);
		expect(mended.repair!.toolkit).toBe(false);
		expect(racksOut(mended)).toEqual([]);
	});

	it('refuelling a hurt Cyclone never mends it, neither from a canister nor from a Flower of Life pod', () => {
		const base = hurtBike(besideBikeAt(begin()), 1);
		// Pour a full canister from the belt.
		const fromCan: Run = {
			...base,
			tank: { level: 1, max: 10 },
			cells: { ...base.cells!, belt: 3, whole: 3 }
		};
		const canSteps = play(fromCan, 45, HOLD);
		expect(canSteps.some((s) => s.cells?.filled)).toBe(true);
		const afterCan = last(canSteps);
		expect(afterCan.tank!.level).toBeCloseTo(4, 1);
		expect(bikeOf(afterCan).health, 'canister must not mend').toBe(1);

		// Pour a Flower of Life pod from hand.
		const fromPod: Run = {
			...base,
			tank: { level: 1, max: 10 },
			cells: { ...base.cells!, belt: 0, whole: 0, pod: 8 }
		};
		const podSteps = play(fromPod, 120, HOLD);
		expect(podSteps.some((s) => s.cells?.filled)).toBe(true);
		const afterPod = last(podSteps);
		expect(afterPod.tank!.level).toBeCloseTo(9, 1);
		expect(bikeOf(afterPod).health, 'pod must not mend').toBe(1);
	});

	it('carries a kit alongside canisters on the belt, and holding beside a hurt Cyclone repairs first and fills after', () => {
		expect(rules.repair, 'Earth has repair rules').toBeTruthy();
		const rack = rules.repair!.racks[0]!;
		const t = sim.layout.trucks![0]!;
		const dx = t.x - rack.at.x;
		const dz = t.z - rack.at.z;
		const d = Math.hypot(dx, dz) || 1;
		const stand = { x: rack.at.x + (dx / d) * 1.1, y: 0, z: rack.at.z + (dz / d) * 1.1 };

		let run: Run = {
			...hurtBike(begin(), 1),
			tank: { level: 2, max: 10 },
			cells: { ...begin().cells!, belt: 6, whole: 6 }
		};
		run = placePilot(run, rules, stand, faceSpot(stand, rack.at));
		run = last(play(run, 1, use));
		expect(run.repair!.toolkit).toBe(true);
		expect(run.cells!.belt).toBe(6);

		// Beside the hurt Cyclone with room in the tank: repair comes first.
		run = besideBikeAt(run);
		expect(useOffer(run, rules)).toBe('repair');
		expect(activeHold(run, rules)?.action).toBe('repair');

		const repairTicks = Math.ceil(HOLDS.repair / STEP_MS);
		const repairedSteps = play(run, repairTicks, HOLD);
		const rightAfter = last(repairedSteps);
		expect(repairedSteps.some((s) => s.repair?.repaired)).toBe(true);
		expect(bikeOf(rightAfter).health).toBe(DRIVE.classes.cyclone.health);
		expect(rightAfter.repair!.toolkit).toBe(false);
		// Tank was untouched while repairing.
		expect(rightAfter.tank!.level).toBeCloseTo(2, 4);
		expect(rightAfter.cells!.belt).toBeCloseTo(6, 4);

		// Now without a kit, the hold fills the tank.
		expect(useOffer(rightAfter, rules)).toBe('fill');
		const filled = last(play(rightAfter, 90, HOLD));
		expect(filled.tank!.level).toBeCloseTo(8, 1);
		expect(filled.cells!.belt).toBeCloseTo(0, 1);
	});

	it('one hand holds one item: taking a kit swaps a mine or Flower pod while canisters stay on the belt', () => {
		expect(rules.repair, 'Earth has repair rules').toBeTruthy();
		const rack = rules.repair!.racks[0]!;
		const t = sim.layout.trucks![0]!;
		const dx = t.x - rack.at.x;
		const dz = t.z - rack.at.z;
		const d = Math.hypot(dx, dz) || 1;
		const stand = { x: rack.at.x + (dx / d) * 1.1, y: 0, z: rack.at.z + (dz / d) * 1.1 };

		// Holding a mine + canisters on belt -> swap drops the mine, takes the kit, keeps belt.
		const withMine: Run = {
			...placePilot(begin(), rules, stand, faceSpot(stand, rack.at)),
			mines: { ...begin().mines!, held: true },
			cells: { ...begin().cells!, belt: 3, whole: 3 }
		};
		const swappedMine = last(play(withMine, 1, use));
		expect(heldBy(swappedMine, rules)).toMatchObject({ kind: 'kit' });
		expect(swappedMine.mines!.held).toBe(false);
		expect(swappedMine.hand!.dropped.some((item) => item.item.kind === 'mine')).toBe(true);
		expect(swappedMine.cells!.belt).toBe(3);

		// Holding a Flower pod + canisters on belt -> swap drops the pod, takes the kit, keeps belt.
		const withPod: Run = {
			...placePilot(begin(), rules, stand, faceSpot(stand, rack.at)),
			cells: { ...begin().cells!, belt: 3, whole: 3, pod: 8 }
		};
		const swappedPod = last(play(withPod, 1, use));
		expect(heldBy(swappedPod, rules)).toMatchObject({ kind: 'kit' });
		expect(swappedPod.cells!.pod).toBeUndefined();
		expect(
			swappedPod.hand!.dropped.some((item) => item.item.kind === 'cell' && item.item.pod === 8)
		).toBe(true);
		expect(swappedPod.cells!.belt).toBe(3);
	});

	it('at a stop, shopping at the truck and riding out of the open garage both work with neither in the other’s way', () => {
		const garages = sim.layout.garages ?? [];
		const trucks = sim.layout.trucks ?? [];
		expect(garages).toHaveLength(3);
		expect(trucks).toHaveLength(3);
		expect(apart(garages[0]!, trucks[0]!)).toBeLessThan(12);

		// Shopping at stop 0's truck still works cleanly.
		const staged = startRun(rules, {
			from: 'deck',
			speed: 0,
			stages: [{ kind: 'truck', truck: 0 }]
		});
		const open = last(play(staged, OPENS));
		expect(truckNow(open, rules)).toBe(0);
		const asked = new Set(['tank', 'mines'] as const);
		const bought = play(
			open,
			1,
			hands({ buy: (item) => asked.delete(item as 'tank' | 'mines') })
		)[0]!;
		expect(bought.store?.bought).toBeDefined();

		// Riding the spare out of an open garage at its stop clears the garage cleanly.
		const lost = last(
			play(
				{
					...begin(),
					cars: begin().cars!.map((c) =>
						c.id === bikeId ? { ...c, health: 0, dead: true, burning: { until: 0 } } : c
					)
				},
				Math.ceil((GARAGE.waitMs + GARAGE.doorMs) / STEP_MS) + 5
			)
		);
		const openedIdx = lost.garages!.open[0]!.garage;
		const g = garages[openedIdx]!;
		const spareId = rules.drive!.cars.filter((c) => c.cls === 'cyclone')[1]!.id;
		const spare = lost.cars!.find((c) => c.id === spareId)!;
		const beside = {
			x: spare.x + Math.cos(g.yaw) * 0.9,
			y: 0,
			z: spare.z - Math.sin(g.yaw) * 0.9
		};
		const mounted = last(play(placePilot(lost, rules, beside, g.yaw - Math.PI / 2), 1, use));
		expect(mounted.drive?.id).toBe(spareId);
		const rode = last(play(mounted, 180, RIDE));
		expect(apart(rode.drive!, g)).toBeGreaterThan(15);
	});

	it('an Invid Scout that is looking can see a pilot standing at the repair kit rack', () => {
		const scoutRules = buildCityRules(dataOf(5), code, { sim });
		expect(scoutRules.repair, 'Earth has repair rules').toBeTruthy();
		const g = sim.layout.garages![0]!;
		const rack = scoutRules.repair!.racks[0]!;
		const t = sim.layout.trucks![0]!;
		const dx = t.x - rack.at.x;
		const dz = t.z - rack.at.z;
		const d = Math.hypot(dx, dz) || 1;
		const pilotAt = { x: rack.at.x + (dx / d) * 1.0, y: 0, z: rack.at.z + (dz / d) * 1.0 };
		// Place a Scout out in the street ahead of the stop, facing straight toward the kit.
		const streetSpot = spotFrom(g, 3.8, GARAGE.deep / 2 + 8);
		const look = faceSpot(streetSpot, pilotAt);
		const scout = scoutAt(scoutRules.scouts!.world, streetSpot, look, 1);
		let run = placePilot(begin(scoutRules), scoutRules, pilotAt, faceSpot(pilotAt, rack.at));
		run = { ...run, scouts: [scout] };
		const steps = play(run, 60, STILL, scoutRules);
		const spotted = steps.some(
			(s) => s.run.scouts![0]!.alert.state === 'spotted' && s.run.scouts![0]!.alert.sees
		);
		expect(spotted, 'Invid sees pilot at the repair kit').toBe(true);
	});

	it('an open garage is no safe room: an Invid Scout sees in once the door is up and comes inside after a pilot at the back wall', () => {
		const scoutRules = buildCityRules(dataOf(5), code, { sim });
		const g = sim.layout.garages![0]!;
		const back = spotFrom(g, 0, -GARAGE.deep / 2 + 0.9);
		const front = garageFront(g, 6);
		const look = faceSpot(front, back);
		const scout = scoutAt(scoutRules.scouts!.world, front, look, 1);
		const run: Run = {
			...placePilot(begin(scoutRules), scoutRules, { ...back, y: 0 }, g.yaw),
			garages: { spares: 0, open: [{ garage: 0, atMs: -GARAGE.doorMs }] },
			scouts: [scout]
		};
		const steps = play(run, 240, STILL, scoutRules);
		const saw = steps.some(
			(s) => s.run.scouts![0]!.alert.state === 'spotted' && s.run.scouts![0]!.alert.sees
		);
		expect(saw, 'Invid sees pilot inside open garage').toBe(true);
		const entered = steps.some((s) => {
			const p = s.run.scouts![0]!.position;
			return within(garagePlan(g), p.x, p.z, 0);
		});
		expect(entered, 'Invid enters the open garage after the pilot').toBe(true);
		const reached = steps.some((s) => apart(s.run.scouts![0]!.position, back) < 3.4);
		expect(reached, 'Invid reaches the pilot at the back wall').toBe(true);
	});

	it('taking a kit off a rack beside a Cyclone leaves the pilot on foot on release and lets a hold flow into repair (#3938)', () => {
		const PRESS = hands({ exit: () => true, exitDown: () => true });
		const KEPT = hands({ exitDown: () => true });
		const UP = hands({ exitDown: () => false, exitUp: () => true });
		const QUICK = hands({ exit: () => true, exitDown: () => false, exitUp: () => true });
		const HOLD_TICKS = Math.ceil(HOLDS.press / STEP_MS);

		const rack = rules.repair!.racks[0]!;
		const t = sim.layout.trucks![0]!;
		const dx = t.x - rack.at.x;
		const dz = t.z - rack.at.z;
		const d = Math.hypot(dx, dz) || 1;
		const nx = dx / d;
		const nz = dz / d;
		const stand = { x: rack.at.x + nx * 1.1, y: 0, z: rack.at.z + nz * 1.1 };
		const bikeSpot = { x: stand.x + nx * 1.2, y: 0, z: stand.z + nz * 1.2 };

		const atRack = (health: number, tankLevel = 5, belt = 0): Run => {
			const base = begin();
			const withBike: Run = {
				...base,
				tank: { ...base.tank!, level: tankLevel },
				cells: { ...base.cells!, belt, whole: belt },
				cars: base.cars!.map((c) =>
					c.id === bikeId ? { ...c, x: bikeSpot.x, y: bikeSpot.y, z: bikeSpot.z, health } : c
				)
			};
			return placePilot(withBike, rules, stand, faceSpot(stand, rack.at));
		};
		const tapUse = (run: Run): Run =>
			last(play(last(play(last(play(run, 1, PRESS)), 4, KEPT)), 1, UP));

		// 1. Hurt Cyclone beside the rack: tapping Use takes the kit and leaves the pilot on foot.
		const start = atRack(1);
		expect(useOffer(start, rules)).toBe('kit');
		const afterTap = tapUse(start);
		expect(afterTap.repair!.toolkit).toBe(true);
		expect(afterTap.drive ?? null, 'release of kit-take tap must not mount Cyclone').toBeNull();
		expect(afterTap.foot).not.toBeNull();
		expect(useOffer(afterTap, rules)).toBe('repair');
		// Next tap mounts the Cyclone.
		expect(tapUse(afterTap).drive?.id).toBe(bikeId);

		// 2. Keeping Use held past the hold threshold after taking the kit flows on into repair,
		// and releasing after the hold leaves the pilot on foot.
		const held = last(play(last(play(start, 1, PRESS)), HOLD_TICKS + 15, KEPT));
		expect(held.repair!.toolkit).toBe(true);
		expect(held.drive ?? null).toBeNull();
		expect(held.repair!.heldMs, 'continuing to hold flows into repair').toBeGreaterThan(0);
		const released = last(play(held, 1, UP));
		expect(released.drive ?? null).toBeNull();
		expect(tapUse(released).drive?.id).toBe(bikeId);

		// 3. Single-tick press+release (touch tap chip) leaves no owed tap behind.
		const quick = last(play(start, 1, QUICK));
		expect(quick.repair!.toolkit).toBe(true);
		expect(quick.drive ?? null).toBeNull();
		expect(quick.tapOwed).toBeFalsy();
		expect(tapUse(quick).drive?.id).toBe(bikeId);

		// 4. Undamaged Cyclone beside the rack with canisters on belt and room in tank:
		// releasing the kit-take tap does not mount via fill's tap either.
		const whole = atRack(DRIVE.classes.cyclone.health, 5, 3);
		const wholeTap = tapUse(whole);
		expect(wholeTap.repair!.toolkit).toBe(true);
		expect(wholeTap.drive ?? null, 'release must not mount undamaged Cyclone via fill').toBeNull();
		expect(tapUse(wholeTap).drive?.id).toBe(bikeId);

		// 5. Swapping a held mine for the kit at the rack beside a hurt Cyclone also stays on foot.
		const withMine: Run = { ...start, mines: { ...start.mines!, held: true } };
		const swapped = tapUse(withMine);
		expect(swapped.repair!.toolkit).toBe(true);
		expect(swapped.mines!.held).toBe(false);
		expect(swapped.drive ?? null, 'release of swap tap must not mount Cyclone').toBeNull();
		expect(tapUse(swapped).drive?.id).toBe(bikeId);
	});
});
