import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {checkoutService} from '../server/orders.js';
import {checkoutReducer} from '../components/checkoutState.js';
const products=[{id:'milk',name:'Milk',price:2.35,stock:3}];
const address={name:'Shopper',street:'1 Test Street',city:'Pune',postalCode:'411001',country:'IN'};
const body=()=>({items:['milk','milk'],promoCode:'SAVE10',deliveryAddress:address,attemptId:randomUUID()});
function service(gateway){return checkoutService({file:':memory:',products,currency:'INR',taxBps:500,promos:{SAVE10:1000},gateway})}
test('server prices and commits COD once across retries',async()=>{
 const s=service();try{const req=body(),q=await s.handle('validate',req);
 assert.deepEqual([q.subtotal,q.discount,q.tax,q.total],[470,47,21,444]);
 const order={...req,paymentMethod:'cod',quoteKey:JSON.stringify(q)};
 await assert.rejects(s.handle('orders',{...order,quoteKey:'client price'}),/changed/);
 const [a,b]=await Promise.all([s.handle('orders',order),s.handle('orders',order)]);
 assert.equal(a.receipt.orderId,b.receipt.orderId);assert.equal(a.receipt.paymentStatus,'due on delivery');
 await assert.rejects(s.handle('validate',req),/stock/);
 await assert.rejects(s.handle('validate',{...req,items:['milk'],deliveryAddress:{}}),/name/);
 await assert.rejects(s.handle('validate',{...req,items:['milk'],promoCode:'INVALID'}),/discount/);
 }finally{s.close()}
});
test('online payment reserves stock; only provider-confirmed full payment creates receipt',async()=>{
 let link;const gateway={find:async()=>null,create:async(ref,q)=>link={id:'plink_test',status:'created',reference_id:ref,amount:q.total,currency:'INR',short_url:'https://example.test/pay'},get:async()=>link,cancel:async()=>({...link,status:'cancelled'})};
 const s=service(gateway);try{for(const method of ['card','upi']){
 const req=body(),q=await s.handle('validate',req),order={...req,paymentMethod:method,quoteKey:JSON.stringify(q)};
 const pending=await s.handle('orders',order);assert.equal(pending.receipt,undefined);assert.equal(pending.pending,true);
 await assert.rejects(s.handle('validate',req),/stock/);
 if(method==='card'){await s.handle('cancel',req);continue}
 link.status='paid';link.amount_paid=10;assert.equal((await s.handle('status',req)).receipt,undefined);
 link.amount_paid=q.total;const r=await s.handle('status',req);assert.equal(r.receipt.paymentStatus,'paid');assert.equal(r.receipt.orderId,(await s.handle('status',req)).receipt.orderId)
 }}finally{s.close()}
});
test('scanner state cannot issue a receipt before order submission',()=>{
 const state={phase:'walking'};assert.equal(checkoutReducer(state,{phase:'receipt'}),state);
 assert.equal(checkoutReducer(state,{type:'scan',progress:{count:1}}).phase,'scanning');
});
