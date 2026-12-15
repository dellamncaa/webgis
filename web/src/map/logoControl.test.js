import { describe, it, expect } from 'vitest';
import { createLogoControl } from './logoControl.js';

describe('createLogoControl', () => {
  it('onAdd mengembalikan elemen logo iClient, onRemove melepasnya tanpa error', () => {
    const ctrl = createLogoControl();
    const parent = document.createElement('div');
    const el = ctrl.onAdd({});
    parent.appendChild(el);
    expect(el.className).toContain('iclient-logo');
    expect(() => ctrl.onRemove({})).not.toThrow();
    expect(parent.contains(el)).toBe(false);
  });

  it('onRemove sebelum onAdd tidak error (peta dilepas lebih cepat)', () => {
    expect(() => createLogoControl().onRemove({})).not.toThrow();
  });
});
