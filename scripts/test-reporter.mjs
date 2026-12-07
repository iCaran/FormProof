import { inspect } from 'node:util';

export default async function* report(events) {
  let counts;
  for await (const { type, data } of events) {
    if (type === 'test:summary' && !data.file) counts = data.counts;
    if (type === 'test:pass' || type === 'test:fail') {
      const status = data.skip ? 'test:skip' : data.todo ? 'test:todo' : type;
      yield `${status}: ${JSON.stringify(data.name)} (${data.details?.duration_ms ?? 0} ms)\n`;
      if (type === 'test:fail') yield inspect(data.details?.error, { colors: false }) + '\n';
    }
  }
  if (!counts) throw new Error('Node test runner did not emit an aggregate summary');
  yield '\nFORMPROOF_TEST_COUNTS ' + JSON.stringify(counts) + '\n';
}
