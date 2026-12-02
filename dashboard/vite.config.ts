import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The dashboard shares design tokens and clinical wording with the phone app (../src): one source for both.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
});
