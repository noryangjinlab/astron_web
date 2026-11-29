import path from 'node:path';
import {fileURLToPath} from 'node:url';
// The local .env can select development mode for Express; production bundles
// must still use React's production runtime.
process.env.NODE_ENV='production';
const {build}=await import('vite');
await build({configFile:path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../client/vite.config.js')});
