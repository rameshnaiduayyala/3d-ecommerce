import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

export class CheckoutError extends Error {
 constructor(message,status=400){super(message);this.status=status}
}
function requireValue(ok,message){if(!ok)throw new CheckoutError(message)}
function text(value,max){return typeof value==='string'&&value.trim().length<=max?value.trim():''}
function address(raw={}){
 const result={};
 for(const field of ['name','street','city','postalCode','country']){
   result[field]=text(raw?.[field],field==='street'?180:80);
   requireValue(result[field], 'Enter a valid '+field);
 }
 requireValue(/^[A-Z]{2}$/.test(result.country),'Use a two-letter country code');
 requireValue(/^[a-z0-9][a-z0-9 -]{1,11}$/i.test(result.postalCode),'Enter a valid postal code');
 return result;
}
export function checkoutService({file,products,currency='USD',taxBps=0,promos={},gateway,initialStock=24,cod=true}){
 requireValue(['INR','USD'].includes(currency),'Unsupported store currency');
 requireValue(Number.isInteger(taxBps)&&taxBps>=0&&taxBps<=10000,'Invalid tax configuration');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS inventory(id TEXT PRIMARY KEY, available INTEGER NOT NULL CHECK(available>=0));
 CREATE TABLE IF NOT EXISTS attempts(token TEXT PRIMARY KEY, ref TEXT UNIQUE, method TEXT, quote TEXT, link TEXT, receipt TEXT,state TEXT NOT NULL, created INTEGER NOT NULL);`);
 const productMap=new Map(products.map(p=>[p.id,p]));
 const insert=db.prepare('INSERT OR IGNORE INTO inventory VALUES(?,?)');
 for(const p of products){const stock=p.stock??initialStock;requireValue(Number.isSafeInteger(stock)&&stock>=0,'Invalid catalog stock');insert.run(p.id,stock)}
 const get=token=>db.prepare('SELECT * FROM attempts WHERE token=?').get(token);
 const pending=new Map();
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
 function quote(body){
   requireValue(Array.isArray(body.items)&&body.items.length&&body.items.length<=500,'Your trolley must contain 1–500 items');
   const counts=new Map();for(const id of body.items){requireValue(productMap.has(id),'A product is no longer available');counts.set(id,(counts.get(id)||0)+1)}
   const lines=[...counts].map(([id,quantity])=>{
     const p=productMap.get(id),unit=Math.round(p.price*100);
     requireValue(Number.isSafeInteger(unit)&&unit>=0,'Invalid product price');
     requireValue(db.prepare('SELECT available FROM inventory WHERE id=?').get(id).available>=quantity,'Insufficient stock for '+p.name);
     return {id,name:p.name,unit,quantity,amount:quantity*unit}
   });
   const promoCode=text(body.promoCode,32).toUpperCase();
   const rate=promoCode&&Object.hasOwn(promos,promoCode)?promos[promoCode]:0;
   requireValue(!promoCode||(Number.isInteger(rate)&&rate>0&&rate<=10000),'Unknown discount code');
   const subtotal=lines.reduce((s,l)=>s+l.amount,0),discount=Math.round(subtotal*rate/10000),tax=Math.round((subtotal-discount)*taxBps/10000);
   const methods=[...(cod?['cod']:[]),...(gateway?['card',...(currency==='INR'?['upi']:[])]:[])];
   return {lines,currency,subtotal,discount,tax,total:subtotal-discount+tax,promoCode,address:address(body.deliveryAddress),methods};
 }
 function finish(row){
   if(row.receipt)return JSON.parse(row.receipt);
   const receipt={...JSON.parse(row.quote),orderId:randomUUID(),createdAt:new Date().toISOString(),paymentMethod:row.method,paymentStatus:row.method==='cod'?'due on delivery':'paid'};
   db.prepare("UPDATE attempts SET receipt=?,state='complete' WHERE token=?").run(JSON.stringify(receipt),row.token);
   return receipt
 }
 function release(row){
   if(row.state!=='pending')return;
   for(const l of JSON.parse(row.quote).lines)db.prepare('UPDATE inventory SET available=available+? WHERE id=?').run(l.quantity,l.id);
   db.prepare("UPDATE attempts SET state='cancelled' WHERE token=?").run(row.token);
 }
 async function reconcile(token,action='status'){
   let row=get(token);
   if(!row)throw new CheckoutError('Checkout attempt not found',404);
   if(row.receipt)return {receipt:JSON.parse(row.receipt)};
   if(row.state==='cancelled')return {cancelled:true};
   const q=JSON.parse(row.quote);
   if(!gateway)throw new CheckoutError('Payment gateway unavailable. Retry with the same checkout.',503);
   let link=row.link?await gateway.get(row.link):await gateway.find(row.ref);
   if(!link && action==='cancel' && !row.link){
     // An earlier create request can still be in flight at the provider.
     // Resolve its unique reference before releasing reserved inventory.
     link=await gateway.create(row.ref,q,row.method);
   }
   if(!link)link=await gateway.create(row.ref,q,row.method);
   requireValue(link.reference_id===row.ref&&link.amount===q.total&&link.currency===q.currency,'Payment reference or amount mismatch');
   db.prepare('UPDATE attempts SET link=? WHERE token=?').run(link.id,token);
   if(action==='cancel'&&link.status==='created')link=await gateway.cancel(link.id);
   return transaction(()=>{
     row=get(token);
     if(row.receipt)return {receipt:JSON.parse(row.receipt)};
     if(link.status==='paid'&&link.amount_paid===q.total)return {receipt:finish(row)};
     if(['expired','cancelled'].includes(link.status)){release(row);return {cancelled:true}}
     return {pending:true,url:link.short_url};
   });
 }
 function sync(token,action){
   if(pending.has(token))return pending.get(token);
   const task=reconcile(token,action).finally(()=>pending.delete(token));pending.set(token,task);return task;
 }
 async function handle(action,body){
   if(action==='validate')return quote(body);
   const token=body.attemptId;
   requireValue(typeof token==='string'&&/^[0-9a-f-]{36}$/i.test(token),'Invalid checkout attempt');
   if(action==='status'||action==='cancel')return sync(token,action);
   requireValue(action==='orders','Unknown checkout operation');
   const row=transaction(()=>{
     const existing=get(token);if(existing)return existing;
     const q=quote(body);
     requireValue(q.methods.includes(body.paymentMethod),'Payment method unavailable');
     requireValue(body.quoteKey===JSON.stringify(q),'Pricing or delivery details changed. Review the updated quote.');
     for(const l of q.lines)db.prepare('UPDATE inventory SET available=available-? WHERE id=?').run(l.quantity,l.id);
     db.prepare("INSERT INTO attempts VALUES(?,?,?,?,NULL,NULL,'pending',?)").run(token,randomUUID(),body.paymentMethod,JSON.stringify(q),Date.now());
     const row=get(token);if(row.method==='cod')finish(row);return get(token);
   });
   return row.receipt?{receipt:JSON.parse(row.receipt)}:sync(token,'status');
 }
 return {handle,close:()=>db.close(),async reconcilePending(){
   for(const row of db.prepare("SELECT token FROM attempts WHERE state='pending' ORDER BY created").all()){
     try{await sync(row.token,'status')}catch{/* Retain the reservation for the next reconciliation. */}
   }
 }};
}
