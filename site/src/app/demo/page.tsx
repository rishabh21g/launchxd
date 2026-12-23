import type { Metadata } from 'next';
import { Demo } from './Demo';

export const metadata: Metadata = { title: 'Editor demo', robots: { index: false }, alternates: { canonical: null } };
export default function Page() {
  return <Demo />;
}
