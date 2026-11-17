export const site = {
  name: 'ZipZapKit',
  operator: 'ZipZapKit, operated by an independent developer',
  supportEmail: 'support@zipzapkit.com',
  legal: { refundDays: 14 },
  // Search-engine ownership checks. These values are public; they appear in the home page head.
  verification: { bing: '804E6CCB056755FFFE8D8F0E0752F37F', google: '' },
  url: (import.meta.env?.PUBLIC_SITE_URL || 'https://zipzapkit.com').replace(/\/$/, ''),
};
