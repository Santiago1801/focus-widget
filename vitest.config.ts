import { defineConfig } from 'vitest/config';

// A zone with daylight saving, so day arithmetic is tested against it.
process.env.TZ = 'America/New_York';

export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' } });
