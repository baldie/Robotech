import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import type { InvidAct, InvidDeed } from '../earth/invidActs';
import type { Scout } from '../earth/scout';
import { carries, hearInvid, INVID_HEARD, INVID_UNHEARD } from './invid';
import { INVID_ALERT, invidAlertFalloff } from './invidAlert';
import { INVID_VOICE_NAMES, pickInvidVoice } from './invidPick';
import { loudness } from './invidSynth';
import { LOUD, TAKES, voiceParts, type InvidSound } from './invidVoices';

const EAR = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const at = (x: number, z: number) => ({ x, y: 0, z });
const scout = (id: number, x: number, z: number, more: object = {}) =>
	({
		id,
		position: at(x, z),
		speed: 6,
		health: createHealth('grunt'),
		alert: { state: 'unaware' },
		...more
	}) as unknown as Scout;
const act = (what: InvidDeed, s: Scout): InvidAct => ({ id: s.id, what, at: s.position });
const opts = { voice: 'crab' as const, random: () => 0.5 };
const crowd = Array.from({ length: 16 }, (_, k) => scout(k + 1, (k % 4) - 2, 6 + k * 3));

describe('?invidvoice=', () => {
	it("is today's sounds unless one of the three is named", () => {
		expect(pickInvidVoice('')).toBeNull();
		expect(pickInvidVoice('?invidvoice=today')).toBeNull();
		for (const v of INVID_VOICE_NAMES) expect(pickInvidVoice(`?invidvoice=${v}`)).toBe(v);
	});
});

