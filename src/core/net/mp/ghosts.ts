/** The scripted remote seats' poses (#1808): a stub, the test comes first. */
import type { Vec3 } from '../../math';
import type { RemotePlayer } from './client';

export function ghostRemotes(n: number, _around: Vec3, _tick: number): RemotePlayer[] {
	const pose = {
		tick: 0,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		x: 0,
		y: 0,
		z: 0,
		qx: 0,
		qy: 0,
		qz: 0,
		qw: 0
	} as const;
	return Array.from({ length: n }, () => ({ id: 0, name: '', colour: '#000000', pose }));
}
