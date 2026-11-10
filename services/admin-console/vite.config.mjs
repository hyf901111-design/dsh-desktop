import { defineConfig } from 'vite'
export default defineConfig({root:new URL('./ui',import.meta.url).pathname,build:{outDir:new URL('./dist',import.meta.url).pathname,emptyOutDir:true},server:{host:'127.0.0.1'}})
