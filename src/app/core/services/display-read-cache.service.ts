import { Injectable } from '@angular/core';
import { Observable, Subject, defer, finalize, of, shareReplay, take, takeUntil, tap, timeout } from 'rxjs';

interface StoredSnapshot<T> { value: T; at: number }
export interface DisplaySnapshot<T> extends StoredSnapshot<T> { stale: boolean }
interface ReadOptions<T> { force?: boolean; cacheable?: (value: T) => boolean }

/** Display-only cache; never use it to authorize mutations or establish membership. */
@Injectable({ providedIn: 'root' })
export class DisplayReadCache {
  private readonly ttl = 15_000;
  private readonly maxAge = 5 * 60_000;
  private readonly maxEntries = 32;
  private readonly entries = new Map<string, StoredSnapshot<unknown>>();
  private readonly flights = new Map<string, Observable<unknown>>();
  private readonly invalidated$ = new Subject<void>();
  private scope: string | null = null;
  private revision = 0;

  get generation(): number { return this.revision; }

  peek<T>(scope: string | null, key: string): DisplaySnapshot<T> | null {
    if (!scope) return null;
    this.selectScope(scope);
    const existing = this.entries.get(key);
    if (!existing) return null;
    const age = Date.now() - existing.at;
    if (age < 0 || age > this.maxAge) {
      this.entries.delete(key);
      return null;
    }
    return { value: existing.value as T, at: existing.at, stale: age >= this.ttl };
  }

  read<T>(scope: string | null, key: string, source: () => Observable<T>, options: ReadOptions<T> = {}): Observable<T> {
    return defer(() => {
      if (!scope) return source();
      const snapshot = this.peek<T>(scope, key);
      if (!options.force && snapshot && !snapshot.stale) return of(snapshot.value);
      const pending = this.flights.get(key);
      if (pending) return pending as Observable<T>;
      const generation = this.revision;
      const flight$ = defer(source).pipe(
        timeout({ first: 15_000 }),
        take(1),
        takeUntil(this.invalidated$),
        tap(value => {
          if (this.scope === scope && generation === this.revision && (options.cacheable?.(value) ?? true)) {
            this.entries.delete(key);
            this.entries.set(key, { value, at: Date.now() });
            if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
          }
        }),
        finalize(() => { if (this.flights.get(key) === flight$) this.flights.delete(key); }),
        // Keep a bounded, cancellable read alive across tab transitions. Never persist it.
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.flights.set(key, flight$);
      return flight$;
    });
  }

  invalidate(): void {
    this.revision++;
    this.entries.clear();
    this.flights.clear();
    this.invalidated$.next();
  }

  clear(): void {
    this.scope = null;
    this.invalidate();
  }

  private selectScope(scope: string): void {
    if (this.scope === scope) return;
    if (this.scope !== null) this.invalidate();
    this.scope = scope;
  }
}
