'use client';

import dynamic from 'next/dynamic';

// the editor reads the window as it starts, so it is never rendered on the server
export const Demo = dynamic(() => import('@/demo/Player').then((m) => m.Player), { ssr: false });
