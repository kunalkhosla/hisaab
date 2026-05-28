/* eslint-disable react/no-unknown-property */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

// Standard OG image size — matches what WhatsApp / iMessage / Twitter expect.
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Hisaab — money, between the people you love';
export const dynamic = 'force-static';

// Heritage palette (canonical brand for unauth/external surfaces).
const BG = '#FBF6EC';
const INK = '#112341';
const INK_MUTED = '#1B3358';
const MUTED = '#7A8DA3';
const MARIGOLD = '#E58020';
const PEACOCK = '#1F6E66';

export default async function Image() {
  // Bundle Noto Sans Devanagari Medium — Satori's dynamic Google Fonts
  // fetch returns a font without proper Indic shaping tables, which
  // mis-positions the choti-i (ि) matra in हिसाब.
  const devaFont = await readFile(
    join(process.cwd(), 'public/fonts/noto-sans-devanagari-500.ttf'),
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: BG,
          backgroundImage: `radial-gradient(80% 60% at 100% 0%, rgba(229,128,32,0.10), transparent 60%), radial-gradient(60% 50% at 0% 100%, rgba(27,51,88,0.06), transparent 60%)`,
          color: INK,
          fontFamily: 'sans-serif',
          padding: '88px 100px',
          position: 'relative',
        }}
      >
        {/* Centered composition. Everything important lives in the
            middle so WhatsApp's square-thumbnail crop still shows
            wordmark + 'Est. by Badi Mummy' + headline. */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            textAlign: 'center',
          }}
        >
          {/* wordmark — Hisaab + हिसाब */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 28 }}>
            <div
              style={{
                fontSize: 200,
                fontWeight: 600,
                lineHeight: 1,
                letterSpacing: -4,
                color: INK,
              }}
            >
              Hisaab
            </div>
            <div
              style={{
                fontFamily: 'Noto Sans Devanagari',
                fontSize: 88,
                color: MARIGOLD,
                fontWeight: 500,
                lineHeight: 1,
              }}
            >
              हिसाब
            </div>
          </div>

          {/* Est. by Badi Mummy — front-and-center, between wordmark + headline */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              marginTop: 28,
              color: MUTED,
              fontSize: 22,
              letterSpacing: 4,
              textTransform: 'uppercase',
            }}
          >
            <div style={{ width: 60, height: 1, background: INK_MUTED, opacity: 0.3 }} />
            <div style={{ width: 10, height: 10, background: MARIGOLD, transform: 'rotate(45deg)' }} />
            <span>Est. by Badi Mummy</span>
            <div style={{ width: 10, height: 10, background: MARIGOLD, transform: 'rotate(45deg)' }} />
            <div style={{ width: 60, height: 1, background: INK_MUTED, opacity: 0.3 }} />
          </div>

          <div
            style={{
              fontSize: 42,
              color: INK_MUTED,
              marginTop: 28,
              maxWidth: 980,
              lineHeight: 1.15,
            }}
          >
            Money, between the people you love.
          </div>
        </div>

        {/* footer brand line — non-critical (may be cropped in compact previews) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            fontSize: 24,
            color: MUTED,
          }}
        >
          <span>no ads · no paywall · self-hosted</span>
          <span style={{ fontSize: 28, color: PEACOCK, fontWeight: 500 }}>Hisaab</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Noto Sans Devanagari', data: devaFont, weight: 500, style: 'normal' },
      ],
    },
  );
}
