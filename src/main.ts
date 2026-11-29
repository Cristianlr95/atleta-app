import { importProvidersFrom } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withPreloading, PreloadAllModules, withRouterConfig } from '@angular/router';
import { IonicModule, IonicRouteStrategy } from '@ionic/angular';
import { provideCore } from './app/core/core.providers';

import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideCore(),
    // Pages use IonicModule and need its custom-element loader.
    importProvidersFrom(IonicModule.forRoot()),
    provideRouter(
      routes,
      withPreloading(PreloadAllModules),
      // Canceling browser Back must restore the history index so the user can try again.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
  ],
}).catch(() => {
  const startup = document.querySelector('app-root .startup');
  if (!startup) return;

  const message = startup.querySelector('p');
  if (message) message.textContent = 'No pudimos conectar. Revisa tu conexión y vuelve a intentarlo.';
  const heading = startup.querySelector('strong');
  if (heading) heading.textContent = 'No pudimos abrir Atleta';

  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Reintentar';
  retry.addEventListener('click', () => {
    retry.disabled = true;
    window.location.reload();
  }, { once: true });
  startup.append(retry);
});
