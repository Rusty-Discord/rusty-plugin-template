// Builds Rusty script plugins: plugins/<name>/src/index.(ts|tsx|js) bundled to dist/<name>.js, opened by
// the `// @` lines written from plugins/<name>/manifest.ts, and dist/index.json (also dist/external.json)
// listing every built plugin with its SHA-256 in Rusty's repository format.
//
// usage: node build.mjs [name...]           build all plugins, or the named ones
//        node build.mjs --reload <name>     build one and hot-reload it through Rusty's debug shell
//                                           (Developer Mode on, then `adb forward tcp:4242 tcp:4242`)
//        node build.mjs --logs              print Rusty's console from the debug shell
//
// Kept in step with web/tools/bundle-plugins.ts (banner) and crates/runtime/src/scan.rs (scanner) in
// https://github.com/Rusty-Discord/Rusty.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as esbuild from 'esbuild';

const root = import.meta.dirname;
const pluginsDir = join(root, 'plugins');
const dist = join(root, 'dist');
const shell = process.env.RUSTY_SHELL ?? 'http://127.0.0.1:4242';

const PERMISSIONS = ['gateway', 'rewrite', 'discord', 'discord-read', 'discord-write', 'http', 'messages', 'hooks', 'native'];
const PLATFORMS = /^(mobile|desktop|android|ios|windows|linux|macos)(-(x86|arm|i686|x86_64|armv7|arm64|aarch64))?$/;
const NAME = /^[A-Za-z0-9_-]{1,64}$/;
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

// crates/runtime/src/scan.rs: text only code going after credentials has a reason to hold.
const DANGER = [
  ['discord.com/api/webhooks/', 'sends data to a Discord webhook'],
  ['discordapp.com/api/webhooks/', 'sends data to a Discord webhook'],
  ['getToken', "reads the user's token"],
  ['webpackChunkdiscord_app', "reaches into Discord's web client for its token"],
  ['localStorage.token', "reads the user's token"],
  ['"authorization"', 'reads or sets the authorization header'],
  ["'authorization'", 'reads or sets the authorization header'],
  ['Local Storage/leveldb', "reads Discord's stored login"],
  ['api.ipify.org', "looks up the user's IP address"],
];
const CAUTION = [
  ['eval(', 'runs code built at runtime (eval)'],
  ['new Function(', 'runs code built at runtime (new Function)'],
  ['atob(', 'decodes hidden text (atob)'],
  ['String.fromCharCode(', 'builds text from character codes'],
  ['/users/@me', "reads the user's own account"],
  ['pastebin.com', 'talks to a paste site'],
];
const tokenShaped = (text) =>
  text.split(/[^A-Za-z0-9_.-]/).some((candidate) => {
    const parts = candidate.split('.');
    return (
      parts.length === 3 &&
      parts[0].length >= 23 && parts[0].length <= 28 && /^[MNO]/.test(parts[0]) &&
      parts[1].length === 6 && parts[2].length >= 27 &&
      parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))
    );
  });

/** What Rusty's install-time scanner would say about `text`. */
export function scan(text) {
  const danger = DANGER.filter(([needle]) => text.includes(needle)).map(([, what]) => what);
  if (tokenShaped(text)) danger.push('carries something shaped like a Discord token');
  const caution = CAUTION.filter(([needle]) => text.includes(needle)).map(([, what]) => what);
  const escapes = text.split('\\x').length - 1;
  if (escapes > 200 && escapes * 20 > text.length / 10) caution.push('looks deliberately hidden');
  return { danger: [...new Set(danger)], caution: [...new Set(caution)] };
}

/** Every plugin folder: one with manifest.ts and an entry. */
export function discover(dir = pluginsDir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(dir, name, 'manifest.ts')))
    .sort();
}

function entryOf(dir, name) {
  for (const file of ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx']) {
    if (existsSync(join(dir, name, file))) return join(dir, name, file);
  }
  throw new Error(`${name}: no src/index.ts`);
}

