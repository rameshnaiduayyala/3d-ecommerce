import {createServer} from 'node:http';
import {checkoutMiddleware} from './http.js';
const api=checkoutMiddleware();
createServer((req,res)=>api.handler(req,res,()=>{res.statusCode=404;res.end()})).listen(Number(process.env.PORT||3100),process.env.HOST||'127.0.0.1');
