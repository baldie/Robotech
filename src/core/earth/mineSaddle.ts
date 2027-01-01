/**
 * A mine dropped off the back of the Cyclone (#4017, Experimental; David's A on the
 * card): on it with a mine in hand, a short hold of Get off, the one that plants a mine
 * on foot, puts it on the road behind, at any speed, and the ride goes on. A tap still
 * gets off, so with a mine in hand Get off waits for the button to come up.
 *
 * The bike's alone, not its armour's. Nothing else of the mine changes (./mines): it
 * arms after a second, so it is for who comes 10 to 15 m behind, and its blast spares
 * a rider who stops beside it no more than it ever did.
 */
import { dropSpot, HAND } from '../hand/hand';
import { fromPress, stepHold } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Run, RunRules, RunStep } from '../run';
import { hallucinationDisarms } from './hallucination';
import { plantMine } from './mines';
import { mineHoldNow } from './mineStep';

/** `?ridemine=on` (#4017, Experimental): off, Get off is only ever that. A `sim` switch. */
export const pickMineRide = (search: string): boolean =>
	new URLSearchParams(search).get('ridemine')?.trim().toLowerCase() === 'on';

/** How far behind the back of the bike it comes down (m): clear of the wheel. A guess. */
const BEHIND = 0.35;

/** Whether the rider could drop the mine in hand now. Never under `?usekey=old`, whose Use has no tap to get off with. */
export function mineRideNow(run: Run, rules: RunRules): boolean {
	const kit = rules.drive;
	const d = run.drive;
	if (!rules.mines?.saddle || !run.mines?.held || !kit || !d || rules.useAtOnce) return false;
	return (
		!!kit.tuning.classes[d.cls].bike &&
		d.seat === 'driver' &&
		d.drivenBy === undefined &&
		!kit.code.inArmour(d) &&
		!run.death.mia &&
		!hallucinationDisarms(run.hallucination)
	);
}

/** What the Use says this step. */
interface Use {
	readonly pressed: boolean;
	/** Past a tap, and still down. */
	readonly held: boolean;
	readonly tapped: boolean;
	/** The button itself is down, or the input does not say. */
	readonly down: boolean;
}

/**
 * The hold from the press that drops it. `offered`: Get off is the tap's (`taps`), no
 * longer the press's. Only a press made in the saddle counts, never what is left of the one that got on.
 */
export function rideHold(
	run: Run,
	rules: RunRules,
	use: Use
): {
	readonly run: Run;
	readonly offered: boolean;
	readonly taps: boolean;
	readonly drops: boolean;
} {
	const offered = mineRideNow(run, rules);
	const m = run.mines;
	const on = offered && (use.pressed || !!m?.saddle);
	const taps = on && use.tapped;
	const holding = on && !use.tapped;
	const drops = holding && stepHold(fromPress(mineHoldNow()), use.held, STEP_MS).done;
	const keep = holding && !drops && use.down;
	if (!m || keep === !!m.saddle) return { run, offered, taps, drops };
	const { saddle: _was, ...rest } = m;
	void _was;
	return {
		run: { ...run, mines: keep ? { ...rest, saddle: true } : rest },
		offered,
		taps,
		drops
	};
}

/** The mine in hand on the road behind the bike; under it with something in the way there. */
export function dropMine(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const kit = rules.drive;
	const d = run.drive;
	const car = d && kit?.cars[d.id];
	if (!kit || !rules.foot || !run.mines?.held || !d || !car) return step;
	const street = kit.code.carsWorld(rules.foot.world, kit.cars, run.cars, d.id);
	const back = {
		position: { x: d.x, y: d.y, z: d.z },
		facing: d.heading + Math.PI,
		grounded: !d.air && !d.vy
	};
	const at = dropSpot(back, street, { ...HAND, ahead: car.hd + BEHIND });
	return {
		...step,
		run: { ...run, mines: plantMine(run.mines, at, d.heading, run.clock, true) },
		mines: { ...step.mines, planted: true }
	};
}
