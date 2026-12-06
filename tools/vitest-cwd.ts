// Issue #18. On Windows a working directory spelled with a different case than
// the disk's own (`c:\Users\...` instead of `C:\Users\...`, which VS Code,
// Git Bash and some spawners all produce) makes Vitest load its own modules
// twice, once under each spelling. Every suite then fails to collect at once
// with "Vitest failed to find the current suite" / "...the runner", and nothing
// about the tests is wrong. Reproduced deterministically: `npx vitest run` from
// a `c:\` cwd fails all suites; the same command from `C:\` passes.
//
// `tools/vitest.mjs` (what `npm test` runs) canonicalises the cwd before Vitest
// loads, so it never hits this. Setting `root` in the config does not help -
// Vitest is already loaded under the wrong spelling by then. What the config
// can do is refuse to start, with the cause, instead of failing every suite.

export type CwdCheck = { ok: true } | { ok: false; message: string };

export function checkCanonicalCwd(
	cwd: string,
	canonical: string,
	facts: Record<string, string>
): CwdCheck {
	// Only a difference of case breaks Vitest. A junction, subst or mapped drive
	// resolves to a different path altogether, and works (#111 review).
	if (cwd === canonical || cwd.toLowerCase() !== canonical.toLowerCase()) return { ok: true };
	const lines = [
		'Vitest was started from a working directory whose spelling differs from the one on disk:',
		`  cwd:       ${cwd}`,
		`  canonical: ${canonical}`,
		...Object.entries(facts).map(([k, v]) => `  ${k}: ${v}`),
		'Vitest would load itself twice and every suite would fail to collect (issue #18).',
		'Run the tests through `npm test` (or `node tools/vitest.mjs`), which fixes the spelling first.'
	];
	return { ok: false, message: lines.join('\n') };
}
