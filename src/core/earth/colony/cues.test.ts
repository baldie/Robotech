import { describe, expect, it } from 'vitest';
import { createHealth } from '../../combat/damage';
import type { Scout } from '../scout';
import type { Attention, Focus } from './attention';
import { cuesOf } from './cues';

const T = 1000;
const focus: Focus = {
	...{ family: 'seen', where: { kind: 'way', sector: 4 }, salience: 0.5, novel: 1 },
	...{ onset: T, since: T, last: T, asked: 1, tried: [] }
};
const invid = (attention?: Attention, more: object = {}) =>
	({
		id: 1,
		position: { x: 3, y: 0, z: 4 },
		health: createHealth('grunt'),
		alert: { state: 'unaware' },
		claw: null,
		...(attention ? { attention } : {}),
		...more
	}) as unknown as Scout;
const said = (was: Scout, now: Scout, tick = T) => cuesOf([was], [now], tick).map((c) => c.what);
const minding = (more: Partial<Focus> = {}) => invid({ known: [], focus: { ...focus, ...more } });
const ended = (how: 'done' | 'forgotten', at = T) => invid({ known: [], ended: { how, at } });

describe('what an Invid shows of its mind, as it changes (#4064)', () => {
	it('says it looks, once, from where it is, and not where the thing is', () => {
		const [cue, ...rest] = cuesOf([invid()], [minding()], T);
		expect(rest).toEqual([]);
		expect(cue).toEqual({
			...{ id: 1, kind: 'scout', what: 'curious', at: { x: 3, y: 0, z: 4 }, novel: 1 }
		});
		expect(said(minding(), minding(), T + 1)).toEqual([]);
	});

	it('starts at something strong, then looks', () => {
		const strong = minding({ salience: 0.9 });
		expect(said(invid(), strong)).toEqual(['startle']);
		expect(said(strong, strong, T + 30)).toEqual(['curious']);
	});

	it('is at a loss, or through, by how it ended, and says no more once it is over that', () => {
		expect(said(minding(), ended('forgotten'))).toEqual(['lost']);
		expect(said(minding(), ended('done'))).toEqual(['settle']);
		expect(said(ended('forgotten'), ended('forgotten'), T + 60)).toEqual([]);
	});

	it('is silent where the older paths have it: after somebody, under orders, or down', () => {
		const a = minding().attention;
		const after = invid(a, { alert: { state: 'spotted' } });
		expect(said(minding(), after)).toEqual([]);
		expect(said(invid(), invid(a, { told: {} }))).toEqual([]);
		expect(said(after, invid())).toEqual([]);
	});

	it('makes nothing of one that was not there before, or that came under another id', () => {
		expect(cuesOf([], [minding()], T)).toEqual([]);
		expect(cuesOf([invid(undefined, { id: 2 })], [minding()], T)).toEqual([]);
	});
});
