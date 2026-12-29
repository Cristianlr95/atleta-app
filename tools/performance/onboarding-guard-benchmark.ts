// Execute using the installed build-tool esbuild:
// npx --no-install esbuild tools/performance/onboarding-guard-benchmark.ts --bundle --platform=node --format=esm --outfile=/tmp/atleta-onboarding-benchmark.mjs
// node /tmp/atleta-onboarding-benchmark.mjs
import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { firstValueFrom, map, switchMap, timer } from 'rxjs';
import { strict as assert } from 'node:assert';
import { performance } from 'node:perf_hooks';
import { OnboardingStatusService } from '../../src/app/core/services/onboarding-status.service';
import { AuthSessionService } from '../../src/app/core/services/auth-session.service';
import { UserApiService } from '../../src/app/features/user/services/user-api.service';

const apiLatencyMs = 250;
const measured = async <T>(fn: () => Promise<T>) => {
  const start = performance.now();
  const value = await fn();
  return { value, elapsedMs: Math.round(performance.now() - start) };
};

function fixture() {
  const counts = { profile: 0, positions: 0 };
  const auth = {
    sessionRevision: 0,
    getValidSession: () => ({ user: { atletaUuid: 'fixture-user' } }),
  };
  const users = {
    onboardingRevision: 0,
    alias: 'Fixture',
    count: 3,
    positionsLatencyMs: apiLatencyMs,
    getPlayerProfile: () => {
      counts.profile++;
      return timer(apiLatencyMs).pipe(map(() => ({ alias: users.alias })));
    },
    getPlayerPositions: () => {
      counts.positions++;
      return timer(users.positionsLatencyMs).pipe(map(() => Array.from({ length: users.count }, () => ({}))));
    },
  };
  const injector = Injector.create({ providers: [
    { provide: AuthSessionService, useValue: auth },
    { provide: UserApiService, useValue: users },
  ] });
  const service = runInInjectionContext(injector, () => new OnboardingStatusService());
  return { counts, auth, users, service };
}

async function main() {
  // Baseline models exactly the previous guard's dependency: profile first,
  // positions only after alias and both checked on every protected route.
  const base = fixture();
  const baseline = async () => firstValueFrom(base.users.getPlayerProfile().pipe(
    switchMap(profile => profile.alias.trim()
      ? base.users.getPlayerPositions().pipe(map(positions => positions.length >= 3))
      : Promise.resolve(false)),
  ));
  const baselineCold = await measured(baseline);
  const baselineWarm: number[] = [];
  for (let i = 0; i < 3; i++) {
    const result = await measured(baseline);
    assert.equal(result.value, true);
    baselineWarm.push(result.elapsedMs);
  }
  assert.deepEqual(base.counts, { profile: 4, positions: 4 });

  const candidate = fixture();
  const check = () => firstValueFrom(candidate.service.completed('fixture-user'));
  const candidateCold = await measured(check);
  const candidateWarm: number[] = [];
  for (let i = 0; i < 3; i++) {
    const result = await measured(check);
    assert.equal(result.value, true);
    candidateWarm.push(result.elapsedMs);
  }
  assert.equal(candidateCold.value, true);
  assert.deepEqual(candidate.counts, { profile: 1, positions: 1 });
  const candidateRequests = { ...candidate.counts };

  // Cache is scoped to verified session and local data revision.
  candidate.users.onboardingRevision++;
  candidate.users.count = 2;
  assert.equal(await check(), false);
  assert.equal(await check(), false);
  candidate.auth.sessionRevision++;
  candidate.users.count = 3;
  assert.equal(await check(), true);
  assert.deepEqual(candidate.counts, { profile: 4, positions: 4 });

  const concurrent = fixture();
  const results = await Promise.all([1, 2, 3].map(() => firstValueFrom(concurrent.service.completed('fixture-user'))));
  assert.deepEqual(results, [true, true, true]);
  assert.deepEqual(concurrent.counts, { profile: 1, positions: 1 });

  const incomplete = fixture();
  incomplete.users.alias = '';
  incomplete.users.positionsLatencyMs = 10_000;
  const incompleteResult = await measured(() => firstValueFrom(incomplete.service.completed('fixture-user')));
  assert.equal(incompleteResult.value, false);
  assert.ok(incompleteResult.elapsedMs < 2000, 'Incomplete alias must not wait for the positions endpoint');

  console.log(JSON.stringify({
    apiLatencyMs,
    scope: 'Node/RxJS fixture; not device or browser interaction time',
    baseline: { coldMs: baselineCold.elapsedMs, warmMs: baselineWarm, reads: base.counts },
    candidate: { coldMs: candidateCold.elapsedMs, warmMs: candidateWarm, reads: candidateRequests },
    regressions: { revisionInvalidation: 'pass', incompleteNotCached: 'pass', concurrentCoalescing: 'pass', incompleteNoBlockedPositions: 'pass' },
  }, null, 2));
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
