import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';
import { AppConfig, defaultAppConfig, normalizeAppConfig } from './app-config';

@Injectable({ providedIn: 'root' })
export class AppConfigService {
  // Keep this object reference stable. Some providers can be resolved while the
  // app initializer is loading the runtime configuration; mutating the same
  // object ensures those providers observe the loaded values.
  private readonly config: AppConfig = { ...defaultAppConfig };

  async load(): Promise<void> {
    const runtimeConfigUrl = new URL(environment.runtimeConfigPath, document.baseURI).toString();

    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 10_000);

    try {
      const response = await fetch(runtimeConfigUrl, {
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Runtime config request failed with status ${response.status}.`);
      }

      const runtimeConfig = (await response.json()) as Partial<AppConfig>;
      Object.assign(this.config, normalizeAppConfig(runtimeConfig));
    } catch (error) {
      if (controller.signal.aborted) throw error;
      console.warn('[app-config] Falling back to bundled defaults.', error);
      Object.assign(this.config, defaultAppConfig);
    } finally {
      clearTimeout(deadline);
    }
  }

  getConfig(): AppConfig {
    return this.config;
  }
}
