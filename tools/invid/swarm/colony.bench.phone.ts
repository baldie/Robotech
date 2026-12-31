/** What ./colony.bench --phone puts on a page (#4066): the scenes and the poses, and nothing of Node's. */
import { removeCdnDependencies } from '../../../src/render/decoders';
export { timePage } from './colony.bench.page';
export { timeScene } from './colony.bench.scene';

// The decoders the game has, off the same place.
removeCdnDependencies();
