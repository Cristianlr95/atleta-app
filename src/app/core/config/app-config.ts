import { environment } from 'src/environments/environment';

export interface AppConfig {
  apiBaseUrl: string;
  storagePrefix: string;
  environmentName: string;
  googleClientId?: string;
  uploadsEnabled?: boolean;
}

export const defaultAppConfig = normalizeAppConfig(undefined, environment.defaultAppConfig);

export function normalizeAppConfig(
  config: Partial<AppConfig> | null | undefined,
  fallback: AppConfig = defaultAppConfig,
): AppConfig {
  const apiBaseUrl = normalizeApiBaseUrl(config?.apiBaseUrl ?? fallback.apiBaseUrl);
  const storagePrefix = normalizeStoragePrefix(config?.storagePrefix ?? fallback.storagePrefix);
  const environmentName = normalizeEnvironmentName(config?.environmentName ?? fallback.environmentName);
  const googleClientId = normalizeOptionalString(config?.googleClientId ?? fallback.googleClientId);

  return {
    apiBaseUrl,
    storagePrefix,
    environmentName,
    googleClientId,
    uploadsEnabled: config?.uploadsEnabled ?? fallback.uploadsEnabled ?? true,
  };
}

// A fetched runtime config selects both the API and the local credential namespace.
// Partial data cannot safely inherit another environment's bundled defaults.
export function parseRuntimeAppConfig(value: unknown): AppConfig {
  if (!value || typeof value !== 'object') {
    throw new Error('Runtime app config must be an object.');
  }
  const candidate = value as Record<string, unknown>;
  for (const key of ['apiBaseUrl', 'storagePrefix', 'environmentName'] as const) {
    if (typeof candidate[key] !== 'string' || !candidate[key].trim()) {
      throw new Error(`Runtime app config requires ${key}.`);
    }
  }
  if (candidate['uploadsEnabled'] !== undefined && typeof candidate['uploadsEnabled'] !== 'boolean') {
    throw new Error('Runtime app config uploadsEnabled must be a boolean.');
  }
  if (candidate['googleClientId'] !== undefined && typeof candidate['googleClientId'] !== 'string') {
    throw new Error('Runtime app config googleClientId must be a string.');
  }
  const config = normalizeAppConfig(candidate as unknown as AppConfig);
  if (['beta', 'staging', 'production'].includes(config.environmentName.toLowerCase()) &&
      new URL(config.apiBaseUrl).protocol !== 'https:') {
    throw new Error('Hosted runtime environments require HTTPS.');
  }
  // Do not infer upload support for a beta with no explicit flag.
  config.uploadsEnabled = candidate['uploadsEnabled'] as boolean | undefined ??
    (config.environmentName.toLowerCase() !== 'beta');
  return config;
}

function normalizeApiBaseUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, '');

  if (!normalized) {
    throw new Error('AppConfig.apiBaseUrl is required.');
  }

  let url: URL;
  try {
    if (!/^https?:\/\//i.test(normalized)) throw new Error();
    url = new URL(normalized);
  } catch {
    throw new Error('AppConfig.apiBaseUrl must be an absolute HTTP(S) URL.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname ||
      url.username || url.password || url.search || url.hash) {
    // Do not include the raw URL in logs: it can contain accidental credentials.
    throw new Error('AppConfig.apiBaseUrl must be an absolute HTTP(S) URL without credentials, query or fragment.');
  }

  return normalized;
}

function normalizeStoragePrefix(value: string): string {
  const normalized = value.trim();

  if (!normalized) {
    throw new Error('AppConfig.storagePrefix is required.');
  }

  return normalized;
}

function normalizeEnvironmentName(value: string): string {
  const normalized = value.trim();

  return normalized || 'development';
}

function normalizeOptionalString(value: string | undefined): string | undefined {
  const normalized = value?.trim();

  return normalized || undefined;
}
