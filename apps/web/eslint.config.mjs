import nextVitals from 'eslint-config-next/core-web-vitals';
import root from '../../eslint.config.mjs';

const config = [
  ...root,
  ...nextVitals,
  { ignores: ['.next/**', 'playwright-report/**', 'test-results/**'] },
  {
    // Generated art is pre-sized WebP in /public/art with explicit width/height; next/image's
    // optimizer would add a server round trip in the Mini App for no gain.
    rules: { '@next/next/no-img-element': 'off' },
  },
];

export default config;
