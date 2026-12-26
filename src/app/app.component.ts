import { Component, computed, DestroyRef, ElementRef, inject } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { IonicModule, Platform } from '@ionic/angular';
import { bindWebViewport } from './core/layout/web-viewport';
import { NavigationService } from './core/services/navigation.service';
import { NotificationService } from './features/matches/services/notification.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  standalone: true,
  imports: [IonicModule],
})
export class AppComponent {
  private readonly notificationService = inject(NotificationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly latestUnread = computed(() => this.notificationService.notifications().find((item) => !item.read) ?? null);
  readonly notificationToastButtons = [{ text: 'Cerrar', role: 'cancel' }];

  constructor() {
    const destroy = inject(DestroyRef);
    const navigation = inject(NavigationService);
    if (!Capacitor.isNativePlatform()) {
      destroy.onDestroy(bindWebViewport(window, document.documentElement));
    }
    // Ionic handles overlays (100) and menus (99) before route navigation (0).
    const subscription = inject(Platform).backButton.subscribeWithPriority(1, () => {
      // Keep the next hardware event available to dismiss a guard's confirmation.
      void navigation.goBack();
    });
    destroy.onDestroy(() => subscription.unsubscribe());

    if (Capacitor.getPlatform() === 'android') {
      // Register once so the App plugin emits Ionic's document event instead of popping WebView history.
      const listener = App.addListener('backButton', () => undefined);
      void listener.catch(error => console.warn('No se pudo habilitar el retorno de Android', error));
      destroy.onDestroy(() => { void listener.then(handle => handle.remove(), () => undefined); });
    }
  }

  notificationToastAnchor(): HTMLElement | undefined {
    return this.host.nativeElement.querySelector<HTMLElement>(
      'ion-router-outlet > .ion-page:not(.ion-page-hidden, .ion-page-invisible) > ion-footer',
    ) ?? undefined;
  }

  onToastDismissed(): void {
    const item = this.latestUnread();
    if (!item) {
      return;
    }
    this.notificationService.markAsRead(item.id);
  }

}
