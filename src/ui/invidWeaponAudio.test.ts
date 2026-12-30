import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ear } from '../core/audio/intruder';
import { INVID_WEAPON_SOUND, INVID_WEAPON_SPECS, alignCharge } from '../core/audio/invidWeapons';
import type { InvidWeaponEvent } from '../core/earth/invidWeaponEvents';
import { createInvidWeaponAudio, INVID_WEAPON_URLS } from './invidWeaponAudio';
import wireInvidWeaponAudio from './invidWeaponAudio.wire';

class FakeParam {
	value = 1;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.value = v;
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.value = v;
		this.events.push(['ramp', v, t]);
	}
	setTargetAtTime(v: number, t: number, tau: number) {
		this.value = v;
		this.events.push(['target', v, t + tau]);
	}
	cancelScheduledValues(t: number) {
		this.events.push(['cancel', 0, t]);
	}
}

class FakeNode {
	connected: unknown[] = [];
	disconnected = false;
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {
		this.disconnected = true;
	}
}

class FakeGain extends FakeNode {
	gain = new FakeParam();
}

class FakePanner extends FakeNode {
	pan = new FakeParam();
}

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	playbackRate = new FakeParam();
	startedAt: number | null = null;
	startedOffset = 0;
	startedDuration: number | undefined = undefined;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when = 0, offset = 0, duration?: number) {
		this.startedAt = when;
		this.startedOffset = offset;
		this.startedDuration = duration;
	}
	stop(when = 0) {
		this.stoppedAt = when;
	}
}

