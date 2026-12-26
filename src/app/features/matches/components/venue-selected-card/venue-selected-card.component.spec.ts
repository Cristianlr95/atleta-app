import { VenueSelectedCardComponent } from './venue-selected-card.component';
describe('VenueSelectedCardComponent', () => {
  it('does not open a generic placeholder and accepts valid coordinates', () => {
    const card = new VenueSelectedCardComponent();
    card.venue = {id: 0, name: 'Cancha seleccionada', address: 'Cancha por definir'};
    expect(card.hasMapDestination).toBeFalse();
    const open = spyOn(window, 'open');
    card.onOpenMaps();
    expect(open).not.toHaveBeenCalled();
    card.venue.coordinates = {lat: -36.827, lng: -73.05};
    expect(card.hasMapDestination).toBeTrue();
    card.onOpenMaps();
    expect(open).toHaveBeenCalledOnceWith('https://www.google.com/maps/search/?api=1&query=-36.827,-73.05', '_blank', 'noopener');
  });
});
