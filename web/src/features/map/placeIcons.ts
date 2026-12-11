import type { Place, PlaceCategory, TransportMode } from '../../shared/data/places';
import type { IconName } from '../../shared/ui/Icon';

/** Icon for each place category, shared by the map pins, the chips and the list. */
export const PLACE_ICON: Readonly<Record<PlaceCategory, IconName>> = {
  ghat: 'ghats',
  temple: 'temple',
  hospital: 'hospital',
  food: 'food',
  stay: 'bed',
  transport: 'travel',
};

const MODE_ICON: Readonly<Record<TransportMode, IconName>> = {
  rail: 'train',
  air: 'plane',
  bus: 'bus',
};

/** Icon for one place: a train, plane or bus for travel places, else its category's icon. */
export function placeIcon(place: Pick<Place, 'category' | 'mode'>): IconName {
  return place.mode === undefined ? PLACE_ICON[place.category] : MODE_ICON[place.mode];
}
