import { defineConfig } from 'orval';

export default defineConfig({
  kinchan: {
    input: '../backend/openapi.yaml',
    output: {
      client: 'fetch',
      mode: 'split',
      target: 'src/api/generated/kinchan.ts',
      schemas: 'src/api/generated/model',
      clean: true,
      baseUrl: { getBaseUrlFromSpecification: true },
    },
  },
});
