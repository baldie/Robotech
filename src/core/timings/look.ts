/**
 * What is being played, from the run (#3864): the look a stretch of timings is
 * filed under. It counts and names kinds; it takes nothing that says who else
 * is in the world.
 */
import { allFoes } from '../body/foes';
import { leadAlive } from '../guide/lead';
import type { Vec3 } from '../math';
import type { Run } from '../run';
import { TIMINGS, type Body, type Kind, type Place, type PlayLook } from './part';

export function lookAt(
	run: Run,
	place: Place,
	players: number,
	onScreen: (at: Vec3) => boolean = () => false
): PlayLook {
	const me = (run.foot ?? run.craft).position;
	let shown = 0;
	const near: Partial<Record<Kind, number>> = {};
	const count = (at: Vec3, kind: Kind) => {
		if (Math.hypot(at.x - me.x, at.y - me.y, at.z - me.z) > TIMINGS.nearM) return;
		near[kind] = (near[kind] ?? 0) + 1;
		if (onScreen(at)) shown++;
	};
	for (const foe of allFoes(run))
		if (leadAlive(foe)) count(foe.position, foe.look ?? foe.role ?? 'intruder');
	for (const s of run.scouts ?? []) if (s.health.left > 0) count(s.position, s.kind ?? 'scout');
	return {
		place,
		body: bodyOf(run),
		wave: run.waves ? run.waves.index + 1 : null,
		players,
		near,
		shown
	};
}

function bodyOf(run: Run): Body {
	if (!run.foot) return run.mode?.form ?? 'fighter';
	if (!run.drive) return 'foot';
	return run.drive.cls === 'cyclone' ? 'cyclone' : 'car';
}
