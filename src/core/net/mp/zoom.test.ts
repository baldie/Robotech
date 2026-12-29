import { describe, expect, it } from 'vitest';
import type { CameraZoom } from '../../camera/zoom';
import { gunAim } from '../../guardian/view';
import type { Vec3 } from '../../math';
import { stepPlayer, type Run, type RunInput } from '../../run';
import { hushInput } from '../hush';
import { createLatch, latch, replayInput, sampleInput } from '../input';
import type { InputRecord, Press } from '../messages';
import { flyer, OPEN_AIR } from '../predict.checks';
import { fromWire, PLAIN_SCREEN, withSight } from './roomSight';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import { clampWire, isWireRecord, toWire } from './wire';

/**
 * The wheel's camera zoom in co-op (#3396): the room and the page's prediction
 * fire down the line of the camera the player sees through, not the default one.
 */
const FP: CameraZoom = { scale: 0.5, firstPerson: true };
const NEAR: CameraZoom = { scale: 0.5, firstPerson: false };
const FAR: CameraZoom = { scale: 1.5, firstPerson: false };

const zoomed = (r: InputRecord, zoom?: CameraZoom, aim = true): InputRecord => ({
	...r,
	held: {
		...r.held,
		...(zoom ? { zoom } : {}),
		aim: aim ? { point: { x: 0, y: 0 }, limits: { x: 1, y: 1 } } : null
	}
});
/** `r` as the room steps it: through JSON, the door's check and its own sight. */
const viaRoom = (r: InputRecord, run: Run): RunInput => {
	const wire: unknown = JSON.parse(JSON.stringify(toWire(r)));
	if (!isWireRecord(wire)) throw new Error('refused at the door');
	return replayInput(createLatch(), withSight(fromWire(wire), PLAIN_SCREEN, run, OPEN_AIR));
};
const PRESSED: Record<'guardian' | 'battloid', Record<number, Press[]>> = {
	guardian: { 5: ['transform', 'transformUp'] },
	battloid: { 5: ['transform', 'transformUp'], 180: ['battloid'] }
};
function standing(form: 'guardian' | 'battloid'): Run {
	let run = flyer(0);
	const pending = createLatch();
	for (let t = 0; t < 420; t++) {
		const r = record(t, { presses: PRESSED[form][t] ?? [] });
		latch(pending, r);
		run = stepPlayer(run, replayInput(pending, r), OPEN_AIR).run;
	}
	expect(run.mode).toMatchObject({ form, progress: 1 });
	return run;
}
/** How far (m) `p` is off the line from `o` along `d`. */
function off(p: Vec3, o: Vec3, d: Vec3): number {
	const v = { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z };
	const k = v.x * d.x + v.y * d.y + v.z * d.z;
	return Math.hypot(v.x - d.x * k, v.y - d.y * k, v.z - d.z * k);
}

