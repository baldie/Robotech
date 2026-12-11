import { describe, expect, it } from 'vitest';
import type { Radar, RadarFrame } from '../../core/onfoot/radar';
import { FOE_LOOK, LOOT_KINDS, LOOT_LOOK, SPARE_LOOK, STEREO_LOOK } from '../../core/onfoot/loot';
import { createRadarHud, drawRadar } from './radar';

/** Just enough of a document for the HUD: a canvas it cannot draw on. */
function fakeDoc() {
	const appended: { id: string; hidden: boolean }[] = [];
	const doc = {
		body: {
			dataset: {} as Record<string, string>,
			appendChild: (el: { id: string; hidden: boolean }) => appended.push(el)
		},
		documentElement: {},
		defaultView: null,
		createElement: () => ({
			id: '',
			hidden: false,
			dataset: {},
			clientWidth: 120,
			width: 0,
			height: 0,
			setAttribute() {},
			getContext: () => null
		})
	};
	return { doc: doc as unknown as Document, appended, data: doc.body.dataset };
}

const frame = (blip: boolean): RadarFrame => ({
	contacts: [
		{
			id: '1.0',
			right: 0,
			ahead: 0.5,
			level: 1,
			rim: false,
			lit: 1,
			kind: 'protoculture',
			held: false
		}
	],
	phase: 0.1,
	blip
});

function fakeRadar(
	onFoot: RadarFrame,
	craftBlips: boolean
): Radar & { rests: number; foes: unknown[] } {
	return {
		guessed: 0,
		rests: 0,
		foes: [],
		foot(_at, _yaw, _dt, foes) {
			this.foes.push(foes);
			return onFoot;
		},
		craft: () => craftBlips,
		rest() {
			this.rests++;
		}
	};
}

describe('the radar HUD (#415)', () => {
	const pilot = { position: { x: 0, y: 0, z: 0 }, yaw: 0 };
	const craft = { x: 0, y: 0, z: 0 };

	it('shows nothing and makes nothing out of the city or with Protoculture off', () => {
		const { doc, appended } = fakeDoc();
		let asked = 0;
		const hud = createRadarHud(doc, () => {
			throw new Error('no blip');
		});
		hud.frame(null, pilot, null, 16);
		hud.frame(
			{
				protoculture: null,
				radar: () => {
					asked++;
					return null;
				}
			},
			pilot,
			null,
			16
		);
		expect(appended).toHaveLength(0);
		expect(asked).toBe(0);
	});

	it('draws the scope on foot and blips with its pings', () => {
		const { doc, appended, data } = fakeDoc();
		let blips = 0;
		const hud = createRadarHud(doc, () => blips++);
		const kit = { protoculture: {} as never, radar: () => fakeRadar(frame(true), false) };
		hud.frame(kit, pilot, null, 16);
		expect(appended.map((a) => [a.id, a.hidden])).toEqual([['radar', false]]);
		expect(blips).toBe(1);
		expect(data['radar']).toBe('1');
	});

	it('has no scope in the Veritech, only the blip near a hiding building', () => {
		const { doc, appended, data } = fakeDoc();
		let blips = 0;
		const hud = createRadarHud(doc, () => blips++);
		const kit = { protoculture: {} as never, radar: () => fakeRadar(frame(false), true) };
		hud.frame(kit, null, craft, 16);
		expect(appended).toHaveLength(0);
		expect(blips).toBe(1);
		expect(data['radar']).toBe('off');
		// Out on foot and back in: the scope shows, then hides.
		hud.frame(kit, pilot, null, 16);
		expect(appended[0]!.hidden).toBe(false);
		hud.frame(kit, null, craft, 16);
		expect(appended[0]!.hidden).toBe(true);
	});

	it('hands the foes to the scope on foot, and says how many it shows (#654)', () => {
		const { doc, data } = fakeDoc();
		const foe = {
			id: 'foe.0',
			right: 0,
			ahead: 0.3,
			level: 0 as const,
			rim: false,
			lit: 1,
			kind: 'foe' as const,
			held: false
		};
		const radar = fakeRadar({ ...frame(false), contacts: [...frame(false).contacts, foe] }, false);
		const hud = createRadarHud(doc, () => {});
		const foes = [{ x: 1, y: 13, z: 2 }];
		hud.frame({ protoculture: {} as never, radar: () => radar }, pilot, null, 16, foes);
		expect(radar.foes).toEqual([foes]);
		expect(data['radarFoes']).toBe('1');
	});

	it('rests the radar when the Veritech may not blip: the arrival, the ending', () => {
		const { doc } = fakeDoc();
		const radar = fakeRadar(frame(false), true);
		let blips = 0;
		const hud = createRadarHud(doc, () => blips++);
		hud.frame({ protoculture: {} as never, radar: () => radar }, null, null, 16);
		expect(blips).toBe(0);
		expect(radar.rests).toBe(1);
	});
});

