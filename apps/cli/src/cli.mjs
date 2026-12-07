#!/usr/bin/env node
const help = 'Usage: formproof --help\n';
const args = process.argv.slice(2);
if (!args.length || (args.length === 1 && args[0] === '--help')) {
  process.stdout.write(help);
} else {
  process.stderr.write(help);
  process.exitCode = 2;
}
