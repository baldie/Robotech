import { describe, expect, it } from 'vitest';
import type { InvidAct } from '../earth/invidActs';
import type { Vec3 } from '../math';
import {
	INVID_ALERT,
	INVID_ALERT_IDLE,
	invidAlertFalloff,
	stepInvidAlert,
	unvoicedSpotted,
	type InvidAlertPlay
} from './invidAlert';

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };
const EAR = { eye: ORIGIN, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const at = (x: number, z: number): Vec3 => ({ x, y: 0, z });

/** Drives `stepInvidAlert` at 20 ms ticks across `events` (keyed by ms) until `untilMs`. */
function runTimeline(
	events: readonly { readonly ms: number; readonly spotted: readonly Vec3[] }[],
	untilMs: number,
	from: Vec3 = ORIGIN
): { readonly ms: number; readonly play: InvidAlertPlay }[] {
	let state = INVID_ALERT_IDLE;
	const played: { readonly ms: number; readonly play: InvidAlertPlay }[] = [];
	const byMs = new Map<number, Vec3[]>();
	for (const e of events) {
		const list = byMs.get(e.ms) ?? [];
		list.push(...e.spotted);
		byMs.set(e.ms, list);
	}
	for (let ms = 0; ms <= untilMs; ms += 20) {
		const out = stepInvidAlert(state, ms, byMs.get(ms) ?? [], from, EAR);
		state = out.state;
		if (out.play) played.push({ ms, play: out.play });
	}
	return played;
}

describe('grouped, distance-attenuated Invid alerts (#3692)', () => {
	it('fades a lone Invid alert progressively with distance and goes silent past range', () => {
		const distances = [8, 25, 60, 120, 210];
		const scales = distances.map((d) => {
			const played = runTimeline([{ ms: 0, spotted: [at(0, d)] }], 200);
			expect(played, `distance ${d} m`).toHaveLength(1);
			return played[0]!.play.scale;
		});
		for (let i = 1; i < scales.length; i++)
			expect(scales[i]!, `${distances[i]}m quieter than ${distances[i - 1]}m`).toBeLessThan(
				scales[i - 1]!
			);
		expect(scales.at(-1)!).toBeGreaterThan(0);
		expect(runTimeline([{ ms: 0, spotted: [at(0, INVID_ALERT.farthest)] }], 200)).toEqual([]);
		expect(invidAlertFalloff(-5)).toBe(0);
		expect(invidAlertFalloff(Number.NaN)).toBe(0);

		const right = runTimeline([{ ms: 0, spotted: [at(20, 0)] }], 200);
		expect(right[0]!.play.pan).toBeGreaterThan(0.3);
	});

	it('plays one shared alert for a simultaneous group using the nearest Invid without boosting volume', () => {
		const lone = runTimeline([{ ms: 0, spotted: [at(0, 15)] }], 300);
		const crowd = runTimeline(
			[{ ms: 0, spotted: [at(0, 15), at(15, 0), at(-15, 0), at(0, -15), at(9, 12)] }],
			300
		);
		expect(crowd).toHaveLength(1);
		expect(crowd[0]!.play.scale).toBeCloseTo(lone[0]!.play.scale, 6);

		// Mixed distances simultaneously: distant listed first still yields nearest distance and side.
		const mixed = runTimeline(
			[{ ms: 0, spotted: [at(-140, 0), at(-80, 0), at(12, 0), at(-50, 0)] }],
			300
		);
		expect(mixed).toHaveLength(1);
		expect(mixed[0]!.play.distance).toBeCloseTo(12, 6);
		expect(mixed[0]!.play.scale).toBeCloseTo(invidAlertFalloff(12), 6);
		expect(mixed[0]!.play.pan).toBeGreaterThan(0.3);
	});

	it('coalesces a mixed-distance group alerting in quick succession without letting a distant trigger mask a nearby threat', () => {
		// Distant triggers first, nearby triggers 40 ms later (within groupMs), another distant at 200 ms.
		const distantFirst = runTimeline(
			[
				{ ms: 0, spotted: [at(-140, 0)] },
				{ ms: 40, spotted: [at(12, 0)] },
				{ ms: 200, spotted: [at(-90, 0)] }
			],
			600
		);
		expect(distantFirst).toHaveLength(1);
		expect(distantFirst[0]!.play.distance).toBeCloseTo(12, 6);
		expect(distantFirst[0]!.play.scale).toBeCloseTo(invidAlertFalloff(12), 6);

		// Nearby triggers first, distant triggers 40 ms later, mid at 300 ms.
		const nearbyFirst = runTimeline(
			[
				{ ms: 0, spotted: [at(12, 0)] },
				{ ms: 40, spotted: [at(-140, 0)] },
				{ ms: 300, spotted: [at(50, 0)] }
			],
			600
		);
		expect(nearbyFirst).toHaveLength(1);
		expect(nearbyFirst[0]!.play.distance).toBeCloseTo(12, 6);

		// Distant already played, then a much closer threat alerts during cooldown: not masked.
		const lateNear = runTimeline(
			[
				{ ms: 0, spotted: [at(-150, 0)] },
				{ ms: 300, spotted: [at(10, 0)] },
				{ ms: 420, spotted: [at(12, 0)] }
			],
			800
		);
		expect(lateNear).toHaveLength(2);
		expect(lateNear[0]!.play.distance).toBeCloseTo(150, 6);
		expect(lateNear[1]!.play.distance).toBeCloseTo(10, 6);
		expect(lateNear[1]!.play.scale).toBeGreaterThan(lateNear[0]!.play.scale);
	});

	it('suppresses slightly staggered alerts during cooldown and allows a later encounter after cooldown', () => {
		const staggered = runTimeline(
			[
				{ ms: 0, spotted: [at(0, 25)] },
				{ ms: 160, spotted: [at(0, 25)] },
				{ ms: 400, spotted: [at(0, 24)] },
				{ ms: 800, spotted: [at(0, 25)] },
				// Later encounter once the shared cooldown has elapsed.
				{ ms: 100 + INVID_ALERT.cooldownMs, spotted: [at(0, 50)] }
			],
			100 + INVID_ALERT.cooldownMs + 200
		);
		expect(staggered).toHaveLength(2);
		expect(staggered[0]!.play.distance).toBeCloseTo(25, 6);
		expect(staggered[1]!.play.distance).toBeCloseTo(50, 6);
		expect(staggered[1]!.play.scale).toBeLessThan(staggered[0]!.play.scale);
	});

	it('resets cleanly when the sim clock starts over on a new run', () => {
		let state = INVID_ALERT_IDLE;
		state = stepInvidAlert(state, 90000, [at(0, 15)], ORIGIN, EAR).state;
		state = stepInvidAlert(state, 90000 + INVID_ALERT.groupMs, [], ORIGIN, EAR).state;
		// New run at t = 0: must not stay stuck in cooldown from t = 90000.
		state = stepInvidAlert(state, 0, [at(0, 15)], ORIGIN, EAR).state;
		const out = stepInvidAlert(state, INVID_ALERT.groupMs, [], ORIGIN, EAR);
		expect(out.play).not.toBeNull();
	});

	it('strips positions already voiced by Experimental Scout notice acts 1-to-1', () => {
		const a = at(10, 0);
		const b = at(20, 0);
		const voiced: InvidAct[] = [
			{ id: 1, what: 'notice', at: a },
			{ id: 2, what: 'step', at: b }
		];
		expect(unvoicedSpotted([a, b], null)).toEqual([a, b]);
		expect(unvoicedSpotted([a, b], voiced)).toEqual([b]);
		// Two Invid at the same spot when only one was voiced still leaves one unvoiced.
		expect(unvoicedSpotted([a, a], voiced)).toEqual([a]);
	});
});