/** A 2D context that records the colours filled and stroked, and draws nothing. */
function recorder() {
	const used = new Set<string>();
	const g = new Proxy(
		{},
		{
			get: (_, key) => (key === 'used' ? used : () => {}),
			set: (_, key, v) => {
				if (key === 'fillStyle' || key === 'strokeStyle') used.add(String(v));
				return true;
			}
		}
	);
	return { g: g as CanvasRenderingContext2D, used };
}

describe('every pickup on the scope (#556)', () => {
	const p = {
		phos: '#8dffa8',
		phosDim: '#6fe08c',
		amber: '#ffb43c',
		frame: '#2fbf5a',
		frameDim: '#1d6b36',
		fill: '#04150b',
		ink: '#000'
	};
	const contacts = LOOT_KINDS.flatMap((kind, i) => [
		{
			id: `${kind}`,
			right: 0.1 * i,
			ahead: 0.2,
			level: 0 as const,
			rim: false,
			lit: 1,
			kind,
			held: false
		},
		{
			id: `${kind}.up`,
			right: -0.1 * i,
			ahead: 0.4,
			level: 1 as const,
			rim: false,
			lit: 0.5,
			kind,
			held: false
		},
		{
			id: `${kind}.rim`,
			right: 0,
			ahead: 1,
			level: 0 as const,
			rim: true,
			lit: 0,
			kind,
			held: false
		}
	]);

	it('draws each kind in its own colour', () => {
		const { g, used } = recorder();
		drawRadar(g, 120, { contacts, phase: 0.2, blip: false }, p);
		for (const k of LOOT_KINDS) expect(used, k).toContain(LOOT_LOOK[k].colour);
	});

	it('draws them all amber with the colours off', () => {
		const { g, used } = recorder();
		drawRadar(g, 120, { contacts, phase: 0.2, blip: false }, p, false);
		for (const k of LOOT_KINDS)
			if (LOOT_LOOK[k].colour !== p.amber) expect(used, k).not.toContain(LOOT_LOOK[k].colour);
	});
});

describe('the enemy on the scope (#654)', () => {
	const p = {
		phos: '#8dffa8',
		phosDim: '#6fe08c',
		amber: '#ffb43c',
		frame: '#2fbf5a',
		frameDim: '#1d6b36',
		fill: '#04150b',
		ink: '#000'
	};
	const foes = [
		{
			id: 'foe.0',
			right: 0.2,
			ahead: 0.3,
			level: 0 as const,
			rim: false,
			lit: 1,
			kind: 'foe' as const,
			held: false
		},
		{
			id: 'foe.1',
			right: 0,
			ahead: 1,
			level: 0 as const,
			rim: true,
			lit: 0,
			kind: 'foe' as const,
			held: false
		}
	];

	it('draws a foe in its threat colour, apart from every pickup', () => {
		const { g, used } = recorder();
		drawRadar(g, 120, { contacts: foes, phase: 0.2, blip: false }, p);
		expect(used).toContain(FOE_LOOK.colour);
		for (const k of LOOT_KINDS) expect(LOOT_LOOK[k].colour).not.toBe(FOE_LOOK.colour);
	});

	it('keeps the foe its colour with the pickups all amber', () => {
		const { g, used } = recorder();
		drawRadar(g, 120, { contacts: foes, phase: 0.2, blip: false }, p, false);
		expect(used).toContain(FOE_LOOK.colour);
	});

	const spare = (rim: boolean) => ({
		id: 'spare',
		right: rim ? 1 : 0.3,
		ahead: 0,
		level: 0 as const,
		rim,
		lit: 0,
		kind: 'spare' as const,
		held: true
	});

	it('draws the spare Veritech (#676) in its own colour, on the scope and on its edge', () => {
		for (const rim of [false, true]) {
			const { g, used } = recorder();
			drawRadar(g, 120, { contacts: [spare(rim)], phase: 0.2, blip: false }, p);
			expect(used, rim ? 'rim' : 'scope').toContain(SPARE_LOOK.colour);
		}
	});

	it('keeps the spare its colour with the pickups all amber', () => {
		const { g, used } = recorder();
		drawRadar(g, 120, { contacts: [spare(true)], phase: 0.2, blip: false }, p, false);
		expect(used).toContain(SPARE_LOOK.colour);
	});

	const steady = (kind: 'cassette' | 'stereo', rim: boolean) => ({
		id: kind,
		right: rim ? 1 : 0.3,
		ahead: 0,
		level: 0 as const,
		rim,
		lit: 1,
		kind,
		held: true
	});

	it('draws the disc and the stereo (#690) in the tape’s pink, on the scope and held on its edge, with the colours off too', () => {
		for (const kinds of [true, false])
			for (const rim of [false, true]) {
				const { g, used } = recorder();
				drawRadar(
					g,
					120,
					{ contacts: [steady('cassette', rim), steady('stereo', rim)], phase: 0.2, blip: false },
					p,
					kinds
				);
				expect(used, `${rim ? 'rim' : 'scope'} ${kinds}`).toContain(STEREO_LOOK.colour);
			}
	});
});
