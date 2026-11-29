// data/program.json -> data/program.js, so the pages also open from disk (file://).
import { readFileSync, writeFileSync } from 'node:fs';
const json = JSON.parse(readFileSync(new URL('../data/program.json', import.meta.url)));
writeFileSync(new URL('../data/program.js', import.meta.url),
  '/* Generated from program.json by npm run build. Do not edit. */\nwindow.PROGRAM = ' + JSON.stringify(json) + ';\n');
