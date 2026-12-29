import { inject, Injectable } from '@angular/core';
import { ToastController } from '@ionic/angular';

type ToastType = 'success' | 'error' | 'info';
interface ActiveToast {
  toast: HTMLIonToastElement;
  type: ToastType;
  message: string;
  dismissed: Promise<void>;
}

@Injectable({ providedIn: 'root' })
export class AppToastService {
  private readonly toastController = inject(ToastController);
  private active?: ActiveToast;
  private transition: Promise<void> = Promise.resolve();

  async success(message: string): Promise<void> {
    await this.present(message, 'success');
  }

  async error(message: string): Promise<void> {
    await this.present(message, 'error');
  }

  async info(message: string): Promise<void> {
    await this.present(message, 'info');
  }

  private present(message: string, type: ToastType): Promise<void> {
    // Serialize overlay transitions so simultaneous callers cannot stack visible toasts.
    const operation = this.transition.then(() => this.replace(message, type));
    this.transition = operation.catch(() => undefined);
    return operation;
  }

  private async replace(message: string, type: ToastType): Promise<void> {
    const previous = this.active;
    if (previous) {
      if (previous.message === message && previous.type === type) return;
      if (previous.type === 'error') {
        // Do not hide important errors for routine success/info. Distinct errors
        // are shown sequentially, preserving their full time on screen.
        if (type !== 'error') return;
        await previous.dismissed;
      } else {
        await previous.toast.dismiss();
        await previous.dismissed;
      }
    }

    const cssClass =
      type === 'success'
        ? 'toast-success'
        : type === 'error'
          ? 'toast-error'
          : 'toast-info';

    const toast = await this.toastController.create({
      message,
      duration: 2000,
      // Ionic includes its top safe-area inset. Never cover the bottom tabs.
      position: 'top',
      cssClass,
    });
    const current: ActiveToast = { toast, type, message, dismissed: Promise.resolve() };
    current.dismissed = toast.onDidDismiss().then(() => {
      if (this.active === current) this.active = undefined;
    });
    this.active = current;
    try {
      await toast.present();
    } catch (error) {
      if (this.active === current) this.active = undefined;
      throw error;
    }
  }
}
