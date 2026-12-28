/**
 * Plays cases and says where the swarm got stuck (#3503); ./jams.md has more.
 *
 *   npx tsx tools/invid/swarm/jams.run.ts --scenario stand --town 5 --rng 1 --scouts 16
 *   npx tsx tools/invid/swarm/jams.run.ts --file cases.json --only <id>
 *   npx tsx tools/invid/swarm/jams.run.ts --development 4
 *
 * It writes to the terminal and nowhere else: it files nothing, and finding
 * something is no failure.
 */
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SCENARIOS, type ScenarioName, type SwarmCase, type Wanted } from './cases';
import type { Report, Suspect } from './jams';
import { watchCase } from './jams.frame';
import { seedsOf } from './protocol';
import { make, replayOf } from './runner';

const COMMAND = 'npx tsx tools/invid/swarm/jams.run.ts';
/** No more findings than this are written out in full. */
export const MOST = 20;

export interface Finding extends Suspect {
	readonly case: string;
	readonly replay: string;
	/**
	 * `repeats`: played again, the run and what was seen in it were the same. `inspect`:
	 * they were not, so it is somebody's to look at and proves nothing yet.
	 */
	readonly status: 'repeats' | 'inspect';
	/** How many more cases had the same cause at the same place. */
	also: number;
}

export interface Played {
	readonly case: string;
	readonly report: Report;
	readonly findings: readonly Finding[];
}

type Play = typeof watchCase;

/** `c` played, and once more if anything was seen in it. */
export function inspect(c: SwarmCase, replay: string, play: Play = watchCase): Played {
	const first = play(c);
	const { suspects } = first.report;
	const again = suspects.length ? play(c) : first;
	const same =
		again.summary.digest === first.summary.digest &&
		JSON.stringify(again.report) === JSON.stringify(first.report);
	const status = same ? 'repeats' : 'inspect';
	const findings = suspects.map((s) => ({ ...s, case: c.id, replay, status, also: 0 }) as const);
	return { case: c.id, report: first.report, findings };
}

/** Each cause at each place of a town once, however many cases met it there: the first, and how many more. */
export function once(all: readonly { town: number; findings: readonly Finding[] }[]): Finding[] {
	const by = new Map<string, Finding>();
	for (const { town, findings } of all)
		for (const f of findings) {
			const [x, z] = [f.region.x, f.region.z].map((v) => Math.round(v / 10));
			const key = [f.cause, f.status, town, x, z].join();
			const had = by.get(key);
			if (had) had.also++;
			else by.set(key, { ...f });
		}
	return [...by.values()];
}

/** The first `n` development towns, at the sizes the protocol judges: what the bars were set on. */
export const development = (n: number): Wanted[] =>
	[...seedsOf('development', { purpose: 'course' }).values()].slice(0, n).flatMap((town) =>
		(['stand', 'ride'] as const).flatMap((scenario) =>
			([[1], [5], [15, 1]] as const).map(([scouts, soldiers = 0]) => ({
				...{ scenario, town, rng: 1, scouts, soldiers }
			}))
		)
	);

function main() {
	const text = { type: 'string' } as const;
	const { values: v } = parseArgs({
		options: {
			...{ scenario: text, town: text, rng: text, scouts: text, soldiers: text, seconds: text },
			...{ words: text, file: text, only: text, development: text },
			death: { type: 'boolean' }
		}
	});
	const whole = (word: string | undefined, or: number) => {
		const n = Number(word ?? or);
		if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${word} is no whole number`);
		return n;
	};
	const wanted = (): Wanted => {
		const scenario = (v.scenario ?? 'stand') as ScenarioName;
		if (!(scenario in SCENARIOS)) throw new Error(`No scenario called ${scenario}`);
		return {
			...{ scenario, town: whole(v.town, 5), rng: whole(v.rng, 1), scouts: whole(v.scouts, 5) },
			...{ soldiers: whole(v.soldiers, 0), seconds: whole(v.seconds, 90) },
			...(v.words === undefined ? {} : { words: v.words }),
			...(v.death ? { death: true } : {})
		};
	};
	const mine = (w: Wanted) => replayOf(w).replace(/^npx tsx \S+/, COMMAND);
	const list: { c: SwarmCase; replay: string }[] =
		v.file === undefined
			? (v.development === undefined ? [wanted()] : development(whole(v.development, 0))).map(
					(w) => ({ c: make(w), replay: mine(w) })
				)
			: ([JSON.parse(readFileSync(v.file, 'utf8'))].flat() as SwarmCase[])
					.filter((c) => v.only === undefined || c.id === v.only)
					.map((c) => ({ c, replay: `${COMMAND} --file "${v.file}" --only "${c.id}"` }));
	if (!list.length) throw new Error('No case to play');

	const all = list.map(({ c, replay }) => {
		const { report, findings } = inspect(c, replay);
		const { suspects, ...rest } = report;
		console.log(JSON.stringify({ case: c.id, causes: suspects.map((s) => s.cause), ...rest }));
		return { town: c.town, findings };
	});
	const found = once(all);
	for (const f of found.slice(0, MOST)) console.log(JSON.stringify(f));
	const left = found.length - MOST;
	console.log(
		`${list.length} played, ${found.length} suspect${left > 0 ? `, ${left} not shown` : ''}`
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
