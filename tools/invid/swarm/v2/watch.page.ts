/**
 * The colony on the game's own page (#4053), for ./watch alone: its build puts this in the
 * place of what the page's local server starts and steps (core/net/server). No build of the
 * game has it. `?colony=` is a whole case as JSON, and `?colonyfrom=` the tick to open at.
 *
 * What is drawn is what ./colony measures: the same case, start and step. Nobody's hands are
 * read. `data-colony` says the tick and where the Scouts are, for ./watch to hold against a
 * run without a screen.
 */
import {
	createWorld,
	seatOf,
	SOLO,
	stepWorld as stepGame,
	type World,
	type WorldStep
} from '../../../../src/core/players/world';
import type { Run, RunRules } from '../../../../src/core/run';
import { begin, HANDS, scriptAt, stepColony, type ColonyCase } from './colony.scene';
import type { Unobserved } from './unobserved';

// All else the server asks of that module is the game's own.
export * from '../../../../src/core/players/world';

let on: { readonly c: ColonyCase; readonly alone: Unobserved; tick: number } | null = null;

/** What of the Scouts shows, for holding one run against another. */
export interface Shown {
	readonly tick: number;
	readonly scouts: readonly {
		readonly x: number;
		readonly z: number;
		/** What it has on its mind: its alert, and where it is making for. */
		readonly mind: string;
	}[];
}
export const shownOf = (run: Run, tick: number): Shown => ({
	tick,
	scouts: (run.scouts ?? []).map(({ position: { x, z }, alert, mind }) => ({
		...{ x, z },
		mind: `${alert.state} ${mind.next} ${mind.place}`
	}))
});

/** How far apart (m) the two that are furthest from each other are; infinite if any has something else on its mind. */
export const offBy = (a: Shown, b: Shown): number =>
	a.tick !== b.tick || a.scouts.length !== b.scouts.length
		? Infinity
		: Math.max(
				...a.scouts.map((s, k) => {
					const o = b.scouts[k]!;
					return s.mind === o.mind ? Math.hypot(s.x - o.x, s.z - o.z) : Infinity;
				})
			);

/** What this needs of a page: tools are typed without one. */
const page = globalThis as unknown as {
	readonly document: { readonly body: { readonly dataset: Record<string, string> } };
	readonly location: { readonly search: string };
};
const say = (run: Run) => {
	page.document.body.dataset['colony'] = JSON.stringify(shownOf(run, on!.tick));
};

/** `c` as it stands after `from` ticks. */
export function opened(c: ColonyCase, from: number, rules: RunRules): Run {
	const { alone, run: first } = begin(c, rules);
	let run: Run = first;
	for (let t = 0; t < from; t++) run = stepColony(c, run, alone, t).step.run;
	on = { c, alone, tick: from };
	return run;
}

export function startRun(rules: RunRules): Run {
	const q = new URLSearchParams(page.location.search);
	const run = opened(
		JSON.parse(q.get('colony')!) as ColonyCase,
		Number(q.get('colonyfrom')),
		rules
	);
	say(run);
	return run;
}

/** The world a tick on. The script's hand is put in as ./colony.scene puts it. */
export function stepWorld(world: World): WorldStep {
	const { c, alone, tick } = on!;
	const { run, did } = scriptAt(c, seatOf(world, SOLO), alone.rules, tick);
	const out = stepGame(did ? createWorld(run) : world, { [SOLO]: HANDS }, alone.rules);
	on!.tick++;
	say(seatOf(out.world, SOLO));
	return out;
}
