import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { VenueService } from '../../services/venue.service';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { PageLoadGuard } from 'src/app/core/utils/page-load-guard';
import { FieldLocationsApiService } from 'src/app/features/fields/services/field-locations-api.service';
import {
  MetallicLocationPickerComponent,
  SaveFieldLocationRequest,
  SavedFieldLocation,
} from 'src/app/shared/ui/metallic-location-picker/metallic-location-picker.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';

@Component({
  selector: 'app-venue-create-page',
  standalone: true,
  imports: [
    CommonModule,
    IonicModule,
    MetallicCardComponent,
    MetallicLocationPickerComponent,
    PageNavComponent,
  ],
  templateUrl: './venue-create.page.html',
  styleUrls: ['./venue-create.page.scss'],
})
export class VenueCreatePage {
  private readonly fieldLocationsApiService = inject(FieldLocationsApiService);
  private readonly navigationService = inject(NavigationService);
  private readonly venueService = inject(VenueService);
  private readonly route = inject(ActivatedRoute);
  private readonly enterLoadGuard = new PageLoadGuard();

  readonly titleIconAsset = 'assets/icons/atleta-raster-v1/ic_match_location_96.png';

  readonly fields = signal<SavedFieldLocation[]>([]);
  readonly loading = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly fieldsError = signal(false);
  readonly fieldsLoading = signal(false);
  readonly fieldsPage = signal(0);
  readonly fieldsHasMore = signal(false);
  private fieldsQuery = '';
  private fieldsRevision = 0;

  readonly selectedLat = signal<number | null>(null);
  readonly selectedLng = signal<number | null>(null);

  readonly hasCoordinates = computed(() => this.selectedLat() !== null && this.selectedLng() !== null);

  ionViewWillEnter(): void {
    void this.enterLoadGuard.runSingle(() => this.loadFields());
  }

  async onSaveField(payload: SaveFieldLocationRequest): Promise<void> {
    this.loading.set(true);
    this.saveError.set(null);

    try {
      const created = await firstValueFrom(this.fieldLocationsApiService.createFieldLocation(payload));
      this.venueService.clear();
      await this.onUseSavedField(created.id);
    } catch {
      this.saveError.set('No se pudo guardar la cancha. Revisa los datos e intenta nuevamente.');
    } finally {
      this.loading.set(false);
    }
  }

  onCoordinatesChange(coords: { lat: number; lng: number }): void {
    this.selectedLat.set(coords.lat);
    this.selectedLng.set(coords.lng);
  }

  async onUseSavedField(id: number): Promise<void> {
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    // The existing creation flow is the only supported return destination.
    const destination = returnTo === '/matches/create' ? returnTo : '/matches/create';
    await this.navigationService.safeNavigateByUrl(`${destination}?venueCreated=${id}`);
  }

  async onCatalogSearch(query: string): Promise<void> {
    this.fieldsQuery = query.trim();
    await this.loadFields(0);
  }

  async loadFields(page = this.fieldsPage()): Promise<void> {
    const revision = ++this.fieldsRevision;
    this.fieldsError.set(false);
    this.fieldsLoading.set(true);
    const result = await firstValueFrom(
      this.fieldLocationsApiService.searchCatalog(this.fieldsQuery, page).pipe(
        timeout(4000),
        catchError(() => of(null)),
      ),
    );
    if (revision !== this.fieldsRevision) return;
    this.fieldsLoading.set(false);
    if (result === null) {
      this.fieldsError.set(true);
      return;
    }
    this.fieldsPage.set(result.page);
    this.fieldsHasMore.set(result.hasMore);
    this.fields.set(result.items.map((item) => ({
      id: item.id,
      nombre: item.nombre,
      direccion: item.direccion,
      ciudad: item.ciudad,
      latitud: Number(item.latitud),
      longitud: Number(item.longitud),
      activo: item.activo,
      source: item.source,
    })));
  }
}
