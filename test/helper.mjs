import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function fakeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'team-test-'));
  const put = (p, s) => { const f = path.join(home, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); return f; };
  return { home, put, done: () => fs.rmSync(home, { recursive: true, force: true }) };
}
