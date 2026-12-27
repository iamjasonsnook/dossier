import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // public/wasm holds pdf.js's pre-built WebAssembly fallback bundles, vendored
  // verbatim. Linting third-party minified output buried our own handful of
  // findings under ~3,000 meaningless ones.
  globalIgnores(['dist', 'public/wasm']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    // Tests and their helpers run in node, not the browser: they read PDF
    // bytes with Buffer and inflate streams with node:zlib. Linting them
    // against browser globals reports those as undefined.
    files: ['**/*.test.js', 'src/lib/testutil.js'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
])
