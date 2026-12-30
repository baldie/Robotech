/** Parts for the timings' tests (#3864). */
import type { Freeze, Load, Stretch, TimingsPart } from './part';

export const stretch = (over: Partial<Stretch> = {}): Stretch => ({
	clock: 12,
	seconds: 30,
	frames: 1790,
	p5: 16.6,
	p50: 16.7,
	p95: 17.1,
	p99: 33.4,
	worst: 84,
	missed: 9,
	slowRun: 2,
	dropped: 7,
	cpu: 7.4,
	step: 2.1,
	render: 5.3,
	gpu: 'unknown',
	place: 'earth',
	bodies: ['cyclone', 'foot'],
	wave: 9,
	players: 1,
	near: { scout: 16, soldier: 1 },
	shown: 11,
	drawn: '824x1830',
	fell: 38,
	supply: { seed: 4021, draw: 2 },
	...over
});

export const load = (over: Partial<Load> = {}): Load => ({
	from: 'title',
	place: 'earth',
	ms: 6200,
	...over
});

export const freeze = (over: Partial<Freeze> = {}): Freeze => ({
	ms: 84,
	clock: 31.5,
	after: ['ruins', 'scouts'],
	place: 'earth',
	body: 'cyclone',
	wave: 9,
	players: 1,
	near: { scout: 16 },
	shown: 11,
	since: 42,
	supply: { seed: 4021, draw: 2 },
	...over
});

export const part = (over: Partial<TimingsPart> = {}): TimingsPart => ({
	v: 1,
	id: '0123456789ab',
	part: 0,
	day: '2026-12-30',
	build: '4a1b2c3',
	device: 'phone',
	browser: 'Chrome 143 on Android',
	chip: 'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)',
	screen: '412x915 at 2.63',
	seed: null,
	firstFrame: 2140,
	loads: [load()],
	options: ['cityseed=5', 'mpserver=hidden'],
	stretches: [stretch()],
	freezes: [freeze()],
	...over
});
