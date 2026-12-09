import { describe, expect, it } from 'vitest';
import type { Radar, RadarFrame } from '../../core/onfoot/radar';
import { createRadarHud, pickRadarLook } from './radar';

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
	contacts: [{ id: '1.0', right: 0, ahead: 0.5, level: 1, rim: false, lit: 1 }],
	phase: 0.1,
	blip
});

function fakeRadar(onFoot: RadarFrame, craftBlips: boolean): Radar & { rests: number } {
	return {
		guessed: 0,
		rests: 0,
		foot: () => onFoot,
		craft: () => craftBlips,
		rest() {
			this.rests++;
		}
	};
}

describe('pickRadarLook (#415)', () => {
	it('is the pulse unless the link or Options ask for the sweep or the panel', () => {
		expect(pickRadarLook('')).toBe('pulse');
		expect(pickRadarLook('?radar=sweep')).toBe('sweep');
		expect(pickRadarLook('?radar=PANEL ')).toBe('panel');
		expect(pickRadarLook('?radar=nonsense')).toBe('pulse');
	});
});

describe('the radar HUD (#415)', () => {
	const pilot = { position: { x: 0, y: 0, z: 0 }, yaw: 0 };
	const craft = { x: 0, y: 0, z: 0 };

	it('shows nothing and makes nothing out of the city or with Protoculture off', () => {
		const { doc, appended } = fakeDoc();
		let asked = 0;
		const hud = createRadarHud(doc, 'pulse', () => {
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
		const hud = createRadarHud(doc, 'pulse', () => blips++);
		const kit = { protoculture: {} as never, radar: () => fakeRadar(frame(true), false) };
		hud.frame(kit, pilot, null, 16);
		expect(appended.map((a) => [a.id, a.hidden])).toEqual([['radar', false]]);
		expect(blips).toBe(1);
		expect(data['radar']).toBe('1');
	});

	it('has no scope in the Veritech, only the blip near a hiding building', () => {
		const { doc, appended, data } = fakeDoc();
		let blips = 0;
		const hud = createRadarHud(doc, 'sweep', () => blips++);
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

	it('rests the radar when the Veritech may not blip: the arrival, the ending', () => {
		const { doc } = fakeDoc();
		const radar = fakeRadar(frame(false), true);
		let blips = 0;
		const hud = createRadarHud(doc, 'pulse', () => blips++);
		hud.frame({ protoculture: {} as never, radar: () => radar }, null, null, 16);
		expect(blips).toBe(0);
		expect(radar.rests).toBe(1);
	});
});
