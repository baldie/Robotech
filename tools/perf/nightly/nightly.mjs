// What the 4:00 AM task runs (#3865): plain node, so hidden.vbs can start it
// with node.exe and one file, as it starts `npm run latest`. It only hands over
// to run.ts through tsx.
import { register } from 'tsx/esm/api';

register();
await import('./run.ts');
