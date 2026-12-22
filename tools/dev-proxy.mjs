import { readFile } from 'node:fs/promises';
import { runDevelopment } from './start-dev.mjs';

// Plain ng serve bypasses the npm launcher. npm start passes the JSON proxy directly.
await runDevelopment({ apiOnly: true });
export default JSON.parse(await readFile(new URL('../proxy.conf.json', import.meta.url), 'utf8'));
