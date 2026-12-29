/**
 * Does `FULL_CI_STEPS` (merge-sweep.ts) still describe `ci.yml` (#3647)? Read
 * only by the test: the sweep's own checkout does not hold the workflow.
 *
 * A small reader of ci.yml's own layout (two-space indents, block lists), not
 * of YAML: whatever it does not understand it reports.
 */

/**
 * Conditional steps that check nothing: setup, "skipped" echoes and uploads.
 * An action is named without its version. A step that can fail for a reason in
 * the code under test belongs in `FULL_CI_STEPS`, never here.
 */
const KNOWN_EXCEPTIONS: ReadonlySet<string> = new Set([
	'Run npm ci',
	'Run actions/cache',
	'Run actions/upload-artifact',
	'Run actions/upload-artifact/merge',
	// The keys of the LFS and Playwright caches.
	`Run echo "key=$(git lfs ls-files --long | cut -d' ' -f1 | sort -u | sha256sum | cut -c1-32)" >> "$GITHUB_OUTPUT"`,
	`Run echo "version=$(node -p "require('playwright/package.json').version")" >> "$GITHUB_OUTPUT"`,
	'Fetch the LFS sources (only what the cache lacks)',
	'Install Playwright (headless shell and OS deps)',
	// What a reduced run does instead of the full step beside it.
	'Docs only (format and lint)',
	'Sweeps (the ones this change reaches)',
	'Sweeps skipped (no sweep imports a changed file)',
	'Asset pipeline skipped (nothing it reads changed)',
	'Build skipped (docs only)',
	'Visual check skipped (nothing the game is built from changed)',
	'Shadow check skipped (nothing the game is built from changed)'
]);

interface Step {
	name: string;
	conditional: boolean;
}

/** The lines of a block, split at each line `start` matches; earlier lines are dropped. */
function blocks(lines: readonly string[], start: RegExp): string[][] {
	const out: string[][] = [];
	for (const line of lines) {
		if (start.test(line)) out.push([line]);
		else out.at(-1)?.push(line);
	}
	return out;
}

/** The step's name as the Actions API gives it, but an action without its version. */
function readStep(lines: readonly string[]): Step {
	const keys = new Map<string, string>();
	lines.forEach((line, i) => {
		// The first key sits after the dash, the others at the same column.
		const m = /^ {8}([\w-]+):\s*(.*)$/.exec(i === 0 ? line.replace('-', ' ') : line);
		if (!m) return;
		const block = /^[|>][+-]?$/.test(m[2]!);
		keys.set(m[1]!, block ? (lines[i + 1] ?? '').trim() : m[2]!.trim());
	});
	const does = keys.get('run') ?? keys.get('uses')?.replace(/@.*$/, '');
	return {
		name: keys.get('name') ?? (does ? `Run ${does}` : ''),
		conditional: keys.has('if')
	};
}

/** Every way `yml` and `listed` disagree; empty when they match. */
export function ciDrift(
	yml: string,
	listed: Readonly<Record<string, readonly string[]>>
): string[] {
	const out: string[] = [];
	const lines = yml.split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l));
	const from = lines.indexOf('jobs:');
	if (from < 0) return ['no jobs in ci.yml'];
	const rest = lines.slice(from + 1);
	const end = rest.findIndex((l) => /^\S/.test(l));
	const seen = new Set<string>();
	for (const job of blocks(end < 0 ? rest : rest.slice(0, end), /^ {2}\S/)) {
		const id = job[0]!.trim().replace(/:$/, '');
		const jobName = job.map((l) => /^ {4}name:\s*(.*)$/.exec(l)?.[1]).find(Boolean) ?? id;
		const matrix = job.map((l) => /^ {8}shard:\s*\[(.*)\]$/.exec(l)?.[1]).find(Boolean);
		const stepsAt = job.findIndex((l) => l === '    steps:');
		if (stepsAt < 0) out.push(`job "${jobName}": no steps this can read`);
		const steps = blocks(job.slice(stepsAt + 1), /^ {6}- /).map(readStep);
		for (const shard of matrix ? matrix.split(',').map((s) => s.trim()) : ['']) {
			const fill = (s: string) => (shard ? s.replaceAll('${{ matrix.shard }}', shard) : s);
			const name = fill(jobName);
			if (seen.has(name)) out.push(`job "${name}" is in ci.yml twice`);
			seen.add(name);
			const wanted = Object.hasOwn(listed, name) ? listed[name]! : null;
			if (!wanted) {
				out.push(`job "${name}" is in ci.yml but not listed`);
				continue;
			}
			const names = steps.map((s) => fill(s.name));
			for (const want of wanted) {
				const n = names.filter((s) => s === want).length;
				if (n !== 1) out.push(`${name}: listed step "${want}" is in ci.yml ${n} times`);
			}
			steps.forEach((step, i) => {
				if (!names[i]) out.push(`${name}: step ${i + 1} is one this cannot read`);
				else if (
					step.conditional &&
					!wanted.includes(names[i]) &&
					!KNOWN_EXCEPTIONS.has(names[i])
				) {
					out.push(`${name}: conditional step "${names[i]}" is neither listed nor an exception`);
				}
			});
		}
	}
	for (const name of Object.keys(listed)) {
		if (!seen.has(name)) out.push(`job "${name}" is listed but not in ci.yml`);
	}
	return out;
}
