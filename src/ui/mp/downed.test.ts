/** What a player who is down hears while they watch a teammate (#3193). */
import { describe, expect, it } from 'vitest';
import { FOE_SOUND_IDLE, hearFoes } from '../../core/audio/foes';
import { createMateEngines, hearMates, MATES_IDLE } from '../../core/audio/mates';
import { listenerOf, type Listener } from '../../core/audio/listener';
import type { ChaseView } from '../../core/camera/chase';
import type { Vec3 } from '../../core/math';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { Pose } from '../../core/net/mp/messages';
import { line } from '../../core/net/mp/script.checks';
import { WATCH } from '../../core/net/mp/watch';
import type { View } from '../../core/net/view';
import { miaWaitLine } from '../hud/mia';
import { createDowned } from './downed';

const wreck: Vec3 = { x: 0, y: 0, z: 0 };
const eyeAt = (p: Vec3): ChaseView => ({
	eye: { x: p.x, y: p.y + 9, z: p.z - 32 },
	target: p,
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
});
/** Dead on foot beside the wreck. */
const own: Listener<ChaseView> = { ear: eyeAt(wreck), at: wreck, soles: wreck };
/** The teammate, 1,000 m off. */
const FAR = { x: 1000, y: 0, z: 0 };

function watching(ms: number | null, pose: Partial<Pose> = {}) {
	const mate: RemotePlayer = {
		id: 2,
		name: 'Ben',
		colour: '#ffffff',
		pose: { ...line(2, 0), ...FAR, ...pose }
	};
	const downed = createDowned({
		remotes: () => [mate],
		roster: [{ id: 2, name: 'Ben', colour: '#ffffff', player: 'ben' }]
	});
	const run = {
		players: { ben: { foot: null, car: null, boost: false, mia: false } }
	} as unknown as View;
	const watchEye = downed.frame(run, ms, 0, 16, null);
	return { mate, watchEye, listener: listenerOf(watchEye, downed.who, own) };
}

describe('the ear of a player who is down (#3193)', () => {
	it('is the eye behind whom they watch, where their fight is heard, and their own until then', () => {
		for (const ms of [null, 0, WATCH.afterMs - 1]) expect(watching(ms).listener).toBe(own);
		const { mate, watchEye, listener } = watching(WATCH.afterMs);
		expect(watchEye).not.toBeNull();
		expect(listener.ear).toBe(watchEye);
		const gun = hearMates(MATES_IDLE, 0, [{ kind: 'gun', who: 'ben', at: FAR }], listener.ear);
		expect(gun.plays).toHaveLength(1);
		const foes = hearFoes(FOE_SOUND_IDLE, 0, [{ kind: 'gun', at: FAR }], listener.ear);
		expect(foes.plays).toHaveLength(1);
		expect(createMateEngines().step([mate], listener.ear)).toHaveLength(1);
	});

	it('leaves the foes round the wreck behind', () => {
		const { listener } = watching(WATCH.afterMs);
		const near = [{ kind: 'gun', at: wreck }] as const;
		const from = (l: Listener) =>
			hearFoes(FOE_SOUND_IDLE, 0, near, l.ear).plays.reduce((sum, p) => sum + p.gain, 0);
		expect(from(own)).toBeGreaterThan(0);
		expect(from(listener)).toBeLessThan(from(own) / 10);
	});

	it('has the walls round whom they watch, never those the dead pilot lies in', () => {
		const flying = watching(WATCH.afterMs).listener;
		expect(flying.soles).toBeNull();
		expect(flying.at).toMatchObject(FAR);
		const afoot = watching(WATCH.afterMs, { body: 'pilot' }).listener;
		expect(afoot.soles).toMatchObject(FAR);
	});
});

describe('what a player who is down is told they wait on (#3648)', () => {
	it('the end of the wave, until nobody is left up to end it', () => {
		const downed = createDowned({ remotes: () => [], roster: [] });
		const waits = (mia: object) =>
			downed.wait({ waves: { phase: 'fighting', index: 0 }, death: { mia } } as unknown as View);
		expect(miaWaitLine(waits({}), 'touch')).toBe('Back in when the wave is cleared');
		expect(miaWaitLine(waits({ deserted: true }), 'touch')).toBe('Coming back in');
	});
});
