/** Cartoon mountain art (flat vector, dark outline): three palettes, picked per owner. */

interface Palette {
  skyTop: string;
  skyBottom: string;
  lit: string;
  litDeep: string;
  shade: string;
  shadeDeep: string;
  snow: string;
  snowShade: string;
  cloud: string;
  cloudShade: string;
  grass: string;
  grassLight: string;
  pine: string;
}

const PALETTES: Palette[] = [
  {
    skyTop: '#8fd3ff',
    skyBottom: '#e9f7ff',
    lit: '#e8996a',
    litDeep: '#c9744c',
    shade: '#8a5a8e',
    shadeDeep: '#6a4378',
    snow: '#ffffff',
    snowShade: '#a9d8ff',
    cloud: '#ffffff',
    cloudShade: '#bfe3ff',
    grass: '#6bb44a',
    grassLight: '#9bd45f',
    pine: '#2f7d4a',
  },
  {
    skyTop: '#ffb8a1',
    skyBottom: '#ffe9c9',
    lit: '#d9788c',
    litDeep: '#b85a76',
    shade: '#5d4a96',
    shadeDeep: '#443672',
    snow: '#fff6fa',
    snowShade: '#f0b8d6',
    cloud: '#fff1e0',
    cloudShade: '#ffc9b0',
    grass: '#5aa86b',
    grassLight: '#8fd18a',
    pine: '#276b50',
  },
  {
    skyTop: '#a6e6c8',
    skyBottom: '#f0fbf2',
    lit: '#b9ad78',
    litDeep: '#968a58',
    shade: '#58795a',
    shadeDeep: '#3f5d46',
    snow: '#ffffff',
    snowShade: '#bfe9e0',
    cloud: '#ffffff',
    cloudShade: '#c8ecd9',
    grass: '#5fae45',
    grassLight: '#a3d85c',
    pine: '#2c7444',
  },
];

export const MOUNTAIN_VARIANTS = PALETTES.length;

/** Same owner, same mountain — different owners get different looks. */
export function variantFor(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % PALETTES.length;
}

const OUTLINE = '#2b2140';

function Cloud({ x, y, s, p }: { x: number; y: number; s: number; p: Palette }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="8" rx="34" ry="11" fill={p.cloudShade} />
      <circle cx="-16" cy="2" r="13" fill={p.cloud} />
      <circle cx="2" cy="-6" r="17" fill={p.cloud} />
      <circle cx="20" cy="1" r="13" fill={p.cloud} />
      <rect x="-30" y="2" width="60" height="9" rx="4" fill={p.cloud} />
    </g>
  );
}

function Pine({ x, y, s, p }: { x: number; y: number; s: number; p: Palette }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke={OUTLINE} strokeWidth="1.6">
      <rect x="-2" y="-2" width="4" height="8" fill="#6b4a2f" />
      <path
        d="M0 -34 L11 -14 L5 -14 L14 2 L-14 2 L-5 -14 L-11 -14 Z"
        fill={p.pine}
        strokeLinejoin="round"
      />
    </g>
  );
}

