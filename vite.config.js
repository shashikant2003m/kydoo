import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'";
const csp = { name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] };

export default defineConfig({ base: './', plugins: [react(), csp], server: { port: 5173, strictPort: true } });
