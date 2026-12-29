import { firstValueFrom, map, of, Subject, timer } from 'rxjs';
import { fakeAsync, tick } from '@angular/core/testing';
import { DisplayReadCache } from './display-read-cache.service';

describe('DisplayReadCache', () => {
  let cache: DisplayReadCache;
  beforeEach(() => { cache = new DisplayReadCache(); });

  it('offers a verified snapshot immediately, deduplicates delayed reads and refreshes after TTL', async () => {
    const clock = spyOn(Date, 'now').and.returnValue(2_000);
    const response = new Subject<number>();
    const fetch = jasmine.createSpy('fetch').and.returnValue(response);
    const first = firstValueFrom(cache.read('user:1', 'ranking:overall', fetch));
    const second = firstValueFrom(cache.read('user:1', 'ranking:overall', fetch));
    expect(fetch).toHaveBeenCalledTimes(1);
    response.next(7); response.complete();
    expect(await first).toBe(7); expect(await second).toBe(7);
    expect(cache.peek<number>('user:1', 'ranking:overall')?.value).toBe(7);
    expect(await firstValueFrom(cache.read('user:1', 'ranking:overall', fetch))).toBe(7);
    expect(fetch).toHaveBeenCalledTimes(1);
    clock.and.returnValue(18_001);
    fetch.and.returnValue(of(8));
    expect(cache.peek<number>('user:1', 'ranking:overall')?.stale).toBeTrue();
    expect(await firstValueFrom(cache.read('user:1', 'ranking:overall', fetch))).toBe(8);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('makes warm navigation synchronous with the same 250 ms request delay, then refreshes once', fakeAsync(() => {
    const factory = jasmine.createSpy('delayed HTTP').and.callFake(() => timer(250).pipe(map(() => 81)));
    let cold: number | undefined;
    cache.read<number>('account:1', 'profile', factory).subscribe(value => cold = value);
    tick(249); expect(cold).toBeUndefined();
    tick(1); expect(cold).toBe(81);
    let warm: number | undefined;
    cache.read<number>('account:1', 'profile', factory).subscribe(value => warm = value);
    expect(warm).toBe(81); // same tick: no network request
    const prior = cache.peek<number>('account:1', 'profile');
    expect(prior?.value).toBe(81);
    tick(15_001);
    let refreshed: number | undefined;
    cache.read<number>('account:1', 'profile', factory).subscribe(value => refreshed = value);
    cache.read<number>('account:1', 'profile', factory).subscribe();
    expect(cache.peek<number>('account:1', 'profile')?.stale).toBeTrue();
    expect(factory).toHaveBeenCalledTimes(2);
    tick(250); expect(refreshed).toBe(81);
  }));

  it('isolates viewer, revision and selected context and never accepts a late response after mutation or logout', () => {
    cache.read('user:1', 'ranking:role:DEFENSA', () => of(99)).subscribe();
    expect(cache.peek('user:1', 'ranking:role:ATAQUE')).toBeNull();
    const old = new Subject<number>();
    const seen: number[] = [];
    cache.read('user:1', 'profile', () => old).subscribe(value => seen.push(value));
    cache.invalidate();
    old.next(7); old.complete();
    expect(seen).toEqual([]);
    expect(cache.peek('user:1', 'ranking:role:DEFENSA')).toBeNull();
    cache.read('user:1', 'profile', () => of(1)).subscribe();
    expect(cache.peek('other:2', 'profile')).toBeNull();
    expect(cache.peek('user:1', 'profile')).toBeNull();
  });

  it('keeps only verified snapshots, bounds memory and forgets expired data', () => {
    const clock = spyOn(Date, 'now').and.returnValue(1_000);
    cache.read('user:1', 'profile', () => of(0), { cacheable: () => false }).subscribe();
    expect(cache.peek('user:1', 'profile')).toBeNull();
    for (let idx = 0; idx < 40; idx++) cache.read('user:1', `rank:${idx}`, () => of(idx)).subscribe();
    expect(cache.peek('user:1', 'rank:0')).toBeNull();
    expect(cache.peek('user:1', 'rank:39')).not.toBeNull();
    clock.and.returnValue(302_000);
    expect(cache.peek('user:1', 'rank:39')).toBeNull();
  });
});
