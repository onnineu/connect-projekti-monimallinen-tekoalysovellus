/**
 * Julkaisee sovelluksen Cloudflareen. Aja komennolla npm run deploy.
 * Ensimmäisellä kerralla luo satunnaisen APP_SECRETin suoraan Cloudflareen. Sitä ei tulosteta eikä tallenneta muualle.
 * Myöhemmin salaisuus säilyy ennallaan, joten käyttäjien yhteydet eivät katkea.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function deploy(...options) {
  const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', ...options], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
  return { status: result.status ?? 1, output: result.stdout + result.stderr };
}

let { status, output } = deploy();

if (status !== 0 && /required secrets have not been set:\s*APP_SECRET/.test(output)) {
  console.log('Ensimmäinen julkaisu: luodaan APP_SECRET.');
  const folder = mkdtempSync(join(tmpdir(), 'connect-'));
  const file = join(folder, 'secrets.json');
  try {
    writeFileSync(file, JSON.stringify({ APP_SECRET: randomBytes(32).toString('base64url') }), { mode: 0o600 });
    ({ status, output } = deploy('--secrets-file', file));
  } finally {
    rmSync(folder, { recursive: true });
  }
}
console.log(output);
process.exitCode = status;
