import { createRoot } from 'react-dom/client';
import { Toaster } from '@/components/ui/sonner';
import { App } from './App';
import './globals.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <Toaster position="bottom-right" />
  </>,
);
