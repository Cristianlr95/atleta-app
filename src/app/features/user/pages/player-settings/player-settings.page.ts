import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertController, IonicModule } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { AppToastService } from 'src/app/core/services/app-toast.service';
import { AuthSessionService } from 'src/app/core/services/auth-session.service';
import { ErrorMapperService } from 'src/app/core/services/error-mapper.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { AuthService } from 'src/app/features/auth/services/auth.service';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { MetallicFormSectionComponent } from 'src/app/shared/ui/metallic-form-section/metallic-form-section.component';
import { UserApiService } from '../../services/user-api.service';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-player-settings',
  standalone: true,
  templateUrl: './player-settings.page.html',
  styleUrls: ['./player-settings.page.scss'],
  imports: [PageNavComponent, CommonModule, FormsModule, IonicModule, MetallicButtonComponent, MetallicCardComponent, MetallicFormSectionComponent],
})
export class PlayerSettingsPage {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly userApiService = inject(UserApiService);
  private readonly appToastService = inject(AppToastService);
  private readonly errorMapper = inject(ErrorMapperService);
  private readonly navigationService = inject(NavigationService);
  private readonly authService = inject(AuthService);
  private readonly alertController = inject(AlertController);
  logoutBusy = false;
  loggingOut = false;

  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly settingsTitleIconAsset = `${this.iconBase}/ic_auth_security_96.png`;
  readonly securitySectionIconAsset = `${this.iconBase}/ic_auth_security_96.png`;

  currentPassword = '';
  newPassword = '';
  confirmNewPassword = '';
  passwordChangeLoading = false;
  passwordChangeMessage: string | null = null;
  passwordChangeError: string | null = null;
  deleteConfirmation = '';
  deleteCurrentPassword = '';
  deleteLoading = false;
  deleteError: string | null = null;

  async onLogout(): Promise<void> {
    if (this.logoutBusy || this.passwordChangeLoading || this.deleteLoading) return;
    this.logoutBusy = true;
    try {
      const alert = await this.alertController.create({
        header: '¿Cerrar sesión?',
        message: 'Tendrás que volver a iniciar sesión para acceder a tu cuenta.',
        buttons: [
          { text: 'Cancelar', role: 'cancel' },
          { text: 'Cerrar sesión', role: 'confirm' },
        ],
      });
      await alert.present();
      if ((await alert.onDidDismiss()).role !== 'confirm') return;

      this.loggingOut = true;
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmNewPassword = '';
      this.deleteCurrentPassword = '';
      this.deleteConfirmation = '';
      let remotelyConfirmed = false;
      try {
        remotelyConfirmed = await this.authService.logout();
      } finally {
        await this.navigationService.goToLoginAfterLogout();
      }
      if (!remotelyConfirmed) {
        await this.appToastService.info('Sesión cerrada en este dispositivo. Revocación remota sin confirmar.');
      }
    } finally {
      this.loggingOut = false;
      this.logoutBusy = false;
    }
  }

  async onChangePassword(): Promise<void> {
    if (this.passwordChangeLoading) {
      return;
    }

    const atletaUuid = this.authSessionService.currentSession?.user?.atletaUuid;
    this.passwordChangeMessage = null;
    this.passwordChangeError = null;

    if (!atletaUuid) {
      this.passwordChangeError = 'No se encontro una sesion valida.';
      return;
    }
    if (this.currentPassword.length < 8 || this.newPassword.length < 8) {
      this.passwordChangeError = 'La contrasena actual y la nueva deben tener al menos 8 caracteres.';
      return;
    }
    if (this.newPassword.length > 100) {
      this.passwordChangeError = 'La nueva contrasena no puede superar 100 caracteres.';
      return;
    }
    if (this.newPassword !== this.confirmNewPassword) {
      this.passwordChangeError = 'La confirmacion no coincide con la nueva contrasena.';
      return;
    }
    if (this.currentPassword === this.newPassword) {
      this.passwordChangeError = 'La nueva contrasena debe ser distinta a la actual.';
      return;
    }

    this.passwordChangeLoading = true;
    try {
      await firstValueFrom(
        this.userApiService.changePassword(atletaUuid, {
          currentPassword: this.currentPassword,
          newPassword: this.newPassword,
        }),
      );
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmNewPassword = '';
      this.passwordChangeMessage = 'Contrasena actualizada correctamente.';
      await this.appToastService.success(this.passwordChangeMessage);
    } catch (error) {
      this.passwordChangeError = this.errorMapper.toUserMessage(error, 'default');
    } finally {
      this.passwordChangeLoading = false;
    }
  }

  async onDeleteAccount(): Promise<void> {
    if (this.deleteLoading) {
      return;
    }
    const atletaUuid = this.authSessionService.currentSession?.user?.atletaUuid;
    this.deleteError = null;
    if (!atletaUuid) {
      this.deleteError = 'No se encontro una sesion valida.';
      return;
    }
    if (this.deleteConfirmation !== 'ELIMINAR') {
      this.deleteError = 'Escribe ELIMINAR para confirmar esta acción.';
      return;
    }

    this.deleteLoading = true;
    try {
      await firstValueFrom(this.userApiService.deleteAccount(atletaUuid, {
        confirmation: this.deleteConfirmation,
        currentPassword: this.deleteCurrentPassword || undefined,
      }));
      this.authSessionService.clearSession();
      await this.appToastService.success('Tu cuenta fue eliminada.');
      await this.navigationService.safeNavigate(['/login']);
    } catch (error) {
      this.deleteError = this.errorMapper.toUserMessage(error, 'default');
    } finally {
      this.deleteLoading = false;
    }
  }
}
