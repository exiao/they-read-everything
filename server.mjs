#!/usr/bin/env node
// node server.mjs [--sample] [--data <home folder with the chats>] [--days 30] [--port 4173] [--no-open]
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { createGame } from './server/game.mjs';
import { killAll } from './server/engines.mjs';

const { values: o } = parseArgs({ options: { sample: { type: 'boolean' }, data: { type: 'string' }, days: { type: 'string', default: '30' }, port: { type: 'string', default: '4747' }, 'made-port': { type: 'string', default: '0' }, 'public-host': { type: 'string' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
if (o.help) {
  console.log('node server.mjs\n  --sample       a made-up month instead of your own chats\n  --data <dir>   read the chats in another home folder\n  --days 30      how far back to read\n  --port 4747\n  --made-port 0  fixed port for sealed made pages\n  --public-host  optional private hostname (e.g. Tailscale)\n  --no-open      do not open the browser');
  process.exit(0);
}
const show = (url) => { if (o['no-open']) return; const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]]; spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); };
const game = await createGame({ sample: o.sample, dataHome: o.data, days: Math.min(365, Math.max(1, parseInt(o.days, 10) || 30)), port: parseInt(o.port, 10) || 0, madePort: parseInt(o['made-port'], 10) || 0, publicHost: o['public-host'] || process.env.TEAM_PUBLIC_HOST || null }).catch((e) => {
  if (e.code !== 'open') throw e;
  console.log(`The team is already in:  ${e.url}`); show(e.url); setTimeout(() => process.exit(0), 500); return new Promise(() => {});
});
console.log(`The team is in:  ${game.publicUrl || game.url}\nLocal URL:       ${game.url}\nMade port:       ${game.madePort}\nStop with Ctrl+C.`);
show(game.url);

let closing = false;
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, async () => { if (closing) process.exit(1); closing = true; await Promise.race([game.close(), new Promise((r) => setTimeout(r, 2000))]); process.exit(0); });
process.on('exit', killAll); // nothing it started outlives it