class FakeContext {
	state = 'running';
	currentTime = 10;
	sources: FakeSource[] = [];
	gains: FakeGain[] = [];
	panners: FakePanner[] = [];
	createGain() {
		const g = new FakeGain();
		this.gains.push(g);
		return g;
	}
	createStereoPanner() {
		const p = new FakePanner();
		this.panners.push(p);
		return p;
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		const url = data.url ?? '';
		const duration = url.includes('powering_up') ? 0.905 : 1.401;
		return Promise.resolve({ url, duration });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const ear: Ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('createInvidWeaponAudio (#3747)', () => {
	let ctx: FakeContext;
	let out: FakeNode;
	let outside: FakeNode;
	let fetched: string[];

	beforeEach(() => {
		ctx = new FakeContext();
		out = new FakeNode();
		outside = new FakeNode();
		fetched = [];
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return 'probably';
				}
			}
		);
		vi.stubGlobal('fetch', (url: string) => {
			fetched.push(url);
			return Promise.resolve({
				ok: true,
				arrayBuffer: () => Promise.resolve(Object.assign(new ArrayBuffer(8), { url }))
			});
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const make = (lowPower = false) =>
		createInvidWeaponAudio(
			{ bus: () => ({ ctx: ctx as never, out: out as never, outside: outside as never }) },
			{ lowPower, random: () => 0.5 }
		);

	it('plays charge warnings unmuffled on bus.out, aligned to the shot, and cuts short on cancel (#3586)', async () => {
		const audio = make();
		audio.warm();
		await settle();
		expect(fetched).toEqual([
			INVID_WEAPON_URLS.invid_laser_1.ogg,
			INVID_WEAPON_URLS.earth_invid_laser_powering_up.ogg
		]);

		// Enforcer beam (2100 ms charge): delayed so its climax ends at 10 + 2.1 = 12.1 s.
		const charge: InvidWeaponEvent = {
			kind: 'charge',
			key: '7:enforcerBeam',
			id: 7,
			who: 'enforcer',
			weapon: 'enforcerBeam',
			at: { x: 20, y: 7, z: 0 },
			chargeMs: 2100
		};
		audio.step([charge], ear);
		expect(ctx.sources).toHaveLength(1);
		const src = ctx.sources[0]!;
		const aligned = alignCharge(2100, 0.905, INVID_WEAPON_SPECS.enforcerBeam.charge.rate);
		expect(src.startedAt).toBeCloseTo(10 + aligned.delayS, 5);
		expect(src.startedOffset).toBe(0);
		expect(src.playbackRate.value).toBeCloseTo(INVID_WEAPON_SPECS.enforcerBeam.charge.rate, 5);
		// Routed onto unmuffled `out`, never `outside`.
		const pan = ctx.panners[0]!;
		expect(pan.connected).toContain(out);
		expect(pan.connected).not.toContain(outside);
		expect(pan.pan.value).toBeGreaterThan(0.5);

		// Cancelled BEFORE startAt -> silenced immediately at currentTime so it never plays.
		ctx.currentTime = 10.4;
		audio.step([{ kind: 'cancel', key: '7:enforcerBeam', id: 7, weapon: 'enforcerBeam' }], ear);
		expect(src.stoppedAt).toBeCloseTo(10.4, 5);

		// Cancelled WHILE playing -> fades out smoothly over cancelFadeS.
		ctx.currentTime = 20;
		audio.step(
			[
				{
					kind: 'charge',
					key: '8:soldierLaser',
					id: 8,
					who: 'soldier',
					weapon: 'soldierLaser',
					at: { x: -8, y: 1.4, z: 0 },
					chargeMs: 900
				}
			],
			ear
		);
		const soldierSrc = ctx.sources[1]!;
		ctx.currentTime = 20.4;
		audio.step([{ kind: 'cancel', key: '8:soldierLaser', id: 8, weapon: 'soldierLaser' }], ear);
		expect(soldierSrc.stoppedAt).toBeCloseTo(20.4 + INVID_WEAPON_SOUND.cancelFadeS + 0.01, 5);
	});

	it('caps burst disc voices and fades evicted tails instead of stacking full clips', async () => {
		const audio = make(false);
		audio.warm();
		await settle();

		const burstShot = (n: number): InvidWeaponEvent => ({
			kind: 'fire',
			key: '10:trooperDiscs',
			id: 10,
			who: 'shockTrooper',
			weapon: 'trooperDiscs',
			at: { x: 0, y: 3, z: 12 + n * 0.1 },
			burst: true
		});

		for (let i = 0; i < 4; i++) {
			ctx.currentTime = 10 + i * 0.18;
			audio.step([burstShot(i)], ear);
		}
		expect(ctx.sources).toHaveLength(4);
		// Every burst pulse is trimmed to burstHoldS + burstFadeOutS (0.34 s) via start duration, not 1.4 s.
		expect(ctx.sources[3]!.startedDuration).toBeCloseTo(
			(INVID_WEAPON_SOUND.burstHoldS + INVID_WEAPON_SOUND.burstFadeOutS) *
				INVID_WEAPON_SPECS.trooperDiscs.shot.rate,
			4
		);
		expect(ctx.sources[3]!.stoppedAt).toBeNull();
		// With desktop burst cap = 2, firing pulse #3 at t=10.36 evicted pulse #1 with tailCutS.
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(10.36 + INVID_WEAPON_SOUND.tailCutS + 0.01, 4);
		// Firing pulse #4 at t=10.54 evicted pulse #2 with tailCutS.
		expect(ctx.sources[1]!.stoppedAt).toBeCloseTo(10.54 + INVID_WEAPON_SOUND.tailCutS + 0.01, 4);
	});

	it('does nothing outside Earth so Macross City and space are untouched', () => {
		const wire = wireInvidWeaponAudio({
			engine: { bus: () => ({ ctx: ctx as never, out: out as never }) } as never,
			search: '',
			onEarth: false,
			lowPower: () => false
		});
		expect(wire).toEqual({});
		expect(fetched).toHaveLength(0);
	});

	it('updates active charge pan and gain live as the listener turns and stops cleanly on pause/reset', async () => {
		const audio = make();
		audio.warm();
		await settle();
		audio.step(
			[
				{
					kind: 'charge',
					key: '9:royalGun',
					id: 9,
					who: 'royalCommand',
					weapon: 'royalGun',
					at: { x: 25, y: 6, z: 0 },
					chargeMs: 1100
				}
			],
			ear
		);
		const pan = ctx.panners[0]!;
		expect(pan.pan.value).toBeGreaterThan(0.5);
		// Listener turns around to face -Z: shooter at +X is now on the LEFT!
		const turnedEar: Ear = {
			eye: { x: 0, y: 1.6, z: 0 },
			target: { x: 0, y: 1.6, z: -10 },
			up: { x: 0, y: 1, z: 0 }
		};
		audio.frame([], turnedEar);
		expect(pan.pan.events.at(-1)![1]).toBeLessThan(-0.5);
		// Stop fades out cleanly.
		ctx.currentTime = 10.5;
		audio.stop();
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(10.5 + INVID_WEAPON_SOUND.cancelFadeS + 0.01, 5);
	});
});
