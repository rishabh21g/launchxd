import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

// /demo and /stage are the live pictures on the page; they carry their own noindex
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/' }, sitemap: `${SITE.url}/sitemap.xml` };
}
