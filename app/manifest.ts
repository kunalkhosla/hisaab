import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Hisaab',
    short_name: 'Hisaab',
    description:
      'Money, between the people you love. Track shared expenses with friends and family — no ads, no paywall.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#FBF6EC',
    theme_color: '#FBF6EC',
    orientation: 'portrait',
    categories: ['finance', 'productivity', 'utilities'],
    icons: [
      {
        // SVG scales — single asset covers every size. Chrome/Edge/Android
        // accept this directly; iOS 16.4+ too.
        src: '/brand/daadi-mark.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        // Maskable variant: same SVG, marked so launchers know they can
        // safely apply a circular/rounded mask without cropping content.
        src: '/brand/daadi-mark.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Add an entry',
        short_name: 'Add',
        url: '/add',
      },
      {
        name: 'Open diary',
        short_name: 'Diary',
        url: '/groups',
      },
    ],
  };
}
