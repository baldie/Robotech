/**
 * A page with its menu open in a shared world (#3029; multiplayer spec section
 * 4.3): the world does not stop for it, so nor does the page. It steps on with
 * the stick let go, the room steps the same, and the two never part. A page
 * that has really gone silent waits instead (./stall.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../loop';
import { busy, DELAY, driving, easy, FROM, menuOpen, onFoot, smooth } from './menuOpen.checks';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';

/** 60 s is `menuOpen.sweep.test.ts`'s. */
const SHORT = [
	['2 s', 120],
	['10 s', 600]
] as const;

const played = new Map<number, ReturnType<typeof menuOpen>>();
/** In Fighter, hands off, `n` ticks of menu: played once. */
function cruising(n: number) {
	const s = played.get(n) ?? menuOpen(n);
	played.set(n, s);
	return s;
}

describe('the menu open in a shared world (#3029)', () => {
	it.each(SHORT)(
		'in Fighter for %s: it flies on, level, and nothing pressed reaches it',
		(_, n) => {
			const s = cruising(n);
			smooth(s, n);
			expect(s.closed.run.mode!.form).toBe('fighter');
			// On along the heading it had: at 100 m/s or more, and never off to a side.
			const [from, to] = [s.opened.at, s.closed.at];
			expect(Math.abs(to.z - from.z)).toBeGreaterThan((n * STEP_MS * 100) / 1000);
			expect(Math.abs(to.x - from.x)).toBeLessThan(1);
			expect(Math.abs(to.y - from.y)).toBeLessThan(1);
		}
	);

	it('in Fighter on a boost: it eases to its cruising speed', () => {
		const s = menuOpen(600, {
			before: (_, t) =>
				record(t, { intent: { pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: true } })
		});
		smooth(s, 600);
		expect(s.closed.run.mode!.form).toBe('fighter');
		expect(Math.abs(s.closed.at.x - s.opened.at.x)).toBeLessThan(1);
		expect(s.closed.run.craft.speed).toBeLessThan(s.opened.run.craft.speed);
		expect(s.closed.run.craft.speed).toBeCloseTo(cruising(600).closed.run.craft.speed, 0);
	});

	it('in Guardian: it comes to a stand and stays Guardian', () => {
		const s = menuOpen(600, {
			before: (_, t) => record(t, { presses: t === 5 ? ['transform', 'transformUp'] : [] })
		});
		smooth(s, 600);
		expect(s.closed.run.mode!.form).toBe('guardian');
		// It settles onto its feet and stands there, turned by nothing.
		expect(s.closed.run.craft.speed).toBeLessThan(0.1);
		expect(Math.abs(s.closed.at.x - s.opened.at.x)).toBeLessThan(1);
	});

	// The city's step is slow: 10 s of these two are the sweep's too.
	it('on foot for 2 s: they stand where they stood', () => onFoot(120));

	it('driving for 2 s: the car is let go of, and they stay at the wheel', () => driving(120));
});

describe('the idle clock with the menu open (#3029, #2216)', () => {
	const room = { idleWarnTicks: 600, idleKickTicks: 780 };

	it('the warning comes on time and stays up, and closing the menu ends it', () => {
		const s = menuIdle();
		s.run(560);
		expect(s.mp.idleWarning).toBeNull();
		s.run(60);
		expect(s.mp.idleWarning).toBe(3);
		s.run(60);
		expect(s.mp.idleWarning, 'still up while the page steps on').toBe(3);
		s.close();
		s.run(300);
		expect(s.mp.idleWarning).toBeNull();
		expect(s.h.room.roster).toHaveLength(2);
		expect(s.h.pages[0]!.client.entries).toBe(1);
	});

	it('the seat is freed on time, and stays free until the menu closes', () => {
		const s = menuIdle();
		s.run(760);
		expect(s.h.room.roster).toHaveLength(2);
		s.run(400);
		expect(s.h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		expect(s.mp.kicked).toBe('idle');
		s.close();
		s.run(120);
		expect(s.h.room.roster).toHaveLength(2);
		expect(s.h.pages[0]!.client.entries).toBe(2);
	});

	it('with the seat freed the page stands still, and keeps no log for a room that will not answer', () => {
		const s = menuIdle();
		s.run(900);
		expect(s.mp.kicked).toBe('idle');
		const { run } = s.h.pages[0]!;
		s.run(120);
		expect(s.h.pages[0]!.run === run, 'the very run it had').toBe(true);
		s.close();
		s.run(120);
		expect(s.h.pages[0]!.client.entries).toBe(2);
		expect(s.h.pages[0]!.client.drift!.cuts).toBe(0);
	});

	/** Hands on the stick: at rest they are no input either (#3216). */
	const steering = (t: number) =>
		record(t, { intent: { pitch: 0, yaw: 0.2, roll: 0, throttle: 0.5, boost: false } });

	/** The first page in its menu from tick `FROM`, every control worked; the second playing on. */
	function menuIdle() {
		const h = createSharedRoom({
			pipe: DELAY,
			room,
			script: (i, t) => (i === 0 ? (t >= FROM ? busy(t) : easy(t)) : steering(t))
		});
		const { client, mp } = h.pages[0]!;
		while (h.pages[0]!.heard.length < FROM) h.run(1);
		h.letGo(0);
		client.away(true);
		return { h, mp, run: h.run, close: () => client.away(false) };
	}
});
