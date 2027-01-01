// The Alpha Fighter's hangar (#4362) in many towns: alphaHangar.test.ts samples these.
import { expect, it } from 'vitest';
import { checkEnforcer, checkPlace, checkReach } from './alphaHangar.checks';

const seeds = (n: number) => Array.from({ length: n }, (_, k) => k + 1);

it('stands clear, facing a street, in two hundred towns', () => {
	expect(seeds(200).flatMap(checkPlace)).toEqual([]);
}, 120_000);

it('is got to, walls nothing in, and takes an Enforcer, in ten towns', () => {
	expect(seeds(10).flatMap((s) => [...checkReach(s), ...checkEnforcer(s)])).toEqual([]);
}, 240_000);
