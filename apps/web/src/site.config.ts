export const site = {
  name: 'ZipZapKit',
  operator: 'ZipZapKit, operated by an independent developer',
  supportEmail: 'support@zipzapkit.com',
  legal: { refundDays: 14 },
  url: (import.meta.env?.PUBLIC_SITE_URL || 'https://zipzapkit.com').replace(/\/$/, ''),
};
