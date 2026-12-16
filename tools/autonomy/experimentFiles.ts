// `EXPERIMENTS` for plain node (#1810). `src/core/experiments.ts` gathers the
// `*.experiment.ts` files with Vite's `import.meta.glob`, which tsx does not
// have, so a tool run by tsx (dispatch) reads the same files from disk and
// assembles them the same way. experimentFiles.test.ts holds the two equal.
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
	assembleExperiments,
	type Experiment,
	type ExperimentFile
} from '../../src/core/experimentEntry.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((f) => {
		const p = join(dir, f);
		if (statSync(p).isDirectory()) return walk(p);
		return p.endsWith('.experiment.ts') ? [p] : [];
	});
}

/** Every experiment file under `src`, keyed as `import.meta.glob` keys them (`/src/…`). */
export function experimentPaths(): string[] {
	return walk(join(ROOT, 'src'))
		.map((p) => `/${relative(ROOT, p).split(sep).join('/')}`)
		.sort();
}

export const EXPERIMENTS: readonly Experiment[] = assembleExperiments(
	Object.fromEntries(
		await Promise.all(
			experimentPaths().map(
				async (p) =>
					[p, (await import(pathToFileURL(join(ROOT, p)).href)) as ExperimentFile] as const
			)
		)
	)
);
