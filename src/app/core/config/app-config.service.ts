import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';
import { AppConfig, defaultAppConfig, parseRuntimeAppConfig } from './app-config';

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

      const runtimeConfig: unknown = await response.json();
      Object.assign(this.config, parseRuntimeAppConfig(runtimeConfig));
      // Propagate config failures to the existing startup retry screen. A silent
      // fallback can otherwise send requests to the wrong API/environment.
    } finally {
      clearTimeout(deadline);
    }
  }

  getConfig(): AppConfig {
    return this.config;
  }
}
