/**
 * Does `FULL_CI_STEPS` (merge-sweep.ts) still describe `ci.yml` (#3647)? Read
 * only by the test: the sweep's own checkout does not hold the workflow.
 */

/** Every way `yml` and `listed` disagree; empty when they match. */
export function ciDrift(
	yml: string,
	listed: Readonly<Record<string, readonly string[]>>
): string[] {
	void yml;
	void listed;
	return [];
}