export function MountainArt({ variant }: { variant: number }) {
  const p = PALETTES[variant % PALETTES.length]!;
  const v = variant % PALETTES.length;
  const sky = `mt-sky-${v}`;
  const lit = `mt-lit-${v}`;
  const shade = `mt-shade-${v}`;
  const snow = `mt-snow-${v}`;
  const O = { stroke: OUTLINE, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg viewBox="0 0 360 300" role="img" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.skyTop} />
          <stop offset="1" stopColor={p.skyBottom} />
        </linearGradient>
        <linearGradient id={lit} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor={p.lit} />
          <stop offset="1" stopColor={p.litDeep} />
        </linearGradient>
        <linearGradient id={shade} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0" stopColor={p.shade} />
          <stop offset="1" stopColor={p.shadeDeep} />
        </linearGradient>
        <linearGradient id={snow} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.snow} />
          <stop offset="1" stopColor={p.snowShade} />
        </linearGradient>
      </defs>
      <rect width="360" height="300" fill={`url(#${sky})`} />
      <circle cx="320" cy="44" r="18" fill="#fff3b0" />
      <Cloud x={58} y={96} s={1.15} p={p} />
      <Cloud x={306} y={112} s={0.95} p={p} />
      <Cloud x={190} y={52} s={0.7} p={p} />

      {/* left side peak */}
      <g {...O} strokeWidth="2.4">
        <path
          d="M-10 270 L40 178 L50 184 L72 150 L82 158 L96 138 L108 170 L150 270 Z"
          fill={`url(#${shade})`}
        />
        <path d="M-10 270 L40 178 L50 184 L72 150 L84 200 L70 270 Z" fill={`url(#${lit})`} />
        <path d="M96 138 L108 170 L100 166 L94 176 L88 164 Z" fill={`url(#${snow})`} />
        <path d="M72 150 L82 158 L74 160 L68 170 L60 164 Z" fill={`url(#${snow})`} />
      </g>
      {/* right side peak */}
      <g {...O} strokeWidth="2.4">
        <path
          d="M210 270 L262 168 L272 176 L296 134 L308 150 L322 140 L372 270 Z"
          fill={`url(#${shade})`}
        />
        <path d="M210 270 L262 168 L272 176 L296 134 L286 210 L270 270 Z" fill={`url(#${lit})`} />
        <path d="M296 134 L308 150 L300 148 L292 160 L286 148 Z" fill={`url(#${snow})`} />
        <path d="M322 140 L334 160 L324 156 L316 166 Z" fill={`url(#${snow})`} />
      </g>

      <g transform="translate(180 270) scale(1.32 0.9) translate(-180 -270)">
        {/* main peak: silhouette with notches, lit and shaded faces */}
        <g {...O} strokeWidth="2.8">
          <path
            d="M180 58 L166 88 L171 92 L150 118 L157 122 L128 160 L135 164 L96 214 L58 270 L316 270 L270 216 L233 172 L239 168 L208 132 L214 128 L193 96 L197 92 Z"
            fill={`url(#${shade})`}
          />
          <path
            d="M180 58 L166 88 L171 92 L150 118 L157 122 L128 160 L135 164 L96 214 L58 270 L152 270 L160 214 L171 160 L177 112 Z"
            fill={`url(#${lit})`}
          />
          {/* central crease and sub-facets */}
          <path
            d="M180 58 L177 112 L171 160 L160 214 L152 270 L180 270 L188 214 L190 160 L188 112 Z"
            fill={p.litDeep}
          />
          <path d="M135 164 L171 160 L160 214 L96 214 Z" fill={p.litDeep} opacity="0.55" />
          <path d="M157 122 L177 112 L171 160 L135 164 Z" fill={p.lit} opacity="0.9" />
          <path
            d="M190 160 L233 172 L270 216 L316 270 L180 270 L188 214 Z"
            fill={p.shadeDeep}
            opacity="0.6"
          />
          <path d="M188 112 L214 128 L239 168 L190 160 Z" fill={p.shade} opacity="0.9" />
        </g>
        {/* snow: cap with jagged edge plus fingers down the ridges */}
        <g {...O} strokeWidth="2.2">
          <path
            d="M180 58 L166 88 L171 92 L150 118 L158 114 L164 130 L173 112 L177 126 L181 100 Z"
            fill={`url(#${snow})`}
          />
          <path
            d="M180 58 L181 100 L186 134 L191 120 L199 140 L206 124 L214 128 L193 96 L197 92 Z"
            fill={p.snowShade}
          />
          <path d="M157 122 L128 160 L142 152 L146 168 L156 142 Z" fill={`url(#${snow})`} />
          <path d="M135 164 L112 196 L126 188 L128 202 L136 180 Z" fill={`url(#${snow})`} />
          <path d="M214 128 L239 168 L226 160 L224 176 L212 148 L208 132 Z" fill={p.snowShade} />
          <path d="M239 172 L262 204 L250 198 L250 212 L240 190 Z" fill={p.snowShade} />
        </g>
        {/* crease lines */}
        <g stroke={OUTLINE} strokeWidth="1.5" fill="none" strokeLinecap="round" opacity="0.7">
          <path d="M150 190 L158 176 M120 214 L132 198 M200 196 L210 184 M226 214 L236 204 M170 222 L166 238" />
        </g>
      </g>

      {/* foothills, boulders, grass and pines */}
      <g {...O} strokeWidth="2.4">
        <path d="M70 270 L96 240 L118 234 L140 246 L150 270 Z" fill={`url(#${lit})`} />
        <path d="M96 240 L118 234 L112 250 L100 252 Z" fill={p.lit} />
        <path d="M222 270 L240 246 L262 240 L286 252 L300 270 Z" fill={`url(#${shade})`} />
        <path d="M0 268 Q60 250 120 262 T240 262 T360 256 L360 300 L0 300 Z" fill={p.grass} />
      </g>
      <path d="M30 284 Q70 274 112 284 Q70 292 30 284 Z" fill={p.grassLight} />
      <path d="M230 286 Q272 276 322 286 Q276 294 230 286 Z" fill={p.grassLight} />
      <Pine x={22} y={268} s={1} p={p} />
      <Pine x={44} y={272} s={0.75} p={p} />
      <Pine x={64} y={268} s={0.6} p={p} />
      <Pine x={300} y={266} s={0.7} p={p} />
      <Pine x={322} y={266} s={1.05} p={p} />
      <Pine x={344} y={270} s={0.8} p={p} />
    </svg>
  );
}
