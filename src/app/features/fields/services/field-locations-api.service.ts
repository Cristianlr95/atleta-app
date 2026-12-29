import { Injectable } from '@angular/core';
import { API_ENDPOINTS } from 'src/app/core/constants/api-endpoints';
import { ApiService } from 'src/app/core/services/api.service';
import {
  CreateFieldLocationRequest,
  FieldLocation,
  FieldCatalogPage,
  UpdateFieldLocationRequest,
} from '../models/field-location.models';

@Injectable({ providedIn: 'root' })
export class FieldLocationsApiService extends ApiService {
  getFieldLocations(ciudad?: string, soloActivas = true) {
    return this.get<FieldLocation[]>(API_ENDPOINTS.fields.base, {
      params: {
        ciudad: ciudad?.trim() || undefined,
        soloActivas,
      },
    });
  }

  searchCatalog(query = '', page = 0, size = 20, ciudad?: string) {
    return this.get<FieldCatalogPage>(`${API_ENDPOINTS.fields.base}/search`, {
      params: { q: query.trim() || undefined, ciudad: ciudad?.trim() || undefined, page, size, soloActivas: true },
    });
  }

  getFieldLocation(id: number) {
    return this.get<FieldLocation>(`${API_ENDPOINTS.fields.base}/${id}`);
  }

  getNearbyField(lat: number, lng: number) {
    return this.get<FieldLocation | null>(`${API_ENDPOINTS.fields.base}/nearby`, { params: { lat, lng } });
  }

  createFieldLocation(payload: CreateFieldLocationRequest) {
    return this.post<FieldLocation, CreateFieldLocationRequest>(API_ENDPOINTS.fields.base, payload);
  }

  updateFieldLocation(id: number, payload: UpdateFieldLocationRequest) {
    return this.put<FieldLocation, UpdateFieldLocationRequest>(`${API_ENDPOINTS.fields.base}/${id}`, payload);
  }
}
