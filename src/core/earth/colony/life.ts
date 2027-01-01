/**
 * What is alive about them, as evidence (#4056): a flock going up, and one of their own
 * going down. Both are only there to be seen, so a wall, the dust or a turned back
 * hides them, and neither says what did it.
 *
 * How the others of them move is ../neighbors', and is not told again here: not
 * by a flock either. One that only Invid came near goes up unreported, so their going
 * about can never keep the birds, and with them the Invid, going round for ever. A blast
 * or a fall is told, whoever brought it about: each happens once.
 */
import { scaredByOthers } from '../birdStep';
import { buried, scoutBody, type Scout } from '../scout';
import type { Fact } from './evidence';
import { NO_FACTS, type Producer } from './producers';

/** Starting values, as ./evidence `LIMITS` are. `life` in ticks, `up`, `radius` and `reach` in metres. */
export const LIFE = {
	flock: {
		/** The burst off the roof. After it they are only birds in the air. */
		life: 90,
		up: 3,
		radius: 4,
		sight: { strength: 0.5, reach: 90 },
		/** It has to have been let be this long (ms of the run's clock), its flight and all, to be news again. */
		quietMs: 30_000
	},
	loss: {
		/** The fall, and the cloud it goes down in: two seconds. */
		life: 120,
		radius: 2,
		sight: { strength: 0.8, reach: 60 }
	}
} as const;

export const flocksUp: Producer = ({ was, step, rules }) => {
	const { run } = step;
	const kit = rules.birds;
	if (!kit || !run.birds || !was.birds || run.birds === was.birds) return NO_FACTS;
	const { life, up, radius, sight, quietMs } = LIFE.flock;
	const facts: Fact[] = [];
	run.birds.forEach((f, k) => {
		const before = was.birds![k];
		if (f === before || f.from === undefined) return;
		if (before?.upAt !== undefined && run.clock - before.upAt < quietMs) return;
		const perch = kit.at[f.from]!;
		if (!scaredByOthers(step, rules, perch)) return;
		facts.push({
			...{ source: 'life', key: `flock:${k}` },
			...{ at: { x: perch.x, y: perch.y + up, z: perch.z }, radius },
			...{ channels: { sight }, life }
		});
	});
	return facts;
};

export const losses: Producer = ({ was, step: { run } }) => {
	if (!run.scouts || run.scouts === was.scouts) return NO_FACTS;
	const { life, radius, sight } = LIFE.loss;
	const facts: Fact[] = [];
	for (const s of run.scouts) {
		// It says so once (./scout `fell`), as `RunStep.scouts.down` does; under the ground nobody sees it.
		if (!s.fell || buried(s)) continue;
		const before: Scout | undefined = was.scouts?.find((o) => o.id === s.id);
		if (!before || before.fell) continue;
		const { x, y, z } = scoutBody(s).center;
		facts.push({
			...{ source: 'life', key: `fell:${s.id}` },
			...{ at: { x, y, z }, radius, channels: { sight }, life }
		});
	}
	return facts;
};
