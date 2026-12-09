import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

function resolveCandidate(absPath) {
  const candidates = [
    absPath,
    `${absPath}.ts`,
    `${absPath}.tsx`,
    `${absPath}.js`,
    `${absPath}.mjs`,
    `${absPath}.json`,
    path.join(absPath, 'index.ts'),
    path.join(absPath, 'index.js'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  let mapped = null;

  if (specifier.startsWith('@/')) {
    mapped = resolveCandidate(path.join(SRC_ROOT, specifier.slice(2)));
  } else if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    context.parentURL?.startsWith(pathToFileURL(SRC_ROOT).href)
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    mapped = resolveCandidate(path.resolve(parentDir, specifier));
  }

  if (mapped) {
    const targetUrl = pathToFileURL(mapped).href;
    if (mapped.endsWith('.json')) {
      return {
        shortCircuit: true,
        url: targetUrl,
        importAttributes: { type: 'json' },
      };
    }
    return { shortCircuit: true, url: targetUrl };
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('.json')) {
    const source = fs.readFileSync(fileURLToPath(url), 'utf8');
    return { format: 'json', shortCircuit: true, source };
  }
  return nextLoad(url, context);
}
