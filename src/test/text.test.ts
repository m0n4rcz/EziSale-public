import { expect, test } from 'vitest';
import { normalizeSearchText, repairMojibake } from '../lib/text';

test('repairs common mojibake vietnamese strings before searching', () => {
  expect(repairMojibake('Keo chÃ  ron Weber 1kg')).toBe('Keo chà ron Weber 1kg');
});

test('normalizes vietnamese text for tolerant search', () => {
  expect(normalizeSearchText('  Gạch 30x60  ')).toBe('gach 30x60');
  expect(normalizeSearchText('Keo chÃ  ron Weber 1kg')).toContain('cha ron weber');
});
