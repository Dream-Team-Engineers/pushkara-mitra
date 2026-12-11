import { describe, expect, it } from 'vitest';
import { PLACE_CATEGORIES } from '../../shared/data/places';
import { PLACE_ICON, placeIcon } from './placeIcons';
import { filterFromHash } from './Screen';

describe('travel places on the map', () => {
  it('gives every category an icon, and travel places a train, plane or bus', () => {
    for (const category of PLACE_CATEGORIES) expect(PLACE_ICON[category], category).toBeTruthy();
    expect(placeIcon({ category: 'transport', mode: 'rail' })).toBe('train');
    expect(placeIcon({ category: 'transport', mode: 'air' })).toBe('plane');
    expect(placeIcon({ category: 'transport', mode: 'bus' })).toBe('bus');
    expect(placeIcon({ category: 'temple' })).toBe(PLACE_ICON.temple);
  });

  it('opens on the kind of place named in the address, else the first view', () => {
    expect(filterFromHash('#/map?show=transport')).toBe('transport');
    expect(filterFromHash('#/map?show=hospital&x=1')).toBe('hospital');
    expect(filterFromHash('#/map?show=casino')).toBe('main');
    expect(filterFromHash('#/map')).toBe('main');
    expect(filterFromHash('')).toBe('main');
  });
});
