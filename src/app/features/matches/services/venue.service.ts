import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { CreateFieldLocationRequest, FieldCatalogPage, FieldLocation } from 'src/app/features/fields/models/field-location.models';
import { FieldLocationsApiService } from 'src/app/features/fields/services/field-locations-api.service';
import { Venue } from '../models/progressive-match.models';

export interface VenuePage {
  venues: Venue[];
  page: number;
  hasMore: boolean;
}

@Injectable({ providedIn: 'root' })
export class VenueService {
  private readonly fieldLocationsApiService = inject(FieldLocationsApiService);
  private readonly requestTimeoutMs = 4000;
  private readonly cacheTtlMs = 30000;
  private readonly cache = new Map<string, { result: FieldCatalogPage; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<FieldCatalogPage>>();
  private revision = 0;

  clear(): void {
    this.revision++;
    this.cache.clear();
    this.inFlight.clear();
  }

  async getActiveVenues(): Promise<Venue[]> {
    return (await this.searchVenuePage('')).venues;
  }

  async searchVenues(query: string): Promise<Venue[]> {
    return (await this.searchVenuePage(query)).venues;
  }

  async searchVenuePage(query: string, page = 0): Promise<VenuePage> {
    const result = await this.fetchPage(query, page);
    return { venues: result.items.map((field) => this.mapFieldToVenue(field)), page: result.page, hasMore: result.hasMore };
  }

  async getVenueById(id: number): Promise<Venue | null> {
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const revision = this.revision;
    // Look up historical and paginated fields by key instead of downloading the catalog.
    for (const { result, expiresAt } of this.cache.values()) {
      if (expiresAt < Date.now()) continue;
      const found = result.items.find((item) => item.id === id);
      if (found) return this.mapFieldToVenue(found);
    }
    try {
      const field = await firstValueFrom(this.fieldLocationsApiService.getFieldLocation(id).pipe(timeout(this.requestTimeoutMs)));
      return revision === this.revision && field ? this.mapFieldToVenue(field) : null;
    } catch {
      return null;
    }
  }

  async getVenueByCoordinates(lat: number, lng: number): Promise<Venue | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    const revision = this.revision;
    try {
      const field = await firstValueFrom(this.fieldLocationsApiService.getNearbyField(lat, lng).pipe(timeout(this.requestTimeoutMs)));
      return revision === this.revision && field ? this.mapFieldToVenue(field) : null;
    } catch {
      return null;
    }
  }

  async createVenue(input: { name: string; address: string; city: string; lat?: number; lng?: number }): Promise<Venue> {
    const revision = this.revision;
    // Do not silently assign a real address to synthetic coordinates.
    if (input.lat === undefined || input.lng === undefined || !Number.isFinite(input.lat) || !Number.isFinite(input.lng)
        || Math.abs(input.lat) > 90 || Math.abs(input.lng) > 180 || !input.city.trim()) {
      throw new Error('Selecciona la comuna y las coordenadas reales de la cancha.');
    }
    const payload: CreateFieldLocationRequest = {
      nombre: input.name.trim(),
      direccion: input.address.trim(),
      ciudad: input.city.trim(),
      latitud: input.lat,
      longitud: input.lng,
      activo: true,
    };
    const created = await firstValueFrom(this.fieldLocationsApiService.createFieldLocation(payload).pipe(timeout(this.requestTimeoutMs)));
    if (revision !== this.revision) throw new Error('La sesión ha cambiado.');
    this.clear();
    return this.mapFieldToVenue(created);
  }

  private fetchPage(query: string, page: number): Promise<FieldCatalogPage> {
    const trimmed = query.trim();
    const key = JSON.stringify([trimmed.toLowerCase(), page]);
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt >= Date.now()) return Promise.resolve(cached.result);
    if (cached) this.cache.delete(key);
    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const revision = this.revision;
    const request = firstValueFrom(
      this.fieldLocationsApiService.searchCatalog(trimmed, page).pipe(timeout(this.requestTimeoutMs))
    ).then((result) => {
      if (revision !== this.revision) throw new Error('La sesión ha cambiado.');
      this.cache.set(key, { result, expiresAt: Date.now() + this.cacheTtlMs });
      // Keep only the most recent 24 result pages, not the national dataset.
      while (this.cache.size > 24) {
        const oldest = this.cache.keys().next().value;
        if (oldest === undefined) break;
        this.cache.delete(oldest);
      }
      return result;
    }).finally(() => {
      if (this.inFlight.get(key) === request) this.inFlight.delete(key);
    });
    this.inFlight.set(key, request);
    return request;
  }

  private mapFieldToVenue(field: FieldLocation): Venue {
    const lat = Number(field.latitud);
    const lng = Number(field.longitud);
    return {
      id: field.id,
      name: field.nombre,
      address: field.direccion,
      city: field.ciudad,
      coordinates: Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined,
      catalogSource: field.source,
      catalogAccess: field.access,
      catalogSourceDate: field.sourceDate,
    };
  }
}
