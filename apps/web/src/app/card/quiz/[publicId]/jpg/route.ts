import sharp from 'sharp';
import { GET as renderCard } from '../[variant]/route';

// Telegram sends an inline photo (Mini App "send the card") only as JPEG, and the cards are PNG.
// This is the 1200x630 preview, converted. Same cache lifetime as the PNG.
export async function GET(req: Request, ctx: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await ctx.params;
  const png = await renderCard(req, { params: Promise.resolve({ publicId, variant: 'preview' }) });
  if (!png.ok) return png;
  const jpeg = await sharp(Buffer.from(await png.arrayBuffer()))
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 88 })
    .toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'public, max-age=300, s-maxage=86400',
    },
  });
}
