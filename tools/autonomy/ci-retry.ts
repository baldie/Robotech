// When `npm run ci:fast` fails only because test files timed out (#1356).
//
// On David's machine a refresh runs ci:fast under load (other worktrees,
// builders, the browser), and a slow test file can pass its assertions yet
// miss its timeout: scope.test.ts, haze, foeShadows. Each passes alone. So
// pr:refresh reads the failure, and when every failing test failed by a
// timeout and nothing else in ci:fast failed, it runs just those files again,
// one at a time. All pass: the run counts as green, and it says which files it
// retried. An assertion, a typecheck/format/lint failure, an unhandled error,
// output it cannot read, or a timeout that repeats alone still stops it.
//
// Pure (the runner is passed in), so the rules are tested in ci-retry.test.ts.

/** What a failed ci:fast run says about its test failures. */
export type CiFastFailure =
	{ kind: 'timeouts'; files: string[] } | { kind: 'other'; reason: string };

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
/** ci:fast's own line for a failed task: `FAIL tests (no bakes or sweeps) (12.3s)`. */
const TASK_FAIL = /^FAIL (.+) \([\d.]+s\)$/;
/** Vitest's header for one failure: `FAIL  tools/ci/scope.test.ts > suite > test`. */
const TEST_FAIL = /^FAIL\s+(\S+\.test\.[cm]?[jt]sx?)(?:\s|$)/;
const TIMED_OUT = /^Error: (?:Test|Hook) timed out in \d+ms/m;

/** Reads a failed ci:fast run's output (stdout and stderr together). */
export function readCiFast(output: string): CiFastFailure {
	const lines = output.replace(ANSI, '').split(/\r?\n/);
	const tasks = lines.flatMap((l) => {
		const m = TASK_FAIL.exec(l);
		return m ? [m[1]!] : [];
	});
	if (tasks.length === 0) return { kind: 'other', reason: 'no failed ci:fast stage found' };
	const others = tasks.filter((t) => !t.startsWith('tests'));
	if (others.length > 0) return { kind: 'other', reason: `${others.join(', ')} failed` };
	return readVitest(lines.map((l) => l.trim()).join('\n'));
}

/** Reads Vitest's failure report: which files failed, and whether all by timeout. */
export function readVitest(output: string): CiFastFailure {
	const lines = output.replace(ANSI, '').split(/\r?\n/);
	if (lines.some((l) => /Unhandled (?:Error|Rejection)s?\b/.test(l))) {
		return { kind: 'other', reason: 'the tests had an unhandled error' };
	}
	// A group is one or more FAIL headers (Vitest lists the tests that share an
	// error together) and the error text under them, up to the next header.
	const groups: { files: string[]; body: string[] }[] = [];
	for (const line of lines.map((l) => l.trim())) {
		const m = TEST_FAIL.exec(line);
		const last = groups.at(-1);
		if (m) {
			if (last && last.body.every((b) => b === '')) last.files.push(m[1]!);
			else groups.push({ files: [m[1]!], body: [] });
		} else if (last) last.body.push(line);
	}
	if (groups.length === 0) return { kind: 'other', reason: 'no failed test found in the output' };
	const files = new Set<string>();
	for (const g of groups) {
		if (!TIMED_OUT.test(g.body.join('\n'))) {
			return { kind: 'other', reason: `a test failed, not by timeout, in ${g.files[0]}` };
		}
		for (const f of g.files) files.add(f);
	}
	return { kind: 'timeouts', files: [...files].sort() };
}

export type CiFastVerdict = { ok: true; retried: string[] } | { ok: false; reason: string };

/**
 * Decides a failed ci:fast run. `runAlone` runs one test file by itself and
 * returns its exit status and output; it is called only for timed-out files.
 */
export function afterCiFast(
	output: string,
	runAlone: (file: string) => { status: number; output: string }
): CiFastVerdict {
	const failure = readCiFast(output);
	if (failure.kind === 'other') return { ok: false, reason: failure.reason };
	for (const file of failure.files) {
		const r = runAlone(file);
		if (r.status === 0) continue;
		const again = readVitest(r.output);
		return {
			ok: false,
			reason:
				again.kind === 'timeouts'
					? `${file} timed out again when run alone`
					: `${file} failed when run alone (${again.reason})`
		};
	}
	return { ok: true, retried: failure.files };
}
