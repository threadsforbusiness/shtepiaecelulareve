export const SITE_URL = 'https://www.shtepiaecelulareve.al';

export function absoluteProductUrl(slug: string): string {
  return `${SITE_URL}/product/${slug}`;
}
