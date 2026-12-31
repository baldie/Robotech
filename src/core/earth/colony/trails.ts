/**
 * The dust a Cyclone leaves over dry ground, as evidence (#4056): patches that stay
 * where they were raised and settle there. It goes by the very rule the picture does
 * (smoke/dustRaised), and by nothing of the picture itself.
 *
 * A patch says that something went by here and about how long ago. It never moves, so
 * once the bike is gone it says nothing of where to: whoever sees only the dust, sees
 * only the dust. The Invid's own is not reported. They see each other move already
 * (../neighbors), and that is to be told once.
 */
import type { Vec3 } from '../../math';
import type { Run, RunRules } from '../../run';
import { dustGround, looseBikes, raisedAt, raisedBy } from '../../smoke/dustRaised';
import type { Fact } from './evidence';
import { leftOf } from './ledger';
import { NO_FACTS, type Producer } from './producers';

/** Starting values, as ./evidence `LIMITS` are, but for `life`, which is how long a puff of it is drawn. */
export const DUST = {
	/** Ticks it hangs after the last of it was raised. */
	life: 192,
	/** A new patch starts this far (m) from any other: nearer, it is the same dust, raised on. */
	apart: 20,
	/** No more of them than this, so there is always room for smoke: ten is all a bike flat out leaves in `life`. */
	most: 10,
	/** At its thickest; the least there is of it, as a share of that (the picture's own); and how far off it is nothing (m). */
	strength: 0.7,
	least: 0.35,
	reach: 120,
	/** How far it spreads (m): behind a wheel or boots, and off a slide's whole side. */
	radius: { wheel: 5, boots: 5, side: 8 },
	/** Its middle is this far over the ground (m). */
	up: 1.5
} as const;

const KEY = 'dust:';

/** The Cyclones on their way, and who each is: the one ridden, and any that rolls on with nobody on it (#3816). */
function bikes({ drive, cars }: Pick<Run, 'drive' | 'cars'>, rules: RunRules) {
	const raised = drive && raisedBy(drive, drive, drive.heading);
	return [
		...(drive && raised ? [{ id: drive.id, raised }] : []),
		...looseBikes(cars, (id) => rules.drive?.cars[id]?.cls, drive?.id)
	];
}

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

export const cycloneDust: Producer = ({ was, step: { run }, rules, tick }) => {
	const layout = rules.scouts?.world.layout;
	if (!layout || (!run.drive && !run.cars?.some((c) => c.loose))) return NO_FACTS;
	const lies = (was.colony?.patches ?? []).filter(
		(p) => p.key.startsWith(KEY) && leftOf(p, tick) > 0
	);
	let room = DUST.most - lies.length;
	const facts: Fact[] = [];
	for (const { id, raised } of bikes(run, rules)) {
		const { from, at, speed } = raised;
		const k = raisedAt('cyclone', speed) * dustGround(layout, at);
		if (k <= 0) continue;
		const [near] = lies
			.filter((p) => gap(p.cue.at, at) < DUST.apart)
			.sort((a, b) => gap(a.cue.at, at) - gap(b.cue.at, at));
		if (!near && room-- <= 0) continue;
		const strength = DUST.strength * (DUST.least + (1 - DUST.least) * k);
		facts.push({
			source: 'trail',
			key: near?.key ?? `${KEY}${id}:${tick}`,
			at: { x: at.x, y: at.y + DUST.up, z: at.z },
			radius: DUST.radius[from],
			channels: { sight: { strength, reach: DUST.reach } },
			life: DUST.life
		});
	}
	return facts;
};
