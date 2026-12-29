import { TestBed } from '@angular/core/testing';
import { ToastController } from '@ionic/angular';
import { AppToastService } from './app-toast.service';

function mockToast() {
  let resolveDismiss!: () => void;
  const dismissed = new Promise<void>(resolve => { resolveDismiss = resolve; });
  return {
    present: jasmine.createSpy('present').and.resolveTo(undefined),
    dismiss: jasmine.createSpy('dismiss').and.callFake(async () => { resolveDismiss(); return true; }),
    onDidDismiss: jasmine.createSpy('onDidDismiss').and.returnValue(dismissed),
    resolveDismiss,
  };
}

describe('AppToastService', () => {
  let service: AppToastService;
  let controller: jasmine.SpyObj<ToastController>;
  let first: ReturnType<typeof mockToast>;
  let second: ReturnType<typeof mockToast>;

  beforeEach(() => {
    first = mockToast();
    second = mockToast();
    controller = jasmine.createSpyObj('ToastController', ['create']);
    controller.create.and.returnValues(Promise.resolve(first as unknown as HTMLIonToastElement),
      Promise.resolve(second as unknown as HTMLIonToastElement));
    TestBed.configureTestingModule({ providers: [{provide: ToastController, useValue: controller}] });
    service = TestBed.inject(AppToastService);
  });

  it('replaces concurrent routine notices without stacking and leaves the bottom nav exposed', async () => {
    await Promise.all([service.success('Inicio'), service.info('Marcador')]);
    expect(first.dismiss).toHaveBeenCalledTimes(1);
    expect(second.present).toHaveBeenCalledTimes(1);
    expect(controller.create.calls.argsFor(1)[0]).toEqual(jasmine.objectContaining({message:'Marcador', position:'top', duration:2000}));
  });

  it('a critical error takes priority over a routine notice and cannot be replaced by success', async () => {
    await service.info('Preparando');
    await service.error('No se guardó el resultado');
    await service.success('Otra operación');
    expect(first.dismiss).toHaveBeenCalledTimes(1);
    expect(controller.create).toHaveBeenCalledTimes(2);
    expect(second.dismiss).not.toHaveBeenCalled();
    expect(controller.create.calls.argsFor(1)[0]).toEqual(jasmine.objectContaining({cssClass:'toast-error', position:'top'}));
  });

  it('does not dismiss distinct active errors before their natural dismissal', async () => {
    await service.error('Primer error');
    const waiting = service.error('Segundo error');
    await Promise.resolve();
    expect(controller.create).toHaveBeenCalledTimes(1);
    expect(first.dismiss).not.toHaveBeenCalled();
    first.resolveDismiss();
    await waiting;
    expect(controller.create).toHaveBeenCalledTimes(2);
    expect(second.present).toHaveBeenCalledTimes(1);
  });
});
