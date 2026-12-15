// The TDD gate (#1557): stub, so its tests fail on their assertions first.

export interface GateOptions {
	/** The repo to read. */
	cwd: string;
	/** The base branch or commit (the PR's target). */
	base: string;
	/** The PR's head commit. */
	head: string;
	/** The PR body: `Late test:` and `No new behaviour:` lines. */
	body: string;
	/** The node_modules the worktrees borrow; default `<cwd>/node_modules`. */
	nodeModules?: string;
}

export interface GateVerdict {
	status: 'skipped' | 'passed' | 'refused';
	lines: string[];
}

export async function runTddGate(options: GateOptions): Promise<GateVerdict> {
	void options;
	return { status: 'refused', lines: ['not built yet'] };
}
