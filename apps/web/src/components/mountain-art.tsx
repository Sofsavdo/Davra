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
  const id = `mt-sky-${variant}`;
  return (
    <svg viewBox="0 0 360 300" role="img" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.skyTop} />
          <stop offset="1" stopColor={p.skyBottom} />
        </linearGradient>
      </defs>
      <rect width="360" height="300" fill={`url(#${id})`} />
      <circle cx="318" cy="46" r="18" fill="#fff3b0" />
      <Cloud x={62} y={104} s={1.1} p={p} />
      <Cloud x={304} y={120} s={0.9} p={p} />

      {/* side peaks */}
      <g stroke={OUTLINE} strokeWidth="2.4" strokeLinejoin="round">
        <path d="M-10 270 L58 168 L74 182 L96 146 L168 270 Z" fill={p.shade} />
        <path d="M58 168 L74 182 L66 192 L52 180 Z" fill={p.snow} />
        <path d="M96 146 L112 168 L100 164 L90 172 Z" fill={p.snow} />
        <path d="M-10 270 L58 168 L92 270 Z" fill={p.litDeep} />
        <path d="M190 270 L262 156 L278 172 L300 138 L372 270 Z" fill={p.shade} />
        <path d="M300 138 L318 164 L304 160 L292 170 Z" fill={p.snow} />
        <path d="M262 156 L278 172 L268 182 L254 170 Z" fill={p.snow} />
        <path d="M190 270 L262 156 L240 270 Z" fill={p.shadeDeep} />
      </g>

      {/* main peak */}
      <g stroke={OUTLINE} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
        <path
          d="M180 84 L150 126 L132 150 L98 210 L40 270 L330 270 L268 214 L240 170 L214 128 Z"
          fill={p.shade}
        />
        <path
          d="M180 84 L150 126 L132 150 L98 210 L40 270 L152 270 L170 196 L176 132 Z"
          fill={p.lit}
        />
        <path d="M176 132 L170 196 L152 270 L196 270 L204 212 L190 156 Z" fill={p.litDeep} />
        <path d="M180 84 L214 128 L190 156 L176 132 Z" fill={p.shadeDeep} />
        <path d="M190 156 L204 212 L196 270 L330 270 L268 214 L240 170 L214 128 Z" fill={p.shade} />
      </g>
      <g stroke={OUTLINE} strokeWidth="2.2" strokeLinejoin="round">
        {/* snow cap */}
        <path
          d="M180 84 L150 126 L163 120 L171 138 L181 122 L192 142 L203 122 L214 128 Z"
          fill={p.snow}
        />
        <path d="M180 84 L214 128 L203 122 L192 142 L181 122 Z" fill={p.snowShade} />
        {/* snow on the ridges */}
        <path d="M132 150 L150 126 L160 150 L148 156 Z" fill={p.snow} />
        <path d="M240 170 L214 128 L230 152 L246 160 Z" fill={p.snowShade} />
        <path d="M98 210 L116 184 L124 204 Z" fill={p.snow} />
      </g>

      {/* ground, grass and pines */}
      <path
        d="M0 268 Q60 250 120 262 T240 262 T360 256 L360 300 L0 300 Z"
        fill={p.grass}
        stroke={OUTLINE}
        strokeWidth="2.4"
      />
      <path d="M30 284 Q70 274 112 284 Q70 292 30 284 Z" fill={p.grassLight} />
      <path d="M230 286 Q272 276 322 286 Q276 294 230 286 Z" fill={p.grassLight} />
      <Pine x={28} y={266} s={0.9} p={p} />
      <Pine x={48} y={270} s={0.7} p={p} />
      <Pine x={318} y={264} s={1} p={p} />
      <Pine x={340} y={268} s={0.75} p={p} />
      <Pine x={98} y={262} s={0.55} p={p} />
    </svg>
  );
}
