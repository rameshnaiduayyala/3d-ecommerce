import {defineConfig,loadEnv} from 'vite';
import {checkoutMiddleware} from './server/http.js';
export default defineConfig(({mode})=>{
 const env={...process.env,...loadEnv(mode,process.cwd(),'')};
 function attach(server){const api=checkoutMiddleware(env);server.middlewares.use(api.handler);server.httpServer?.once('close',api.close)}
 return {server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.checkout-data/**','**/*.sqlite*']}},plugins:[{name:'market-checkout',configureServer:attach,configurePreviewServer:attach}]};
});