describe('the camera zoom in the room (#3396)', () => {
	it.each([
		['guardian', 'first person', FP, true],
		['battloid', 'first person', FP, true],
		['guardian', 'far', FAR, true],
		['battloid', 'near', NEAR, true],
		['battloid', 'near, with no cursor', NEAR, false],
		['battloid', 'first person, with no cursor', FP, false]
	] as const)('%s, %s: a round goes down the line the player sees', (form, _, zoom, cursor) => {
		const run = standing(form);
		const r = zoomed(record(420, { fire: true }), zoom, cursor);
		const step = stepPlayer(run, viaRoom(r, run), OPEN_AIR);
		const point = cursor ? { x: 0, y: 0 } : null;
		const { craft, mode, look } = step.run;
		const seen = gunAim(craft, mode!.stand, point, look ?? 0, zoom);
		const [shot] = step.gun!.shots;
		expect(shot).toBeDefined();
		expect(off(shot!.to, seen.origin, seen.direction)).toBeLessThan(0.05);
		// The default seat's line is another: this would notice it.
		const plain = gunAim(craft, mode!.stand, point, look ?? 0);
		expect(off(shot!.to, plain.origin, plain.direction)).toBeGreaterThan(0.5);
	});

	it('holds the reticle to the arc of the zoomed seat, as the page does', () => {
		const run = standing('battloid');
		const down = (zoom?: CameraZoom) => {
			const r = zoomed(record(0), zoom);
			const aim = { point: { x: 0, y: -2 }, limits: { x: 1, y: 1 } };
			return viaRoom({ ...r, held: { ...r.held, aim } }, run).aim!()!.reach!.down;
		};
		expect(down(FP)).not.toBeCloseTo(down(), 2);
	});

	it.each(['guardian', 'battloid'] as const)(
		'two pages in one world: %s first person, page and server agree',
		(form) => {
			const h = createSharedRoom({
				pipe: { delay: 50 },
				world: { hashEvery: 30 },
				script: (_i, t) => zoomed(record(t, { presses: PRESSED[form][t] ?? [], fire: t > 420 }), FP)
			});
			h.run(480);
			const [page] = h.pages;
			const shots = page!.heard.flatMap((s) => s.gun?.shots ?? []);
			expect(shots.length).toBeGreaterThan(3);
			const truth = h.inside.truth(page!.mp.you!)!;
			const seen = gunAim(truth.craft, truth.mode!.stand, { x: 0, y: 0 }, truth.look ?? 0, FP);
			// Every round was fired along one heading, level from the machine's own head.
			const last = shots.at(-1)!;
			const from = page!.run!.craft.position;
			const flat = Math.hypot(last.to.x - from.x, last.to.z - from.z);
			const slope = (last.to.y - seen.origin.y) / flat;
			expect(slope).toBeCloseTo(seen.direction.y, 2);
			expect(page!.client.drift!.desyncs).toBe(0);
			expect(page!.client.drift!.hashMisses).toBe(0);
		}
	);
});

describe('the zoom on the wire (#3396)', () => {
	it('is there only when the wheel has moved it', () => {
		expect(toWire(zoomed(record(0), FP)).held.zoom).toEqual(FP);
		expect(toWire(zoomed(record(0))).held).not.toHaveProperty('zoom');
		const rest = { scale: 1, firstPerson: false };
		expect(toWire(zoomed(record(0), rest)).held).not.toHaveProperty('zoom');
	});

	it('is held to the wheel’s own range', () => {
		const wire = toWire(record(0));
		const at = (scale: number) =>
			clampWire({ ...wire, held: { ...wire.held, zoom: { scale, firstPerson: false } } }).held.zoom;
		expect(at(900)).toEqual(FAR);
		expect(at(-3)).toEqual(NEAR);
		expect(clampWire(wire).held).not.toHaveProperty('zoom');
	});

	it.each([
		null,
		1,
		{},
		{ scale: 1 },
		{ scale: '1', firstPerson: true },
		{ scale: Infinity, firstPerson: true },
		{ scale: 1, firstPerson: 1 },
		{ scale: 1, firstPerson: true, eye: { x: 0, y: 0, z: 0 } }
	])('refuses %j', (zoom) => {
		const wire = toWire(record(0));
		const door = (said: unknown) => isWireRecord({ ...wire, held: { ...wire.held, zoom: said } });
		// A good one gets in, so it is this one that is refused and not every zoom.
		expect(door(FP)).toBe(true);
		expect(door(zoom)).toBe(false);
	});

	it('is sampled from the devices, and kept while the chat field is open', () => {
		const source: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
			zoom: () => FAR
		};
		const reads = { stick: true, skip: false };
		expect(sampleInput(source, 0, reads).held.zoom).toEqual(FAR);
		expect(
			sampleInput(
				hushInput(source, () => true),
				0,
				reads
			).held.zoom
		).toEqual(FAR);
	});
});
