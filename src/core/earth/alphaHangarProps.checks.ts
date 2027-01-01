// The solid props of a town as it is dressed (#4362): for what must keep out of the hangar.
import type { CitySim } from '../city/simCity';

export const natureBoxes = ({ dressing }: Pick<CitySim, 'dressing'>) =>
	dressing.filter((p) => p.y < 1);
