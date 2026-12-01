import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { backend } from './server/backend';
export default defineConfig({plugins:[react(),{name:'gringoss-backend',configureServer(server){server.middlewares.use(backend(cleanup=>server.httpServer?.once('close',cleanup)));},configurePreviewServer(server){server.middlewares.use(backend(cleanup=>server.httpServer?.once('close',cleanup)));}}],server:{port:5173,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/data/**','**/server/**']}}});
