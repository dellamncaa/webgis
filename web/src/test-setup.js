import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vitest tanpa globals: bersihkan DOM setelah setiap test.
afterEach(() => cleanup());
