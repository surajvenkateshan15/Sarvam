// `node scripts/emu.mjs` starts the local Firestore + Auth emulators (needs Java 25+; picks up an Adoptium JDK if the default java is older).
// `node scripts/emu.mjs test` runs the security-rule tests against a throwaway emulator.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const env = { ...process.env };
const base = 'C:\\Program Files\\Eclipse Adoptium';
if (process.platform === 'win32' && existsSync(base)) {
  const jdk = readdirSync(base).filter((d) => /^jdk-(2[5-9]|[3-9]\d)/.test(d)).sort().pop();
  if (jdk) { env.JAVA_HOME = join(base, jdk); env.PATH = join(base, jdk, 'bin') + ';' + env.PATH; }
}
const args = process.argv[2] === 'test'
  ? ['firebase', 'emulators:exec', '--only', 'firestore', '--project', 'demo-sarvam', '"node --test tests/rules.test.mjs"']
  : ['firebase', 'emulators:start', '--only', 'firestore,auth', '--project', 'demo-sarvam'];
spawn('npx', args, { stdio: 'inherit', env, shell: true }).on('exit', (c) => process.exit(c ?? 0));
