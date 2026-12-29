import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { VenueService } from '../../services/venue.service';
import { VenueSearchComponent } from './venue-search.component';

describe('VenueSearchComponent', () => {
  let fixture: ComponentFixture<VenueSearchComponent>;
  let venues: jasmine.SpyObj<VenueService>;

  beforeEach(async () => {
    venues = jasmine.createSpyObj('VenueService', ['searchVenuePage']);
    venues.searchVenuePage.and.resolveTo({ venues: [{ id: 1, name: 'Cancha', address: 'Calle', city: 'Ciudad' }], page: 0, hasMore: false });
    await TestBed.configureTestingModule({ imports: [VenueSearchComponent], providers: [
      { provide: VenueService, useValue: venues },
      { provide: NavigationService, useValue: {} },
      { provide: ActivatedRoute, useValue: { queryParamMap: of({ get: () => null }) } },
    ] }).compileComponents();
    fixture = TestBed.createComponent(VenueSearchComponent);
    fixture.detectChanges();
  });

  it('shows loading immediately and then displays the available venue', fakeAsync(() => {
    fixture.componentInstance.onOpenList();
    fixture.detectChanges();
    expect(fixture.componentInstance.isLoading).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('No hay canchas');
    tick(280); flushMicrotasks(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Cancha');
  }));

  it('ignora resultados anteriores mientras se escribe una nueva búsqueda', fakeAsync(() => {
    let resolveFirst!: (value: any) => void;
    venues.searchVenuePage.and.callFake((query) => query ? Promise.resolve({ venues: [{ id: 2, name: 'Nueva', address: 'Otra calle', city: 'Ciudad' }], page: 0, hasMore: false }) : new Promise(resolve => { resolveFirst = resolve; }));
    fixture.componentInstance.onOpenList();
    tick(280);
    fixture.componentInstance.queryForm.controls.query.setValue('Nueva');
    resolveFirst({ venues: [{ id: 1, name: 'Anterior', address: 'Calle', city: 'Ciudad' }], page: 0, hasMore: false });
    flushMicrotasks(); fixture.detectChanges();
    expect(fixture.componentInstance.isLoading).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('Calle');
    tick(280); flushMicrotasks(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nueva');
  }));
  it('cancela una búsqueda pendiente al salir', fakeAsync(() => {
    fixture.componentInstance.onOpenList();
    fixture.destroy();
    tick(280); flushMicrotasks();
    expect(venues.searchVenuePage).not.toHaveBeenCalled();
  }));
  it('deja de buscar al destruir el selector', fakeAsync(() => {
    fixture.destroy();
    fixture.componentInstance.queryForm.controls.query.setValue('Cancha');
    tick(280); flushMicrotasks();
    expect(venues.searchVenuePage).not.toHaveBeenCalled();
  }));
  it('requests the next page without accumulating the national catalog', fakeAsync(() => {
    venues.searchVenuePage.and.callFake((_query, page = 0) =>
      Promise.resolve({ venues: [{ id: page + 1, name: page ? 'Cancha siguiente' : 'Cancha inicial', address: 'Calle' }],
        page, hasMore: page === 0 }));
    fixture.componentInstance.onOpenList();
    tick(280); flushMicrotasks(); fixture.detectChanges();
    expect(fixture.componentInstance.hasMore).toBeTrue();
    fixture.componentInstance.requestPage(1);
    tick(280); flushMicrotasks(); fixture.detectChanges();
    expect(venues.searchVenuePage).toHaveBeenCalledWith('', 1);
    expect(fixture.componentInstance.venues.map(v => v.name)).toEqual(['Cancha siguiente']);
    expect(fixture.componentInstance.hasMore).toBeFalse();
  }));

  it('shows an error and allows retrying the same search', fakeAsync(() => {
    venues.searchVenuePage.and.rejectWith(new Error('offline'));
    fixture.componentInstance.onOpenList();
    tick(280); flushMicrotasks(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No se pudo buscar canchas');
    venues.searchVenuePage.and.resolveTo({ venues: [{ id: 1, name: 'Cancha', address: 'Calle', city: 'Ciudad' }], page: 0, hasMore: false });
    fixture.componentInstance.onRetry();
    tick(280); flushMicrotasks(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Cancha');
    expect(fixture.nativeElement.textContent).not.toContain('No se pudo buscar canchas');
  }));
});
