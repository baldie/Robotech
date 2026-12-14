// Parity (#1416) on a sample grid; catch-up.parity.sweep.test.ts runs every case.
import { describe, expect, it } from 'vitest';
import { MARGIN_MS, SETTLE_MS, runDeploy, type DeployDeps } from './catch-up.ts';
import {
	CATCH_UP_ANSWERS,
	SAMPLE_GRID,
	MORNING_ANSWERS,
	checkCatchUpParity,
	checkMorningParity
} from './catch-up.parity.checks.ts';

describe('the merged decision matches both old scripts (sample)', () => {
	it('a morning cron or dispatch answers as morning.ts did, whatever the batching', () => {
		expect(checkMorningParity(SAMPLE_GRID)).toEqual(MORNING_ANSWERS);
	});
	it('a push or CI completion answers as catch-up.ts did, wait included', () => {
		expect(checkCatchUpParity(SAMPLE_GRID)).toEqual(CATCH_UP_ANSWERS);
	});
	it('the constants are the old ones', () => {
		expect(MARGIN_MS).toBe(60_000);
		expect(SETTLE_MS).toBe(2 * 60_000);
	});
});

describe('runDeploy stops before any API call when the trigger may not act', () => {
	const deps = (event: string, now: Date, minutes?: number): DeployDeps => {
		const fail = () => {
			throw new Error('must not call');
		};
		return {
			event,
			now: () => now,
			sleep: async () => fail(),
			log: () => {},
			projectId: 'prj_1',
			repoId: 42,
			minutes,
			mainHead: fail,
			vercel: {
				listProductionDeployments: async () => fail(),
				getProject: async () => fail(),
				createProductionDeployment: async () => fail()
			}
		};
	};
	const SEVEN_PDT = new Date('2026-07-15T14:05:00Z');
	const ELEVEN_PM = new Date('2026-07-15T23:00:00-07:00');
	const NOON = new Date('2026-07-15T12:00:00-07:00');

	it('the off-hour cron, a catch-up in quiet hours, a catch-up with batching off', async () => {
		expect((await runDeploy(deps('schedule', SEVEN_PDT))).plan).toBe('skip:not-six-pacific');
		expect((await runDeploy(deps('push', ELEVEN_PM))).plan).toBe('skip:quiet-hours');
		expect((await runDeploy(deps('workflow_run', ELEVEN_PM))).plan).toBe('skip:quiet-hours');
		expect((await runDeploy(deps('push', NOON, 0))).plan).toBe('skip:batching-off');
	});
});
