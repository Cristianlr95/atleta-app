import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { FieldCatalogPage, FieldLocation } from 'src/app/features/fields/models/field-location.models';
import { FieldLocationsApiService } from 'src/app/features/fields/services/field-locations-api.service';
import { VenueService } from './venue.service';

describe('VenueService national catalog', () => {
  let service: VenueService;
  let api: jasmine.SpyObj<FieldLocationsApiService>;
  const field: FieldLocation = {
    id: 1, nombre: 'Cancha Norte', direccion: 'Av Norte 123', ciudad: 'Concepción',
    latitud: -36.82, longitud: -73.05, activo: true, createdAt: '', updatedAt: null,
    source: 'OSM', access: 'UNKNOWN', availability: 'UNKNOWN',
  };
  const page: FieldCatalogPage = { items: [field], page: 0, size: 20, hasMore: true };

  beforeEach(() => {
    api = jasmine.createSpyObj('FieldLocationsApiService', [
      'searchCatalog', 'getFieldLocation', 'getNearbyField', 'getFieldLocations', 'createFieldLocation',
    ]);
    api.searchCatalog.and.returnValue(of(page));
    api.getFieldLocation.and.returnValue(of(field));
    api.getNearbyField.and.returnValue(of(field));
    TestBed.configureTestingModule({ providers: [VenueService, { provide: FieldLocationsApiService, useValue: api }] });
    service = TestBed.inject(VenueService);
  });

  it('maps catalog metadata and searches on the server, without downloading every field', async () => {
    const result = await service.searchVenuePage(' norte ');
    expect(api.searchCatalog).toHaveBeenCalledOnceWith('norte', 0);
    expect(api.getFieldLocations).not.toHaveBeenCalled();
    expect(result.hasMore).toBeTrue();
    expect(result.venues[0].name).toBe('Cancha Norte');
    expect(result.venues[0].catalogSource).toBe('OSM');
    expect(result.venues[0].coordinates?.lat).toBe(-36.82);
  });

  it('requests and caches distinct pages, coalescing simultaneous identical searches', async () => {
    const deferred = new Subject<FieldCatalogPage>();
    api.searchCatalog.and.returnValue(deferred);
    const first = service.searchVenuePage('norte', 1);
    const second = service.searchVenuePage('norte', 1);
    deferred.next({ ...page, page: 1, hasMore: false });
    deferred.complete();
    expect(await first).toEqual(await second);
    expect((await service.searchVenuePage('norte', 1)).page).toBe(1);
    expect(api.searchCatalog).toHaveBeenCalledOnceWith('norte', 1);
  });

  it('resolves an uncached ID and nearby coordinates directly', async () => {
    expect((await service.getVenueById(1))?.id).toBe(1);
    expect((await service.getVenueByCoordinates(-36.82, -73.05))?.id).toBe(1);
    expect(api.getFieldLocation).toHaveBeenCalledOnceWith(1);
    expect(api.getNearbyField).toHaveBeenCalledOnceWith(-36.82, -73.05);
    expect(api.searchCatalog).not.toHaveBeenCalled();
  });

  it('clears stale in-flight results on session change', async () => {
    const deferred = new Subject<FieldCatalogPage>();
    api.searchCatalog.and.returnValue(deferred);
    const pending = service.searchVenuePage('norte');
    const rejection = expectAsync(pending).toBeRejectedWithError('La sesión ha cambiado.');
    service.clear();
    deferred.next(page);
    deferred.complete();
    await rejection;
    api.searchCatalog.and.returnValue(of(page));
    await service.searchVenuePage('norte');
    expect(api.searchCatalog).toHaveBeenCalledTimes(2);
  });

  it('reports a failed venue lookup instead of treating it as an empty list', async () => {
    api.searchCatalog.and.returnValue(throwError(() => new Error('offline')));
    await expectAsync(service.getActiveVenues()).toBeRejected();
  });

  it('rejects fake coordinates rather than assigning default Concepción coordinates', async () => {
    await expectAsync(service.createVenue({ name: 'Cancha', address: 'Calle', city: 'Santiago' })).toBeRejected();
    expect(api.createFieldLocation).not.toHaveBeenCalled();
  });
});
