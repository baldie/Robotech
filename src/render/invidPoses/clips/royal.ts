// The Royal Command Battloids' poses for the viewer (#4054, ../poseTape): the pink one,
// the green and the black (#4359), which move alike.
import { HUES, ROYAL, type RoyalHue, type RoyalMind } from '../../../core/earth/royal';
import type { Scout } from '../../../core/earth/scout';
import type { Vec3 } from '../../../core/math';
import { noticeClips } from './minded';
import { before, aware, left, part, type PoseCaste } from '../poseTape';

const LEAD = 700;
const OFF = ROYAL.off.watches;
const EASE: Omit<RoyalMind, 'hue'> = {
	phase: 'air',
	ms: 0,
	upMs: 0,
	v: { x: 0, y: 0, z: 0 },
	lean: 0,
	goal: null,
	chose: null,
	roused: null,
	point: null,
	act: null,
	rest: { point: 0, gun: 0, pods: 0 },
	saw: null,
	spentMs: null,
	wise: false,
	looked: [],
	place: null,
	breaksMs: 0,
	broke: 0,
	shots: 0
};
const flying = (s: Scout): Scout => ({
	...s,
	flight: { phase: 'air', ms: 0, to: { x: s.position.x, z: s.position.z }, vy: 0, legs: 0 }
});
const mind = (s: Scout, more: Partial<RoyalMind>): Scout => ({
	...s,
	royal: { ...s.royal!, ...more }
});
/** In the air, somebody in its sight. */
const sees = (s: Scout) => aware(flying(s), 'spotted', before(s, OFF), true);
const hangs = () => ROYAL.high.watches;
const onGround = (at: Vec3): Vec3 => ({ ...at, y: at.y - ROYAL.high.watches });

const { raiseMs } = ROYAL.point;
const { afterMs } = ROYAL.gun;
const { openMs, everyMs, shutMs } = ROYAL.missiles;
const { from, speed, kneesMs } = ROYAL.land;
const DROPS_MS = (from / speed) * 1000;
const STOOD_MS = 1600;
const downAt = (ms: number) =>
	ms < LEAD ? from : Math.max(0, from - (speed * (ms - LEAD)) / 1000);

const casteOf = (hue: RoyalHue, word: string, label: string): PoseCaste => {
	const { health, missiles, warnMs } = HUES[hue];
	const podsMs = openMs + missiles * everyMs + shutMs;
	return {
		word,
		label,
		high: ROYAL.size.y,
		apart: 10,
		make: (s) => ({
			...s,
			kind: 'royalCommand',
			health: { max: health, left: health },
			royal: { ...EASE, hue }
		}),
		clips: [
			{
				word: 'patrol',
				label: 'on its rounds in the air',
				ms: 3600,
				high: () => 6,
				speed: () => ROYAL.speed.watches,
				put: (s, ms) => mind(flying(s), { lean: Math.min(0.5, ms / 1600) })
			},
			{
				word: 'watch',
				label: 'has somebody in sight, and waits',
				ms: 5200,
				high: hangs,
				put: (s, ms) => (ms < LEAD ? flying(s) : sees(s))
			},
			{
				word: 'point',
				label: 'arm up: the call, then points',
				ms: LEAD + raiseMs + 2200,
				high: hangs,
				put(s, ms) {
					const now = part(ms, [
						['lead', LEAD],
						['raise', raiseMs],
						['hold', 1400],
						['done', 800]
					]);
					if (now.name === 'lead' || now.name === 'done') return flying(s);
					return mind(sees(s), { point: { phase: now.name, ms: now.ms, at: before(s, OFF) } });
				},
				quarry: (s) => before(s, OFF)
			},
			{
				word: 'windup',
				label: 'its big gun warns, and fires',
				ms: LEAD + warnMs + afterMs + 700,
				high: hangs,
				put(s, ms) {
					const into = ms - LEAD;
					if (into < 0 || into > warnMs + afterMs) return sees(s);
					const fired = into >= warnMs ? ({ fired: true } as const) : {};
					return mind(sees(s), {
						roused: { ms, quietMs: 0 },
						act: { kind: 'gun', ms: into, at: before(s, OFF, 1.1), ...fired }
					});
				},
				quarry: (s) => before(s, OFF)
			},
			{
				word: 'pods',
				label: 'bows, and opens its pods',
				ms: LEAD + podsMs + 700,
				high: hangs,
				put(s, ms) {
					const into = ms - LEAD;
					if (into < 0 || into > podsMs) return sees(s);
					const gone = Math.min(missiles, Math.max(0, Math.floor((into - openMs) / everyMs) + 1));
					return mind(sees(s), {
						roused: { ms, quietMs: 0 },
						act: { kind: 'pods', ms: into, gone }
					});
				}
			},
			{
				word: 'guard',
				label: 'puts its shields up',
				ms: 2600,
				high: hangs,
				put: (s, ms) =>
					ms < LEAD || ms > 1800
						? sees(s)
						: mind(sees(s), {
								roused: { ms, quietMs: 0 },
								act: { kind: 'guard', ms: ms - LEAD, idleMs: 0 }
							})
			},
			{
				word: 'land',
				label: 'lands, stands, and leaves the ground',
				ms: LEAD + DROPS_MS + STOOD_MS + kneesMs + 900,
				high: (ms) => downAt(ms) + Math.max(0, ms - LEAD - DROPS_MS - STOOD_MS - kneesMs) * 0.004,
				put(s, ms) {
					const now = part(ms, [
						['air', LEAD],
						['lands', DROPS_MS],
						['ground', STOOD_MS],
						['lifts', kneesMs],
						['up', 900]
					]);
					if (now.name === 'ground' || now.name === 'lifts')
						return mind(s, { phase: now.name, ms: now.ms });
					return mind(flying(s), { phase: now.name === 'up' ? 'air' : now.name, ms: now.ms });
				}
			},
			{
				word: 'flinch',
				label: 'is hit',
				ms: 1700,
				high: hangs,
				put: (s, ms) => (ms < LEAD ? flying(s) : left(flying(s), 5 / 6))
			},
			{
				word: 'down',
				label: 'is brought down',
				ms: 3600,
				put: (s, ms) => mind(ms < LEAD ? s : left(s, 0), { phase: 'ground', ms: 1000 + ms })
			},
			{
				word: 'orders',
				label: 'calls, arm up, then points at them',
				ms: LEAD + raiseMs + 2200,
				high: hangs,
				minds: true,
				put(s, ms) {
					const now = part(ms, [
						['lead', LEAD],
						['raise', raiseMs],
						['hold', 1400],
						['done', 800]
					]);
					if (now.name === 'lead' || now.name === 'done') return flying(s);
					return mind(sees(s), {
						point: { phase: now.name, ms: now.ms, at: onGround(before(s, OFF)) }
					});
				},
				quarry: (s) => onGround(before(s, OFF))
			},
			...noticeClips(flying).map((clip) => ({ ...clip, high: hangs }))
		]
	};
};

export const ROYAL_CASTES: readonly PoseCaste[] = [
	casteOf('pink', 'royal', 'Royal, pink'),
	casteOf('green', 'royalgreen', 'Royal, green'),
	casteOf('black', 'royalblack', 'Royal, black')
];
