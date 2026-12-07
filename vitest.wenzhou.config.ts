import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['electron/wenzhou/**/*.test.ts', 'src/wenzhou/**/*.test.ts'], environment: 'node' } })
