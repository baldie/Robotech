// The named moments `npm run shot` (#1315) can put the game into. Each is a
// URL (the capture poses core/net/start stages on a new run, so the run is
// built in core and stepped by `stepRun` on the fixed tick, never edited), the
// frame to shoot on, the fake-clock frame length, any input on the way, and a
// default `?shotcam=` aim (core/camera/shotCam). Pass `--camera` to aim
// elsewhere, or a raw query (`npm run shot -- "biome=city&at=street"`) for a
// moment not listed.
//
// One file per scenario (#1810): `tools/shot/scenarios/<name>.scenario.ts`
// default-exports `{ '<name>': { … } }` (a family of moments may share one
// file) and an `order` that places it in `--list`. Adding one is adding its
// file; this index only gathers them, and is never edited to add one.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Scenario } from './scenarios/common.ts';

export { SHOT_CITY, type Scenario } from './scenarios/common.ts';

/** One `*.scenario.ts` file's exports. */
export interface ScenarioFile {
	/** Its scenarios, by name. */
	readonly default: Readonly<Record<string, Scenario>>;
	/** Its place in `--list`: lower comes first (ties go by file name). */
	readonly order: number;
}

/**
 * Every scenario from the files, keyed by file name: by `order`, then name.
 * Two scenarios with one name throw, naming both files.
 */
export function assembleScenarios(
	files: Readonly<Record<string, ScenarioFile>>
): Record<string, Scenario> {
	const sorted = Object.entries(files).sort(
		([nameA, a], [nameB, b]) => a.order - b.order || (nameA < nameB ? -1 : nameA > nameB ? 1 : 0)
	);
	const out: Record<string, Scenario> = {};
	const from = new Map<string, string>();
	for (const [file, mod] of sorted) {
		if (typeof mod.order !== 'number' || !mod.default) {
			throw new Error(`${file}: a scenario file exports \`order\` and a default record`);
		}
		for (const [name, scenario] of Object.entries(mod.default)) {
			const other = from.get(name);
			if (other) throw new Error(`scenario '${name}' is in both ${other} and ${file}`);
			from.set(name, file);
			out[name] = scenario;
		}
	}
	return out;
}

const DIR = new URL('./scenarios/', import.meta.url);

/** The scenario files on disk, by file name. */
export const SCENARIO_FILES: readonly string[] = readdirSync(fileURLToPath(DIR))
	.filter((f) => f.endsWith('.scenario.ts'))
	.sort();

export const SCENARIOS: Record<string, Scenario> = assembleScenarios(
	Object.fromEntries(
		await Promise.all(
			SCENARIO_FILES.map(
				async (f) => [f, (await import(new URL(f, DIR).href)) as ScenarioFile] as const
			)
		)
	)
);
