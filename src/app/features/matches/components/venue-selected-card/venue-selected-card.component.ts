import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import { Venue } from '../../models/progressive-match.models';

@Component({
  selector: 'app-venue-selected-card',
  standalone: true,
  imports: [CommonModule, MetallicButtonComponent],
  templateUrl: './venue-selected-card.component.html',
  styleUrls: ['./venue-selected-card.component.scss'],
})
export class VenueSelectedCardComponent {
  @Input() venue: Venue | null = null;

  get validCoordinates(): boolean {
    const point = this.venue?.coordinates;
    return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
      Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
  }
  get mapQuery(): string {
    if (!this.venue) return '';
    const useful = (value: string) => !!value.trim() && !/^(sin (direcci[oó]n|ciudad)|cancha (por definir|seleccionada)|por definir)$/i.test(value.trim());
    const address = this.venue.address || '';
    const name = this.venue.name || '';
    const location = useful(address) ? address : useful(name) ? name : '';
    const city = this.venue.city || '';
    return location ? [location, useful(city) ? city : ''].filter(Boolean).join(', ') : '';
  }
  get hasMapDestination(): boolean { return this.validCoordinates || !!this.mapQuery; }
  onOpenMaps(): void {
    if (!this.venue || !this.hasMapDestination) {
      return;
    }

    const query = this.mapQuery;
    const hasCoordinates = this.validCoordinates;
    const url = hasCoordinates
      ? `https://www.google.com/maps/search/?api=1&query=${this.venue.coordinates?.lat},${this.venue.coordinates?.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

    window.open(url, '_blank', 'noopener');
  }
}
