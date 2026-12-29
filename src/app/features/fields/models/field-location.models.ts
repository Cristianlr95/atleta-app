export interface FieldLocation {
  id: number;
  nombre: string;
  direccion: string;
  ciudad: string;
  latitud: number;
  longitud: number;
  activo: boolean;
  createdAt: string;
  updatedAt: string | null;
  // Optional for older field responses; origin is not a reservation or verification.
  source?: 'OSM' | 'COMMUNITY' | 'LEGACY';
  sourceId?: string | null;
  sourceUrl?: string | null;
  sourceDate?: string | null;
  verification?: 'LISTED_NOT_VERIFIED' | 'USER_ADDED' | 'UNKNOWN';
  access?: 'PUBLIC' | 'PERMISSIVE' | 'CUSTOMERS' | 'UNKNOWN';
  availability?: 'UNKNOWN';

}

export interface FieldCatalogPage {
  items: FieldLocation[];
  page: number;
  size: number;
  hasMore: boolean;
}

export interface CreateFieldLocationRequest {
  nombre: string;
  direccion: string;
  ciudad: string;
  latitud: number;
  longitud: number;
  activo?: boolean;
}

export interface UpdateFieldLocationRequest extends CreateFieldLocationRequest {
  activo: boolean;
}
