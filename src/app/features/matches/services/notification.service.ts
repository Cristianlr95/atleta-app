import { Capacitor } from '@capacitor/core';
import {
  ActionPerformed,
  PushNotificationSchema,
  PushNotificationsPlugin,
  PushNotifications,
  Token,
} from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Injectable, inject, signal } from '@angular/core';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { InAppNotification } from '../models/progressive-match.models';
import { PushTokenSyncService } from './push-token-sync.service';

interface NotificationAdapter {
  readonly name: string;
  isAvailable(): boolean;
  initialize?(): Promise<void>;
  send(title: string, message: string): Promise<void>;
}

class InAppNotificationAdapter implements NotificationAdapter {
  readonly name = 'in-app';

  constructor(private readonly queue: ReturnType<typeof signal<InAppNotification[]>>) {}

  isAvailable(): boolean {
    return true;
  }

  async send(title: string, message: string): Promise<void> {
    const current = this.queue();
    const duplicate = current.find(
      (notification) => !notification.read && notification.title === title && notification.message === message,
    );
    if (duplicate) {
      return;
    }

    const item: InAppNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title,
      message,
      createdAt: new Date().toISOString(),
      read: false,
    };

    // Conserva una bandeja breve: estos avisos son feedback de contexto, no un historial.
    this.queue.update((notifications) => [item, ...notifications].slice(0, 4));
  }
}

class WebNotificationAdapter implements NotificationAdapter {
  readonly name = 'web-notification';

  isAvailable(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  async initialize(): Promise<void> {
    // Los permisos del navegador deben solicitarse desde una accion explicita del usuario.
    // Inicializar la aplicacion nunca debe abrir un prompt inesperado.
  }

  async send(title: string, message: string): Promise<void> {
    if (!this.isAvailable() || window.Notification.permission !== 'granted') {
      return;
    }

    new window.Notification(title, { body: message });
  }
}

class CapacitorLocalNotificationAdapter implements NotificationAdapter {
  readonly name = 'capacitor-local';

  isAvailable(): boolean {
    return Capacitor.isNativePlatform();
  }

  async initialize(): Promise<void> {
    if (!this.isAvailable()) {
      return;
    }

    await LocalNotifications.requestPermissions();
  }

  async send(title: string, message: string): Promise<void> {
    if (!this.isAvailable()) {
      return;
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: Date.now() % 2147483647,
          title,
          body: message,
          schedule: { at: new Date(Date.now() + 1000) },
        },
      ],
    });
  }
}

export class CapacitorPushNotificationAdapter implements NotificationAdapter {
  readonly name = 'capacitor-push';

  constructor(
    private readonly onToken: (token: string) => Promise<void>,
    private readonly onRemoteNotification: (title: string, message: string) => Promise<void>,
    private readonly pushPlugin: Pick<PushNotificationsPlugin, 'requestPermissions' | 'addListener' | 'register'> = PushNotifications,
  ) {}

  isAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('PushNotifications');
  }

  async initialize(): Promise<void> {
    if (!this.isAvailable()) {
      return;
    }

    const permissions = await this.pushPlugin.requestPermissions();
    if (permissions.receive !== 'granted') {
      return;
    }

    // Native registration can emit immediately. Subscribe first so the token
    // or a registration failure is never lost.
    await this.pushPlugin.addListener('registration', (token: Token) => {
      void this.onToken(token.value).catch(() => console.warn('[notification] Push token sync failed.'));
    });

    await this.pushPlugin.addListener('registrationError', () => {
      console.warn('[notification] Native push registration failed.');
    });

    await this.pushPlugin.addListener('pushNotificationReceived', (notification: PushNotificationSchema) => {
      void this.onRemoteNotification(
        notification.title ?? 'Notificacion',
        notification.body ?? 'Tienes una nueva actualizacion.',
      ).catch(() => console.warn('[notification] Remote notification handling failed.'));
    });

    await this.pushPlugin.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      const title = action.notification.title ?? 'Notificacion';
      const body = action.notification.body ?? 'Notificacion abierta desde el dispositivo.';
      void this.onRemoteNotification(title, body).catch(() => console.warn('[notification] Remote notification handling failed.'));
    });

    await this.pushPlugin.register();
  }

  async send(_title: string, _message: string): Promise<void> {
    // Push remoto se dispara desde backend/provider.
  }
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly authSession = inject(AuthSessionService);
  private readonly pushTokenSyncService = inject(PushTokenSyncService);
  private readonly inAppQueue = signal<InAppNotification[]>([]);

  private readonly adapters: NotificationAdapter[];

  readonly notifications = this.inAppQueue.asReadonly();

  constructor() {
    this.adapters = [
      new CapacitorPushNotificationAdapter(
        async (token) => this.pushTokenSyncService.registerToken(token),
        async (title, message) => this.dispatch(title, message),
      ),
      new CapacitorLocalNotificationAdapter(),
      new WebNotificationAdapter(),
      new InAppNotificationAdapter(this.inAppQueue),
    ];

    void this.initializeAdapters();
  }

  get pendingCount(): number {
    return this.inAppQueue().filter((item) => !item.read).length;
  }

  async notifyInvitationSent(playerName: string): Promise<void> {
    await this.dispatch('Invitacion enviada', `Se envio invitacion a ${playerName}.`);
  }

  async notifyInvitationsBatchSent(sentCount: number): Promise<void> {
    const safeCount = Math.max(0, sentCount);
    const message =
      safeCount === 1
        ? 'Se envio 1 convocatoria para este partido.'
        : `Se enviaron ${safeCount} convocatorias para este partido.`;
    await this.dispatch('Convocatoria enviada', message);
  }

  async notifyAlmostReady(missing: number): Promise<void> {
    if (missing <= 0) {
      return;
    }
    await this.dispatch('Partido casi confirmado', `Faltan ${missing} para confirmar el partido.`);
  }

  async notifyMatchConfirmed(): Promise<void> {
    await this.dispatch('Partido confirmado', 'El partido ya esta confirmado para todos los aceptados.');
  }

  markAsRead(notificationId: string): void {
    this.inAppQueue.update((items) =>
      items.map((item) => (item.id === notificationId ? { ...item, read: true } : item)),
    );
  }

  clear(): void {
    this.inAppQueue.set([]);
    if (Capacitor.isNativePlatform()) {
      if (Capacitor.isPluginAvailable('PushNotifications')) {
        void PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
      }
      void LocalNotifications.removeAllDeliveredNotifications().catch(() => undefined);
      void LocalNotifications.getPending().then(({ notifications }) =>
        notifications.length && !this.authSession.isAuthenticated
          ? LocalNotifications.cancel({ notifications })
          : undefined,
      ).catch(() => undefined);
    }
  }

  private async initializeAdapters(): Promise<void> {
    for (const adapter of this.adapters) {
      if (!adapter.isAvailable()) {
        continue;
      }

      try {
        await adapter.initialize?.();
      } catch {
        // Optional native/browser adapters can fail; the app queue still works.
        console.warn(`[notification] Initialization failed for ${adapter.name}.`);
      }
    }
  }

  private async dispatch(title: string, message: string): Promise<void> {
    const revision = this.authSession.sessionRevision;
    for (const adapter of this.adapters) {
      if (revision !== this.authSession.sessionRevision || !this.authSession.isAuthenticated) return;
      if (!adapter.isAvailable() || adapter.name === 'capacitor-push') {
        continue;
      }

      try {
        await adapter.send(title, message);
      } catch {
        // A failing OS adapter must not suppress in-app feedback.
        console.warn(`[notification] Delivery failed for ${adapter.name}.`);
      }
    }
  }
}
