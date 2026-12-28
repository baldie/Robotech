// What menuOpen.test.ts and menuOpen.sweep.test.ts share (#3029).
import { expect } from 'vitest';
import { bodyAt } from '../../playerMode';
import { calm, start } from '../../players/stepWorld.checks';
import type { Run } from '../../run';
import type { StartStage } from '../start';
import { record } from './script.checks';
import { createSharedRoom, type SharedOptions } from './sharedRoom.checks';

type Point = { readonly x: number; readonly y: number; readonly z: number };
export const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const DELAY = { delay: 30 };
/** The tick the first page's menu opens on. */
export const FROM = 90;
/** A step on a boost is a little over 5 m. */
const SMOOTH = 7;

/** Every control worked at once: what a menu's keys, taps and clicks would be to the craft. */
export const busy = (t: number) =>
	record(t, {
		presses: t % 20 === 0 ? ['transform', 'battloid', 'missile', 'exit', 'drop'] : [],
		fire: true,
		intent: { pitch: 0.6, yaw: 0.8, roll: 1, throttle: 1, boost: true },
		foot: {
			forward: 1,
			right: 1,
			turn: 0.1,
			tilt: 0.1,
			sprint: true,
			jump: true,
			up: true,
			crouch: false,
			use: true,
			gas: true
		}
	});
export const easy = (t: number) => record(t);

interface Case extends Partial<SharedOptions> {
	readonly before?: SharedOptions['script'];
}

/** Two pages; the first opens its menu at `FROM` for `ticks`, every control worked in it. */
export function menuOpen(ticks: number, over: Case = {}) {
	const { before = (_, t) => easy(t), ...rest } = over;
	let open = false;
	const h = createSharedRoom({
		pipe: DELAY,
		...rest,
		script: (i, t) => (i === 0 ? (open ? busy(t) : t < FROM ? before(i, t) : easy(t)) : easy(t))
	});
	const [me, mate] = h.pages;
	const run = () => me!.run! as Run;
	const seen = () => bodyAt(run());
	const theirs = () => mate!.mp.remotes(h.clock.now)[0]!.pose;
	while (me!.heard.length < FROM) h.run(1);
	const opened = { at: seen(), run: run() };
	const heard = me!.heard.length;
	// As main.ts opens it.
	h.letGo(0);
	me!.client.away(true);
	open = true;
	let [jump, mates, was, wasTheirs] = [0, 0, seen(), theirs()];
	const watch = (n: number) => {
		for (let t = 0; t < n; t++) {
			h.run(1);
			jump = Math.max(jump, apart(seen(), was));
			mates = Math.max(mates, apart(theirs(), wasTheirs));
			[was, wasTheirs] = [seen(), theirs()];
		}
	};
	watch(ticks);
	const closed = { at: seen(), run: run() };
	const stepped = me!.heard.length - heard;
	const rounds = me!.heard.slice(heard).filter((s) => s.gun?.shots.length).length;
	me!.client.away(false);
	open = false;
	watch(90);
	return { h, me: me!, mate: mate!, opened, closed, stepped, rounds, jump, mates };
}

/** The page and the room never parted, and nobody saw a jump. */
export function smooth(s: ReturnType<typeof menuOpen>, ticks: number) {
	expect(s.stepped, 'the page steps on').toBeGreaterThanOrEqual(ticks - 1);
	expect(s.rounds, 'rounds fired').toBe(0);
	expect(s.jump, 'the biggest jump on the page').toBeLessThan(SMOOTH);
	expect(s.mates, 'the biggest jump a teammate saw').toBeLessThan(SMOOTH);
	expect(s.me.client.drift!.cuts).toBe(0);
	expect(s.me.client.drift!.worst.metres).toBeLessThan(1);
	expect(s.me.client.entries).toBe(1);
	expect(s.mate.client.drift!.desyncs).toBe(0);
}

const city = (stage: StartStage): Case => ({
	rules: calm,
	world: { start: () => start(calm, stage) }
});

/** On foot for `n` ticks of menu: they stand where they stood. */
export function onFoot(n: number) {
	const s = menuOpen(n, city({ kind: 'repair', pose: 'craft', out: null }));
	smooth(s, n);
	expect(s.closed.run.foot).toBeTruthy();
	expect(apart(s.closed.at, s.opened.at)).toBeLessThan(0.1);
}

/** At the wheel, foot down, for `n` ticks of menu: the car rolls to a stop with them in it. */
export function driving(n: number) {
	const s = menuOpen(n, {
		...city({ kind: 'drive', dying: false }),
		before: (_, t) =>
			record(t, { foot: { ...busy(t).stick!.foot!, right: 0, jump: false, use: false } })
	});
	smooth(s, n);
	const speed = (run: Run) => Math.hypot(run.drive!.vx, run.drive!.vz);
	expect(s.closed.run.drive?.seat).toBe('driver');
	expect(speed(s.opened.run)).toBeGreaterThan(5);
	// Rolling free it wanders a little (0.1 rad in 10 s); steered it turns right round.
	expect(Math.abs(s.closed.run.drive!.heading - s.opened.run.drive!.heading)).toBeLessThan(0.2);
	expect(speed(s.closed.run)).toBeLessThan(n < 600 ? speed(s.opened.run) : 0.1);
}
