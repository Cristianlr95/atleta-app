import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { HttpContext, HttpContextToken } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { DisplayReadCache } from './display-read-cache.service';
import { APP_CONFIG } from '../config/app-config.token';
import { HttpErrorService } from './http-error.service';

export type ApiQueryParams =
  | HttpParams
  | Record<string, string | number | boolean | null | undefined>;

export interface ApiRequestOptions {
  context?: HttpContext;
  params?: ApiQueryParams;
  headers?: HttpHeaders | Record<string, string | string[]>;
}

export const SESSION_CLEANUP_REQUEST = new HttpContextToken(() => false);

export abstract class ApiService {
  protected readonly http = inject(HttpClient);

  private readonly appConfig = inject(APP_CONFIG);
  private readonly httpErrorService = inject(HttpErrorService);
  private readonly displayReadCache = inject(DisplayReadCache);

  protected get<T>(path: string, options?: ApiRequestOptions): Observable<T> {
    return this.http
      .get<T>(this.url(path), this.httpOptions(options))
      .pipe(catchError((error) => throwError(() => this.normalizeError(error))));
  }

  protected post<TResponse, TPayload>(
    path: string,
    payload: TPayload,
    options?: ApiRequestOptions,
  ): Observable<TResponse> {
    return this.mutation(path, this.http
      .post<TResponse>(this.url(path), payload, this.httpOptions(options))
      .pipe(catchError((error) => throwError(() => this.normalizeError(error)))));
  }

  protected put<TResponse, TPayload>(
    path: string,
    payload: TPayload,
    options?: ApiRequestOptions,
  ): Observable<TResponse> {
    return this.mutation(path, this.http
      .put<TResponse>(this.url(path), payload, this.httpOptions(options))
      .pipe(catchError((error) => throwError(() => this.normalizeError(error)))));
  }

  protected patch<TResponse, TPayload>(
    path: string,
    payload: TPayload,
    options?: ApiRequestOptions,
  ): Observable<TResponse> {
    return this.mutation(path, this.http
      .patch<TResponse>(this.url(path), payload, this.httpOptions(options))
      .pipe(catchError((error) => throwError(() => this.normalizeError(error)))));
  }

  protected delete<T>(path: string, options?: ApiRequestOptions): Observable<T> {
    return this.mutation(path, this.http
      .delete<T>(this.url(path), this.httpOptions(options))
      .pipe(catchError((error) => throwError(() => this.normalizeError(error)))));
  }

  protected deleteWithBody<TResponse, TPayload>(
    path: string,
    payload: TPayload,
    options?: ApiRequestOptions,
  ): Observable<TResponse> {
    return this.mutation(path, this.http
      .delete<TResponse>(this.url(path), { ...this.httpOptions(options), body: payload })
      .pipe(catchError((error) => throwError(() => this.normalizeError(error)))));
  }

  private mutation<T>(path: string, request: Observable<T>): Observable<T> {
    // No response caching for authorization or writable endpoints. Invalidate only
    // competitive/social display snapshots after a successful domain write. Token
    // rotation and push registration don't alter their content.
    const affectsDisplay = /^\/(matches|ratings|player-profiles|teams|social)(?:\/|$)/.test(path)
      && !path.startsWith('/social/notifications/push-tokens');
    return affectsDisplay ? request.pipe(tap(() => this.displayReadCache.invalidate())) : request;
  }

  protected url(path: string): string {
    if (!path.startsWith('/')) {
      throw new Error(`API path must start with '/'. Received: ${path}`);
    }

    return `${this.appConfig.apiBaseUrl}${path}`;
  }

  private httpOptions(options?: ApiRequestOptions): {
    context?: HttpContext;
    params?: HttpParams;
    headers?: HttpHeaders | Record<string, string | string[]>;
  } {
    if (!options) {
      return {};
    }

    return {
      context: options.context,
      headers: options.headers,
      params: this.normalizeParams(options.params),
    };
  }

  private normalizeParams(params?: ApiQueryParams): HttpParams | undefined {
    if (!params) {
      return undefined;
    }

    if (params instanceof HttpParams) {
      return params;
    }

    let httpParams = new HttpParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) {
        continue;
      }
      httpParams = httpParams.set(key, String(value));
    }

    return httpParams;
  }

  private normalizeError(error: unknown): unknown {
    return error instanceof HttpErrorResponse ? this.httpErrorService.map(error) : error;
  }
}
