// The app's own screens, built from the editor's components and colours. Its packages are used too, so there is one React.
import { createRequire } from 'node:module';
import path from 'node:path';

const here = import.meta.dirname;
const editor = path.resolve(here, '../../editor');
const need = createRequire(path.join(editor, 'package.json'));
const [tailwindcss, react] = ['@tailwindcss/vite', '@vitejs/plugin-react'].map((n) => need(n).default ?? need(n));

export default {
  root: here,
  publicDir: path.join(editor, 'public'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: '@', replacement: path.join(editor, 'src') },
      { find: /^(react|react-dom|sonner|@tabler\/icons-react)(\/.*)?$/, replacement: `${path.join(editor, 'node_modules')}/$1$2` },
    ],
  },
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
};
