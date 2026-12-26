import { Capacitor } from '@capacitor/core';
import { PushNotificationsPlugin } from '@capacitor/push-notifications';
import { TestBed } from '@angular/core/testing';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { PushTokenSyncService } from './push-token-sync.service';
import { CapacitorPushNotificationAdapter, NotificationService } from './notification.service';

describe('NotificationService', () => {
  let service: NotificationService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        NotificationService,
        { provide: AuthSessionService, useValue: { isAuthenticated: true } },
        {
          provide: PushTokenSyncService,
          useValue: { registerToken: jasmine.createSpy('registerToken').and.resolveTo() },
        },
      ],
    });

    service = TestBed.inject(NotificationService);
    service.clear();
  });

  it('deduplicates equal unread in-app notifications', async () => {
    await service.notifyAlmostReady(1);
    await service.notifyAlmostReady(1);

    expect(service.notifications().length).toBe(1);
    expect(service.pendingCount).toBe(1);
  });

  it('keeps the in-app notification even if browser delivery fails', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'Notification');
    const failedNotification = function () { throw new Error('notification failure'); };
    Object.assign(failedNotification, { permission: 'granted' });
    Object.defineProperty(window, 'Notification', { configurable: true, value: failedNotification });
    try {
      await service.notifyAlmostReady(1);
      expect(service.pendingCount).toBe(1);
    } finally {
      if (original) Object.defineProperty(window, 'Notification', original);
      else Reflect.deleteProperty(window, 'Notification');
    }
  });

  it('keeps the in-app queue compact', async () => {
    for (let index = 1; index <= 6; index += 1) {
      await service.notifyInvitationSent(`Jugador ${index}`);
    }

    expect(service.notifications().length).toBe(4);
    expect(service.notifications()[0].message).toContain('Jugador 6');
  });

  it('does not announce missing players when the minimum is already met', async () => {
    await service.notifyAlmostReady(0);
    await service.notifyAlmostReady(-1);
    expect(service.notifications()).toEqual([]);
  });
});

describe('CapacitorPushNotificationAdapter', () => {
  it('does not request permission or register on a native build without the push plugin', async () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    spyOn(Capacitor, 'isPluginAvailable').and.returnValue(false);
    const plugin = jasmine.createSpyObj<PushNotificationsPlugin>('pushPlugin', ['requestPermissions', 'addListener', 'register']);
    const adapter = new CapacitorPushNotificationAdapter(async () => undefined, async () => undefined, plugin);
    expect(adapter.isAvailable()).toBeFalse();
    await adapter.initialize();
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(plugin.addListener).not.toHaveBeenCalled();
    expect(plugin.register).not.toHaveBeenCalled();
  });

  it('subscribes to registration and error events before calling native register', async () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    spyOn(Capacitor, 'isPluginAvailable').and.returnValue(true);
    const subscriptions = new Map<string, (event: unknown) => void>();
    const order: string[] = [];
    const token = jasmine.createSpy('onToken').and.resolveTo();
    const remote = jasmine.createSpy('onRemoteNotification').and.resolveTo();
    const plugin = {
      requestPermissions: async () => ({ receive: 'granted' }),
      addListener: async (event: string, callback: (event: unknown) => void) => {
        order.push(event);
        subscriptions.set(event, callback);
        return { remove: async () => undefined };
      },
      register: async () => {
        order.push('register');
        subscriptions.get('registration')?.({ value: 'synthetic-token' });
      },
    } as Pick<PushNotificationsPlugin, 'requestPermissions' | 'addListener' | 'register'>;
    const adapter = new CapacitorPushNotificationAdapter(token, remote, plugin);
    await adapter.initialize();
    expect(order).toEqual([
      'registration', 'registrationError', 'pushNotificationReceived',
      'pushNotificationActionPerformed', 'register',
    ]);
    expect(token).toHaveBeenCalledOnceWith('synthetic-token');
  });

  it('does not register when native permission is denied', async () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);
    spyOn(Capacitor, 'isPluginAvailable').and.returnValue(true);
    const plugin = jasmine.createSpyObj<PushNotificationsPlugin>('pushPlugin', ['requestPermissions', 'addListener', 'register']);
    plugin.requestPermissions.and.resolveTo({ receive: 'denied' });
    await new CapacitorPushNotificationAdapter(async () => undefined, async () => undefined, plugin).initialize();
    expect(plugin.addListener).not.toHaveBeenCalled();
    expect(plugin.register).not.toHaveBeenCalled();
  });
});
