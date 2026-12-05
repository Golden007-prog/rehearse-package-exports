import { open } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const own = (obj, key) => Object.hasOwn(obj, key);
const isMap = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const result = (state, detail, target = null) => ({ state, detail, target });
const unknown = message => result('unknown', message);
const missing = message => result('missing', message);
const clean = p => typeof p === 'string' && !!p && !/[\\:*%\u0000-\u001f\u007f?#]/.test(p) &&
  !p.split('/').some(part => !part || part === '.' || part === '..');
const subpath = p => p === '.' || (typeof p === 'string' && p.startsWith('./') && clean(p.slice(2)));
const escapeControls = s => String(s).replace(/[\u0000-\u001f\u007f]/g, '?');

export function snapshot(manifest, pack) {
  if (!isMap(manifest) || typeof manifest.name !== 'string' || !manifest.name || typeof manifest.version !== 'string' || !manifest.version) throw new Error('Each manifest needs a package name and version.');
  if (!Array.isArray(pack) || pack.length !== 1 || !isMap(pack[0]) ||
      pack[0].name !== manifest.name || pack[0].version !== manifest.version || !Array.isArray(pack[0].files)) throw new Error('Supply one npm pack JSON entry matching the manifest name and version.');
  const files = new Set();
  for (const file of pack[0].files) {
    if (!isMap(file) || typeof file.path !== 'string') throw new Error('Invalid pack file entry.');
    const path = file.path.replace(/^\.\//, '');
    if (path.split('/').some(v => v === '..' || v === '.' || !v) || /[\\:\u0000-\u001f\u007f]/.test(path) || files.has(path)) throw new Error('Invalid or duplicate path in the pack inventory.');
    files.add(path);
  }
  if (!files.has('package.json')) throw new Error('The pack inventory must include package.json.');
  return { manifest, files };
}

function checkTarget(files, raw, field, exported = false) {
  if (typeof raw !== 'string' || (exported && !raw.startsWith('./'))) return unknown('Unsupported target in ' + field);
  const path = raw.replace(/^\.\//, '');
  if (!clean(path) || path.split('/').includes('node_modules')) return unknown('Unsupported target path in ' + field);
  return result(files.has(path) ? 'present' : 'missing', field, path);
}

// An undefined result means that no nested condition matched, so the parent may continue.
function conditionTarget(value, mode, depth = 0) {
  if (depth > 32) return { problem: 'Condition map nesting exceeds 32 levels.' };
  if (value === null || typeof value === 'string') return { value };
  if (!isMap(value)) return { problem: 'Array fallbacks or non-string targets need a resolver check.' };
  for (const key of Object.keys(value)) {
    if (key === 'default' || key === 'node' || key === mode || (key === 'import' && mode === 'types')) {
      const picked = conditionTarget(value[key], mode, depth + 1);
      if (picked) return picked;
    } else if (!['import', 'require', 'types'].includes(key)) return { problem: 'Unmodeled condition before a resolved target: ' + key };
  }
}

function checkEntry(s, path, mode) {
  const { manifest: m, files } = s;
  if (m.exports !== undefined && m.exports !== null) {
    let branch = m.exports;
    if (isMap(branch) && Object.keys(branch).some(k => k.startsWith('.'))) {
      if (Object.keys(branch).some(k => !k.startsWith('.'))) return unknown('Mixed subpath and condition keys.');
      if (!own(branch, path)) {
        if (Object.keys(branch).some(k => k.includes('*'))) return unknown('A wildcard export requires resolver verification.');
        return missing('Subpath is absent from exports.');
      }
      branch = branch[path];
    } else if (path !== '.') return missing('Only the root is exported.');
    const picked = conditionTarget(branch, mode);
    if (picked?.problem) return unknown(picked.problem);
    if (!picked || picked.value === null) return missing('No permitted target for this mode.');
    if (mode === 'types' && !/\.d\.(?:ts|cts|mts)$/.test(picked.value)) return unknown('Implicit TypeScript declaration lookup requires a compiler check.');
    return checkTarget(files, picked.value, 'exports ' + path, true);
  }
  if (mode === 'types') {
    if (m.typesVersions !== undefined) return unknown('typesVersions needs a compiler-version check.');
    const pathToTypes = m.types ?? m.typings;
    return path === '.' && pathToTypes ? checkTarget(files, pathToTypes, 'types / typings') : unknown('No explicit declaration entry for this subpath.');
  }
  const raw = path === '.' ? (m.main ?? 'index.js') : path.slice(2);
  const checked = checkTarget(files, raw, path === '.' ? 'legacy main' : 'legacy subpath');
  if (checked.state === 'missing' && (path === '.' || mode === 'require')) return unknown('Legacy extension, directory or index fallback needs a resolver check.');
  return checked;
}

function checkBin(s, name) {
  const bin = s.manifest.bin;
  const raw = typeof bin === 'string' && s.manifest.name.split('/').at(-1) === name ? bin :
    isMap(bin) && own(bin, name) ? bin[name] : undefined;
  if (raw === undefined && s.manifest.directories?.bin) return unknown('directories.bin requires enumeration.');
  return raw === undefined ? missing('Command absent from bin.') : checkTarget(s.files, raw, 'bin ' + name);
}

export function compare(before, after, contract) {
  if (!isMap(contract) || contract.package !== before.manifest.name || contract.package !== after.manifest.name) throw new Error('The contract and both snapshots must name the same package.');
  const specs = [];
  for (const key of Object.keys(contract)) if (!['package', 'imports', 'types', 'bins'].includes(key)) throw new Error('Unknown contract field: ' + key);
  for (const group of ['imports', 'types', 'bins']) {
    const list = own(contract, group) ? contract[group] : [];
    if (!Array.isArray(list) || list.length > 1500) throw new Error('Each contract group must be an array of up to 1500 entries.');
    for (const item of list) {
      if (group === 'imports' && isMap(item) && Object.keys(item).every(k => ['path','mode'].includes(k)) && subpath(item.path) && ['import','require'].includes(item.mode)) specs.push({ mode: item.mode, path: item.path });
      else if (group === 'types' && subpath(item)) specs.push({ mode: 'types', path: item });
      else if (group === 'bins' && typeof item === 'string' && /^[a-z0-9._-]+$/i.test(item)) specs.push({ mode: 'bin', path: item });
      else throw new Error('Invalid contract entry in ' + group + '.');
    }
  }
  if (!specs.length || new Set(specs.map(s => JSON.stringify(s))).size !== specs.length) throw new Error('Specify at least one consumer and avoid duplicate entries.');
  const rows = specs.map(({ mode, path }) => {
    const check = s => mode === 'bin' ? checkBin(s, path) : checkEntry(s, path, mode);
    const prior = check(before), next = check(after);
    let verdict;
    if ([prior.state, next.state].includes('unknown')) verdict = 'review';
    else if (next.state === 'missing') verdict = prior.state === 'present' ? 'regression' : 'existing gap';
    else if (prior.state === 'missing') verdict = 'restored';
    else verdict = prior.target === next.target ? 'preserved' : 'retargeted';
    return { mode, path, verdict, before: prior, after: next };
  });
  const exitCode = rows.some(r => r.verdict === 'regression') ? 1 : rows.some(r => ['review','existing gap'].includes(r.verdict)) ? 3 : 0;
  return { package: contract.package, beforeVersion: before.manifest.version, afterVersion: after.manifest.version, rows, exitCode };
}

async function readJson(path) {
  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 16 * 1024 * 1024) throw new Error('Expected a regular JSON file up to 16 MiB.');
    const bytes = await handle.readFile();
    const text = bytes[0] === 255 && bytes[1] === 254 ? bytes.toString('utf16le') : bytes.toString('utf8');
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } finally { await handle.close(); }
}

const flags = ['before-manifest', 'before-pack', 'after-manifest', 'after-pack', 'contract'];
async function main(args) {
  const options = Object.fromEntries(flags.map(k => [k, { type: 'string' }]));
  const { values: v } = parseArgs({ args, options: { ...options, json: { type: 'boolean' }, help: { type: 'boolean' } } });
  if (v.help) { console.log('node compare.mjs --before-manifest FILE --before-pack FILE --after-manifest FILE --after-pack FILE --contract FILE [--json]'); return; }
  if (flags.some(k => !v[k])) throw new Error('Five input paths are required. See --help.');
  const [bm,bp,am,ap,c] = await Promise.all(flags.map(k => readJson(v[k])));
  const report = compare(snapshot(bm,bp), snapshot(am,ap), c);
  if (v.json) console.log(JSON.stringify(report, null, 2));
  else {
    const describe = r => r.state + ' ' + (r.target ?? r.detail);
    console.log(escapeControls(report.package + ' ' + report.beforeVersion + ' -> ' + report.afterVersion));
    for (const r of report.rows) console.log(escapeControls([r.verdict, r.mode + ' ' + r.path, describe(r.before) + ' -> ' + describe(r.after)].join(' | ')));
  }
  process.exitCode = report.exitCode;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(escapeControls(e.message)); process.exitCode = 2; });
