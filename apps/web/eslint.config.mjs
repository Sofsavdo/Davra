import nextVitals from 'eslint-config-next/core-web-vitals';
import root from '../../eslint.config.mjs';

const config = [
  ...root,
  ...nextVitals,
  { ignores: ['.next/**', 'playwright-report/**', 'test-results/**'] },
];

export default config;
