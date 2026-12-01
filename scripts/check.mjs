import {readdir, readFile, stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {root} from './dev-server.mjs';

async function files(directory) {
    const entries = await readdir(directory, {withFileTypes: true});
    return (await Promise.all(entries.map(entry => entry.isDirectory()
        ? files(resolve(directory, entry.name))
        : resolve(directory, entry.name)))).flat();
}

for (const dir of ['src', 'scripts', 'tests']) {
    for (const file of await files(resolve(root, dir))) {
        if (/\.(m?js)$/.test(file)) {
            const result = spawnSync(process.execPath, ['--check', file], {encoding: 'utf8'});
            if (result.status) throw new Error(result.stderr);
        }
    }
}

const html = await readFile(resolve(root, 'index.html'), 'utf8');
for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(https?:|#)/.test(match[1])) continue;
    await stat(resolve(root, match[1]));
}

console.log('JavaScript syntax and local HTML asset references passed.');
