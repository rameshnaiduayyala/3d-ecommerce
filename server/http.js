import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {checkoutService,CheckoutError} from './orders.js';
import {razorpay} from './razorpay.js';
export function checkoutMiddleware(env=process.env){
 let service,timer;
 function open(){
 if(service)return service;
 const file=resolve(env.CHECKOUT_DB||'.checkout-data/orders.sqlite');mkdirSync(dirname(file),{recursive:true});
 const {products}=JSON.parse(readFileSync(env.CHECKOUT_CATALOG||'public/catalog.json','utf8'));
 service=checkoutService({file,products,currency:env.VITE_STORE_CURRENCY||'USD',taxBps:Number(env.CHECKOUT_TAX_BPS||0),promos:JSON.parse(env.CHECKOUT_PROMOS||'{}'),cod:env.CHECKOUT_COD!=='false',gateway:razorpay(env.RAZORPAY_KEY_ID,env.RAZORPAY_KEY_SECRET)});
 timer=setInterval(()=>service.reconcilePending(),60000);timer.unref();return service;
 }
 const handler=async(req,res,next)=>{
 const path=req.url?.split('?')[0];if(!path?.startsWith('/api/checkout/'))return next();
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 try{
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))throw new CheckoutError('JSON POST required',405);
 let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>32768)throw new CheckoutError('Request too large',413);chunks.push(chunk)}
 let body;try{body=JSON.parse(Buffer.concat(chunks))}catch{throw new CheckoutError('Invalid JSON')}
 if(!body||typeof body!=='object')throw new CheckoutError('Invalid request');
 res.end(JSON.stringify(await open().handle(path.slice('/api/checkout/'.length),body)));
 }catch(e){res.statusCode=e.status||503;res.end(JSON.stringify({error:e instanceof CheckoutError?e.message:'Checkout service unavailable. Retry this checkout.'}))}
 };
 if(existsSync(resolve(env.CHECKOUT_DB||'.checkout-data/orders.sqlite'))){open();void service.reconcilePending()}
 return {handler,close(){clearInterval(timer);service?.close()}};
}
