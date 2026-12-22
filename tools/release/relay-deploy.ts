// When the co-op relay deploys (#2602). This commit is today's rule, so the
// tests fail for the reason the ticket gives: main's head, at once, every time.
import type { vercelClient } from './vercel.ts';

export const RELAY_PATHS: readonly string[] = [];

export interface RelayRun {
	event: string;
	release: string;
	head: string;
}

export interface RelayDeps {
	liveCommit(): Promise<string>;
	relayCommit(): string | null;
	changed(from: string, to: string): boolean;
}

export interface RelayPlan {
	deploy: boolean;
	commit: string;
	reason: string;
}

export async function planRelay(run: RelayRun, _deps: RelayDeps): Promise<RelayPlan> {
	return { deploy: true, commit: run.head, reason: 'merged' };
}

export function relayChanged(_from: string, _to: string, _cwd?: string): boolean {
	return true;
}

export async function liveCommit(
	_vercel: Pick<ReturnType<typeof vercelClient>, 'getProject' | 'getDeployment'>,
	_projectId: string
): Promise<string> {
	return 'main';
}
