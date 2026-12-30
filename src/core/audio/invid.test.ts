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
		const { plays } = hearInvid(INVID_UNHEARD, 0, [act('swipe', right)], [right], EAR, opts);
		expect(plays[0]!.pan).toBeGreaterThan(0.3);
		const spec = INVID_HEARD.sounds.swipe;
		expect(carries(2, spec)).toBe(1);
		expect(carries(20, spec)).toBeLessThan(carries(10, spec));
		expect(carries(spec.far, spec)).toBe(0);
	});

	it('plays no made-up footsteps in any voice: steps always use the Zentraedi step (#3746)', () => {
		for (const voice of INVID_VOICE_NAMES) {
			const acts = crowd.map((s) => act('step', s));
			const out = hearInvid(INVID_UNHEARD, 0, acts, crowd, EAR, { voice, random: () => 0.5 });
			expect(out.plays).toEqual([]);
			if (voice === 'hive') expect(out.loops.map((l) => l.loop)).toContain('crowd');
			else expect(out.loops).toEqual([]);
		}
	});

	it('caps Hive’s distant chorus at its most', () => {
		const by = Array.from({ length: 60 }, (_, k) => scout(k + 1, 1, 1));
		const { loops } = hearInvid(INVID_UNHEARD, 0, [], by, EAR, { ...opts, voice: 'hive' });
		const chor = loops.find((l) => l.key === 'crowd')!;
		expect(chor.gain).toBe(INVID_HEARD.crowdMost);
	});

	it('plays a claw going up over all of it, whatever else came in the same frame', () => {
		const hive = { ...opts, voice: 'hive' as const };
		const acts = [act('hurt', crowd[0]!), act('raise', crowd[0]!)];
		const { plays, state, loops } = hearInvid(INVID_UNHEARD, 1000, acts, crowd, EAR, hive);
		expect(plays[0]).toMatchObject({ sound: 'raise', gain: 1 });
		const { to, ms } = INVID_HEARD.duck;
		const quiet = hearInvid(INVID_UNHEARD, 1000, [], crowd, EAR, hive).loops.find(
			(l) => l.key === 'crowd'
		)!.gain;
		expect(loops.find((l) => l.key === 'crowd')!.gain).toBeCloseTo(quiet * to);
		// ...and the rest comes back once it is down.
		const after = hearInvid(state, 1000 + ms, [], crowd, EAR, hive);
		expect(after.loops.find((l) => l.key === 'crowd')!.gain).toBeCloseTo(quiet);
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
		const onPhone = (name: InvidSound | 'fly' | 'crowd') =>
			loudness(made.find((m) => m.name === name)!.pcm, 500);
		for (const name of ['raise', 'notice'] as const)
			expect(LOUD[name] - onPhone(name), name).toBeLessThan(5);
		expect(made.some((m) => (m.name as string) === 'step')).toBe(false);
		expect(onPhone('raise')).toBeGreaterThan(onPhone('fly') + 9);
		if (voice === 'hive') expect(onPhone('raise')).toBeGreaterThan(onPhone('crowd') + 9);
	});
});
