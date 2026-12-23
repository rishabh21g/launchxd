import type { Metadata } from 'next';
import { Stage } from './Stage';

export const metadata: Metadata = { title: 'Demo film', robots: { index: false }, alternates: { canonical: null } };
export default function Page() {
  return <Stage />;
}
