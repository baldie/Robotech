/**
 * What an Experimental entry is made of (#255), and how the per-feature files
 * become `EXPERIMENTS` (#1810).
 *
 * Each toggle lives in its own `*.experiment.ts` file beside its feature
 * (`src/core/economy/economy.experiment.ts`): a default export built with
 * `toggle()` or `choice()`, and an `order` that places it in the menu. Adding
 * one is adding its file; deciding one is deleting it. An experiment file
 * imports from here, never from `experiments.ts` (which gathers the files).
 */

/** One option of an experiment: its word in the link, null for today's behaviour. */
export interface ExperimentOption {
	readonly value: string | null;
	readonly label: string;
}

export interface Experiment {
	/** The URL parameter it stands for, and its key in the store. */
	readonly param: string;
	readonly label: string;
	/** One line under the control. */
	readonly about: string;
	/** The issue that decides it, and that removes the entry. */
	readonly issue: number;
	/**
	 * The kill switch tag (#1434): `sim` changes the rules, `view` only looks or
	 * sounds. A `view` pick keeps a run on the Fastest runs board (#4234,
	 * `score/speedrun.ts`); a `sim` one does not.
	 */
	readonly tag: 'sim' | 'view';
	/** The first is today's behaviour (no word in the link), and the default. */
	readonly options: readonly ExperimentOption[];
	/** A switch shows On/Off; a choice shows its option's label. */
	readonly kind: 'switch' | 'choice';
}

interface Entry {
	param: string;
	label: string;
	about: string;
	issue: number;
	tag: Experiment['tag'];
}

/** An off-by-default feature: off is today, on is `?<param>=<on>`. */
export function toggle(entry: Entry & { on: string }): Experiment {
	const { on, ...rest } = entry;
	return {
		...rest,
		kind: 'switch',
		options: [
			{ value: null, label: 'Off' },
			{ value: on, label: 'On' }
		]
	};
}

/**
 * An A/B look for an open card: the first option is what ships today, the
 * others are `?<param>=<value>`.
 */
export function choice(
	entry: Entry & {
		options: readonly [
			ExperimentOption & { value: string },
			...(ExperimentOption & { value: string })[]
		];
	}
): Experiment {
	const [first, ...rest] = entry.options;
	return { ...entry, kind: 'choice', options: [{ value: null, label: first.label }, ...rest] };
}

/** One `*.experiment.ts` file's exports. */
export interface ExperimentFile {
	/** The entry. */
	readonly default: Experiment;
	/** Its place in the menu: lower comes first (ties go by path). */
	readonly order: number;
}

/**
 * The menu's list from the experiment files, keyed by path: by `order`, then
 * path, so it is the same however the files were found. Two entries with one
 * URL word throw, naming both files.
 */
export function assembleExperiments(
	files: Readonly<Record<string, ExperimentFile>>
): readonly Experiment[] {
	const sorted = Object.entries(files).sort(
		([pathA, a], [pathB, b]) => a.order - b.order || (pathA < pathB ? -1 : pathA > pathB ? 1 : 0)
	);
	const seen = new Map<string, string>();
	for (const [path, file] of sorted) {
		if (typeof file.order !== 'number' || !file.default?.param) {
			throw new Error(`${path}: an experiment file exports \`order\` and a default entry`);
		}
		const other = seen.get(file.default.param);
		if (other) throw new Error(`?${file.default.param}= is in both ${other} and ${path}`);
		seen.set(file.default.param, path);
	}
	return sorted.map(([, file]) => file.default);
}
