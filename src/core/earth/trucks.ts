/**
 * The trucks of the Earth town (#2903; the design is #2746): a typed stub.
 */
import type { Prop, Rect, Street } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { Garage } from './garage';
import type { Mound } from './land';

export const TRUCK = {
	count: 3,
	wide: 2.4,
	long: 6.6,
	cab: 1.9,
	cabTall: 2.4,
	tall: 3.2,
	bed: 1,
	pole: { tall: 16, half: 0.12, off: 0.7, in: 0.5 },
	back: 0.5,
	apron: 8,
	apronWide: 5.2,
	houses: 5,
	things: 1.5,
	lamps: 10,
	start: 25,
	first: 60,
	garages: 2,
	pull: 5,
	pullWide: 1.6,
	pilot: 1.5,
	slow: 1.5,
	gateMs: 900,
	sizes: [10, 14, 18],
	prices: { tank: [6, 9], mines: 3 },
	left: 0.5,
	pair: 2
} as const;

export type TruckTuning = typeof TRUCK;

/** One truck: its middle on plan, the way its tail faces (radians, 0 = +z), and its blue pole's foot. */
export interface Truck {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
	readonly pole: { readonly x: number; readonly z: number };
}

/** The trucks this run: how far down each one's tailgate is, 0 shut, 1 down. */
export interface Trucks {
	readonly gates: readonly number[];
}

export interface TruckTown {
	readonly streets: readonly Street[];
	readonly roads: readonly Rect[];
	readonly houses: readonly Rect[];
	readonly props: readonly Prop[];
	readonly land: readonly Mound[];
	readonly garages: readonly Garage[];
	readonly pavement: number;
	readonly start: { readonly x: number; readonly z: number };
}

const NOWHERE: Rect = { x0: 0, x1: 0, z0: 0, z1: 0 };
export const truckPlan = (_: Truck): Rect => NOWHERE;
export const truckApron = (_: Truck): Rect => NOWHERE;
export const truckTail = (t: Truck, _off: number, _right = 0) => ({ x: t.x, z: t.z });
export const atTruck = (
	_trucks: readonly Truck[] | undefined,
	_x: number,
	_z: number,
	_by = 0
): boolean => false;
export const layTrucks = (_: TruckTown): Truck[] => [];
export const truckBoxes = (_: Truck): { body: Box[]; pole: Box | null } => ({
	body: [],
	pole: null
});
export const shutTrucks = (n: number): Trucks => ({ gates: Array.from({ length: n }, () => 0) });
