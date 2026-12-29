import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { localApiDevPlugin } from './dev/apiMiddleware.js';

export default defineConfig({
  plugins: [react(), localApiDevPlugin()],
});
