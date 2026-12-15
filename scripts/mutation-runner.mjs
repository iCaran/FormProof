import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { INSTRUMENTER_CONSTANTS } from '@stryker-mutator/api/core';
import { commonTokens, declareClassPlugin, PluginKind, tokens } from '@stryker-mutator/api/plugin';
import { DryRunStatus, TestStatus, toMutantRunResult } from '@stryker-mutator/api/test-runner';

if (!isMainThread) {
  await import('./offline.mjs');
  const { run } = await import('node:test');
  const { files, mutant } = workerData;
  if (mutant !== undefined) process.env[INSTRUMENTER_CONSTANTS.ACTIVE_MUTANT_ENV_VARIABLE] = mutant;
  const failures = [];
  let counts;
  for await (const { type, data } of run({ files, isolation: 'none' })) {
    if (type === 'test:fail') failures.push(`${data.name}: ${data.details.error}`);
    if (type === 'test:summary' && !data.file) counts = data.counts;
  }
  parentPort.postMessage({ counts, failures, mutantCoverage: globalThis.__stryker__?.mutantCoverage });
}

class NodeTestRunner {
  static inject = tokens(commonTokens.options);

  constructor(options) {
    this.files = options.testFiles.map((file) => resolve(file));
  }

  capabilities() { return { reloadEnvironment: true }; }

  dryRun({ timeout }) { return this.execute(timeout); }

  async mutantRun({ timeout, activeMutant }) {
    return toMutantRunResult(await this.execute(timeout, activeMutant.id));
  }

  async execute(timeout, mutant) {
    const started = performance.now();
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { files: this.files, mutant }, execArgv: [], env: { ...process.env, FORMPROOF_MUTATION: '1' },
    });
    let timer;
    try {
      const result = await new Promise((resolveResult, reject) => {
        worker.once('message', resolveResult);
        worker.once('error', reject);
        worker.once('exit', (code) => reject(new Error(`Core test worker exited with code ${code}`)));
        // Stop the isolated test before Stryker has to restart its runner process.
        timer = setTimeout(resolveResult, Math.max(1, timeout - 500));
      });
      if (!result) return { status: DryRunStatus.Timeout };
      const { counts, failures, mutantCoverage } = result;
      if (!counts?.tests || counts.skipped || counts.todo) throw new Error('Incomplete core mutation test suite');
      const outcome = counts.passed === counts.tests ? { status: TestStatus.Success }
        : { status: TestStatus.Failed, failureMessage: failures.join('\n') };
      return { status: DryRunStatus.Complete, mutantCoverage, tests: [{ ...outcome,
        id: 'core', name: 'Core unit, property and differential tests', timeSpentMs: performance.now() - started }] };
    } catch (error) {
      return { status: DryRunStatus.Error, errorMessage: String(error) };
    } finally {
      clearTimeout(timer);
      await worker.terminate();
    }
  }
}

export const strykerPlugins = [declareClassPlugin(PluginKind.TestRunner, 'formproof-node', NodeTestRunner)];
