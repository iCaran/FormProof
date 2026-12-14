import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';

const questions = {
  householdType: [0, 1], applicantCategory: [0, 1], priorApplication: [0, 1], moved: [0, 1],
  rentSubsidy: [0, 1], energySubsidy: [0, 1], foodSubsidy: [0, 1], transportSubsidy: [0, 1],
  consentSms: [0, 1], consentEmail: [0, 1], interpreter: [0, 1], homeVisit: [0, 1],
  region: [1], district: [12], ward: [3], intakeYear: [2026], intakeMonth: [12],
  channel: [1], referral: [0], officer: [4], revision: [1], language: [2],
  adults: [1], minors: [0], dependents: [0],
  declared: [0, 1, 2], interview: [0, 1, 2, 3], receipt: [0, 1, 2, 3],
  review: [0, 1, 2, 3], decision: [1, 2, 3],
};

const equal = (left, right) => left === right;
const supporting = [
  ['declared', 'interview', equal], ['interview', 'receipt', equal],
  ['receipt', 'review', equal], ['review', 'decision', equal],
];

function coneOfInfluence(rules, [left, right]) {
  const names = new Set([left, right]);
  let previousSize;
  do {
    previousSize = names.size;
    for (const [from, to] of rules) {
      if (names.has(from) || names.has(to)) {
        names.add(from);
        names.add(to);
      }
    }
  } while (names.size !== previousSize);
  assert(rules.every(([from, to]) => names.has(from) && names.has(to)), 'This benchmark requires connected rules');
  return names;
}

function reduceDomains(domains, rules) {
  let changed;
  do {
    changed = false;
    for (const [left, right, passes] of rules) {
      const leftValues = domains[left].filter(a => domains[right].some(b => passes(a, b)));
      const rightValues = domains[right].filter(b => leftValues.some(a => passes(a, b)));
      changed ||= leftValues.length < domains[left].length || rightValues.length < domains[right].length;
      domains[left] = leftValues;
      domains[right] = rightValues;
    }
  } while (changed);
}

function findViolation(target, prune) {
  const cone = coneOfInfluence(supporting, target);
  const names = Object.keys(questions).filter(name => !prune || cone.has(name));
  const domains = Object.fromEntries(names.map(name => [name, questions[name]]));
  const [left, right, targetPasses] = target;
  const rules = [...supporting, [left, right, (a, b) => !targetPasses(a, b)]];
  const valuesBefore = names.reduce((sum, name) => sum + domains[name].length, 0);
  reduceDomains(domains, rules);
  const valuesAfter = names.reduce((sum, name) => sum + domains[name].length, 0);

  const rulesClosingAt = names.map(name => rules.filter(([a, b]) =>
    names[Math.max(names.indexOf(a), names.indexOf(b))] === name));
  const assignment = {};
  let nodes = 1; // The root, plus every attempted value, including immediately rejected ones.
  function visit(depth) {
    if (depth === names.length) return { ...assignment };
    const name = names[depth];
    for (const value of domains[name]) {
      nodes++;
      assignment[name] = value;
      if (rulesClosingAt[depth].every(([a, b, passes]) => passes(assignment[a], assignment[b]))) {
        const witness = visit(depth + 1);
        if (witness) return witness;
      }
    }
    return null;
  }

  const partial = visit(0);
  const witness = partial && Object.fromEntries(Object.entries(questions).map(([name, domain]) =>
    [name, partial[name] ?? domain[0]]));
  return { questions: names.length, valuesBefore, valuesAfter, nodes, witness };
}

function bruteForce(target) {
  const [left, right, passes] = target;
  const names = [...new Set([...supporting, target].flatMap(([a, b]) => [a, b]))];
  let candidates = 0;
  let violations = 0;
  function enumerate(assignment) {
    const name = names[Object.keys(assignment).length];
    if (name) {
      for (const value of questions[name]) enumerate({ ...assignment, [name]: value });
    } else {
      candidates++;
      if (supporting.every(([a, b, constraint]) => constraint(assignment[a], assignment[b])) &&
          !passes(assignment[left], assignment[right])) violations++;
    }
  }
  enumerate({});
  return { candidates, violations };
}

const iterations = 9;
const variants = [['full', false], ['cone', true]];
const benchmarks = [
  ['exhaustive', ['declared', 'decision', equal]],
  ['witness control', ['declared', 'decision', (a, b) => a + b <= 3]],
];
console.log(JSON.stringify({ node: process.version, cpu: cpus()[0]?.model, iterations,
  questions: Object.keys(questions).length, rules: supporting.length + 1 }));
for (const [scenario, target] of benchmarks) {
  const oracle = bruteForce(target);
  const observations = variants.map(([, prune]) => ({ result: findViolation(target, prune), times: [] }));
  for (let run = 0; run < iterations; run++) {
    for (const index of run % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now();
      const result = findViolation(target, variants[index][1]);
      observations[index].times.push(performance.now() - start);
      assert.deepEqual(result, observations[index].result);
      assert.equal(Boolean(result.witness), oracle.violations > 0);
      if (result.witness) {
        assert(Object.entries(questions).every(([name, domain]) => domain.includes(result.witness[name])));
        assert(supporting.every(([a, b, accept]) => accept(result.witness[a], result.witness[b])));
        assert(!target[2](result.witness[target[0]], result.witness[target[1]]));
      }
    }
  }
  console.log(JSON.stringify({ scenario, oracle, modes: observations.map(({ result, times }, index) => ({
    mode: variants[index][0], ...result, medianMs: +times.sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(3),
  })) }));
}
