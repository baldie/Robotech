// Sweep tests get a longer default time limit (#3971): a slow CI machine took
// one sweep case from ~10 s to 31 s and failed a whole merge batch against the
// shared 30 s. Fast tests keep 30 s; a limit written in a file still wins,
// because `vi.setConfig` here runs before the file's own calls.
export const FAST_TIMEOUT_MS = 30_000;
export const SWEEP_TIMEOUT_MS = 120_000;

export function isSweepFile(testPath: string | undefined): boolean {
	return testPath !== undefined && /\.sweep\.test\.ts$/.test(testPath.replaceAll('\\', '/'));
}

export function defaultTimeoutFor(testPath: string | undefined): number {
	return isSweepFile(testPath) ? SWEEP_TIMEOUT_MS : FAST_TIMEOUT_MS;
}