describe('how the Scouts are heard (#3433)', () => {
	it('says how far and on which side', () => {
		const right = scout(1, 20, 0);
		const { plays } = hearInvid(INVID_UNHEARD, 0, [act('step', right)], [right], EAR, opts);
		expect(plays[0]!.pan).toBeGreaterThan(0.3);
		const spec = INVID_HEARD.sounds.step;
		expect(carries(2, spec)).toBe(1);
		expect(carries(20, spec)).toBeLessThan(carries(10, spec));
		expect(carries(spec.far, spec)).toBe(0);
	});

	it('hears the nearest foot by foot, and the rest of sixteen as one', () => {
		const heard = new Set<number>();
		let state = INVID_UNHEARD;
		crowd.forEach((s, k) => {
			const out = hearInvid(state, k * 100, [act('step', s)], crowd, EAR, opts);
			state = out.state;
			if (out.plays.length) heard.add(s.id);
			expect(out.loops.map((l) => l.key)).toEqual(['crowd']);
		});
		expect([...heard]).toEqual([1, 2, 3, 4, 5]);
		const few = hearInvid(INVID_UNHEARD, 0, [], crowd.slice(0, 5), EAR, opts);
		expect(few.loops).toEqual([]);
	});

	it('never lets the crowd grow past its most, nor stand and be heard', () => {
		const by = Array.from({ length: 60 }, (_, k) => scout(k + 1, 1, 1));
		const { loops } = hearInvid(INVID_UNHEARD, 0, [], by, EAR, opts);
		expect(loops[0]!.gain).toBe(INVID_HEARD.crowdMost);
		const still = by.map((s) => ({ ...s, speed: 0 }));
		expect(hearInvid(INVID_UNHEARD, 0, [], still, EAR, opts).loops).toEqual([]);
	});

	it('plays a claw going up over all of it, whatever else came in the same frame', () => {
		const acts = [...crowd.map((s) => act('step', s)), act('raise', crowd[0]!)];
		const { plays, state, loops } = hearInvid(INVID_UNHEARD, 1000, acts, crowd, EAR, opts);
		expect(plays[0]).toMatchObject({ sound: 'raise', gain: 1 });
		const { to, ms } = INVID_HEARD.duck;
		const quiet = hearInvid(INVID_UNHEARD, 1000, [], crowd, EAR, opts).loops[0]!.gain;
		expect(loops[0]!.gain).toBeCloseTo(quiet * to);
		// ...and the rest comes back once it is down.
		const after = hearInvid(state, 1000 + ms, [], crowd, EAR, opts);
		expect(after.loops[0]!.gain).toBeCloseTo(quiet);
	});

	it('hears a new run whose clock starts over', () => {
		const s = crowd[0]!;
		const { state } = hearInvid(INVID_UNHEARD, 90000, [act('raise', s)], [s], EAR, opts);
		expect(hearInvid(state, 10, [act('raise', s)], [s], EAR, opts).plays).toHaveLength(1);
	});

	it("winds Hive's moan up as it finds you, and only Hive has one", () => {
		const moan = (state: string) =>
			hearInvid(INVID_UNHEARD, 0, [], [scout(1, 0, 8, { alert: { state } })], EAR, {
				...opts,
				voice: 'hive'
			}).loops[0]!;
		expect(moan('spotted').rate).toBeGreaterThan(moan('unaware').rate);
		expect(moan('spotted').gain).toBeGreaterThan(moan('unaware').gain);
		expect(hearInvid(INVID_UNHEARD, 0, [], [scout(1, 0, 8)], EAR, opts).loops).toEqual([]);
	});

	it('groups overlapping Scout notices by nearest distance and cools down between encounters (#3692)', () => {
		const far = scout(1, -140, 0);
		const near = scout(2, 12, 0);
		const mid = scout(3, 0, 50);
		const all = [far, near, mid];
		let state = INVID_UNHEARD;
		const notices: { ms: number; gain: number; pan: number }[] = [];
		const events = new Map<number, InvidAct[]>([
			[0, [act('notice', far)]],
			[40, [act('notice', near)]],
			[300, [act('notice', mid)]],
			[INVID_ALERT.groupMs + INVID_ALERT.cooldownMs, [act('notice', mid)]]
		]);
		for (let ms = 0; ms <= INVID_ALERT.groupMs + INVID_ALERT.cooldownMs + 200; ms += 20) {
			const out = hearInvid(state, ms, events.get(ms) ?? [], all, EAR, opts);
			state = out.state;
			for (const p of out.plays)
				if (p.sound === 'notice') notices.push({ ms, gain: p.gain, pan: p.pan });
		}
		expect(notices).toHaveLength(2);
		expect(notices[0]!.gain).toBeCloseTo(invidAlertFalloff(12), 6);
		expect(notices[0]!.pan).toBeGreaterThan(0.3);
		expect(notices[1]!.gain).toBeCloseTo(invidAlertFalloff(50), 6);
		expect(notices[1]!.gain).toBeLessThan(notices[0]!.gain);
	});
});

describe.each(INVID_VOICE_NAMES)('the voice %s (#3433)', (voice) => {
	const made = voiceParts(voice).map((m) => ({ ...m, pcm: m.pcm() }));

	it('has every sound, each take its own, as loud as in the other voices', () => {
		for (const [name, n] of Object.entries(TAKES)) {
			const takes = made.filter((m) => m.name === name);
			expect(takes).toHaveLength(n);
			expect(new Set(takes.map((m) => m.pcm.slice(200, 900).join())).size).toBe(n);
		}
		for (const { name, pcm } of made) {
			expect(pcm.every((x) => Math.abs(x) <= 0.9)).toBe(true);
			expect(Math.abs(loudness(pcm) - LOUD[name]), name).toBeLessThan(0.5);
		}
	});

	it("keeps its warnings on a phone's speaker, and over the rest", () => {
		const onPhone = (name: InvidSound | 'crowd') =>
			loudness(made.find((m) => m.name === name)!.pcm, 500);
		for (const name of ['raise', 'notice'] as const)
			expect(LOUD[name] - onPhone(name), name).toBeLessThan(5);
		expect(onPhone('raise')).toBeGreaterThan(onPhone('crowd') + 9);
	});
});
