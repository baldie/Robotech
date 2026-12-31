// Down into the saddle (#4263): stub.
export interface Dropped {
	readonly drop: number;
	readonly dropRight: number;
	readonly dropAhead: number;
}

type At = { right: number; ahead: number };
export const createSaddleDrop = (): {
	on: (at: At, up: number, speed: number) => void;
	stop: () => void;
	step: (dt: number) => Dropped | null;
} => ({ on: () => {}, stop: () => {}, step: () => null });