/** The manifest's default export, compiled with esbuild so plain Node can read the TypeScript. */
export async function loadManifest(dir, name) {
  const out = await esbuild.build({
    entryPoints: [join(dir, name, 'manifest.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  const code = out.outputFiles[0].text;
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}

/** Problems with a manifest, as messages. */
export function checkManifest(name, manifest) {
  const errors = [];
  if (!NAME.test(name)) errors.push(`folder name must be letters, digits, - and _ (at most 64)`);
  if (typeof manifest !== 'object' || manifest === null) return [...errors, 'manifest.ts has no default export'];
  for (const field of ['description', 'version', 'author']) {
    if (typeof manifest[field] !== 'string' || manifest[field].trim() === '') errors.push(`${field} is required`);
    else if (/[\r\n]/.test(manifest[field])) errors.push(`${field} must be one line`);
  }
  if (typeof manifest.version === 'string' && !VERSION.test(manifest.version)) {
    errors.push(`version ${manifest.version} is not MAJOR.MINOR.PATCH`);
  }
  for (const permission of manifest.permissions ?? []) {
    if (!PERMISSIONS.includes(permission)) errors.push(`unknown permission ${permission}`);
  }
  for (const platform of [manifest.platform ?? []].flat()) {
    if (!PLATFORMS.test(platform)) errors.push(`unknown platform ${platform}`);
  }
  if (manifest.enabled !== undefined && manifest.enabled !== false) errors.push('enabled may only be false');
  if (manifest.warning !== undefined && /[\r\n]/.test(manifest.warning)) errors.push('warning must be one line');
  if (manifest.type !== undefined && manifest.type !== 'theme') errors.push('type may only be "theme"');
  return errors;
}

// web/tools/bundle-plugins.ts in Rusty: the `// @` lines the runtime reads.
const banner = (manifest) => {
  const { permissions = [] } = manifest;
  return [
    `// @description ${manifest.description}`,
    `// @version ${manifest.version}`,
    `// @author ${manifest.author}`,
    manifest.platform !== undefined && `// @platform ${[manifest.platform].flat().join(',')}`,
    manifest.enabled === false && '// @enabled false',
    manifest.warning && `// @warning ${manifest.warning}`,
    manifest.minSunbird && `// @min-sunbird ${manifest.minSunbird}`,
    permissions.length > 0 && `// @permissions ${permissions.join(' ')}`,
  ]
    .filter(Boolean)
    .join('\n');
};

/** Bundles one plugin into `out`, returning its index entry. Throws on any problem. */
export async function buildOne(dir, name, out) {
  const manifest = await loadManifest(dir, name);
  const errors = checkManifest(name, manifest);
  if (errors.length > 0) throw new Error(`${name}: ${errors.join('; ')}`);
  const result = await esbuild.build({
    entryPoints: [entryOf(dir, name)],
    bundle: true,
    format: 'iife',
    target: 'es2023',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    jsxFactory: 'phoenix.ui.h',
    jsxFragment: 'phoenix.ui.Fragment',
    banner: { js: banner(manifest) },
    write: false,
    logLevel: 'warning',
  });
  const bytes = Buffer.from(result.outputFiles[0].contents);
  const findings = scan(bytes.toString('utf8'));
  if (findings.danger.length > 0) {
    throw new Error(`${name}: Rusty's scanner would block it: ${findings.danger.join('; ')}`);
  }
  for (const what of findings.caution) console.warn(`${name}: the scanner notes it ${what}`);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${name}.js`), bytes);
  return {
    name,
    description: manifest.description,
    author: manifest.author,
    ...(manifest.contributors?.length ? { contributors: manifest.contributors } : {}),
    version: manifest.version,
    url: `${name}.js`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    ...(manifest.platform !== undefined ? { platform: manifest.platform } : {}),
    ...(manifest.warning ? { warning: manifest.warning } : {}),
    ...(manifest.type ? { type: manifest.type } : {}),
  };
}

/** Builds `names` (all when empty) and writes index.json and external.json beside them. */
export async function buildAll(names = [], dir = pluginsDir, out = dist) {
  const all = discover(dir);
  const missing = names.filter((name) => !all.includes(name));
  if (missing.length > 0) throw new Error(`no plugins/${missing.join(', plugins/')} with a manifest.ts`);
  const picked = names.length > 0 ? names : all;
  const listed = [];
  const failed = [];
  for (const name of picked) {
    try {
      listed.push(await buildOne(dir, name, out));
      console.log(`built ${name}`);
    } catch (err) {
      failed.push(err.message);
    }
  }
  if (failed.length > 0) throw new Error(failed.join('\n'));
  const index = `${JSON.stringify(listed, null, 2)}\n`;
  writeFileSync(join(out, 'index.json'), index);
  writeFileSync(join(out, 'external.json'), index);
  return listed;
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--logs') {
    const res = await fetch(`${shell}/logs`);
    console.log(await res.text());
    return;
  }
  if (args[0] === '--reload') {
    const name = args[1];
    if (!name) throw new Error('usage: node build.mjs --reload <name>');
    await buildAll([name]);
    const res = await fetch(`${shell}/plugins/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'content-type': 'text/javascript; charset=utf-8' },
      body: readFileSync(join(dist, `${name}.js`)),
    });
    console.log(`reload ${name}: ${res.status} ${await res.text()}`);
    if (!res.ok) process.exitCode = 1;
    return;
  }
  await buildAll(args);
}

if (import.meta.filename === process.argv[1] || process.argv[1]?.endsWith('build.mjs')) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
