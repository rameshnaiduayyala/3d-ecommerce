import React,{useEffect,useReducer,useRef,useState} from 'react';
import {Dialog} from '../../components/Dialog.jsx';
import {checkoutReducer} from './checkoutState.js';
import { createCartCheckoutService, expandCartToProductIds } from "../../services/cart.service.js";
import { pendingKey, readPending } from "../../api/checkoutApi.js";
import {money} from '../../utils/currency.js';

function amount(q,cents){return new Intl.NumberFormat('en-US',{style:'currency',currency:q.currency}).format(cents/100)}
function Totals({q}){
 return <div className="bill">{q.lines.map(l=><p key={l.id}><span>{l.quantity} × {l.name}</span><b>{amount(q,l.amount)}</b></p>)}{[['Subtotal',q.subtotal],['Discount',-q.discount],['Tax',q.tax],['Total',q.total]].map(([label,value])=><p key={label}><strong>{label}</strong><b>{amount(q,value||0)}</b></p>)}</div>
}
function downloadReceipt(r){
 const text=['Market Lane',r.orderId,r.createdAt,...r.lines.map(l=>l.quantity+' × '+l.name+'  '+amount(r,l.amount)), 'Subtotal '+amount(r,r.subtotal),'Discount '+amount(r,r.discount),'Tax '+amount(r,r.tax),'Total '+amount(r,r.total),r.paymentMethod.toUpperCase()+' · '+r.paymentStatus,Object.values(r.address).join(', ')].join('\n');
 const url=URL.createObjectURL(new Blob([text],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='market-lane-'+r.orderId+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const cartCheckoutService = createCartCheckoutService();
export function Checkout({mode,basket,world,onClose,onSuccess}){
 const saved=useRef(readPending()),cartItemsRef=useRef([...basket]),ids=useRef(expandCartToProductIds(basket)),inFlight=useRef(false),finished=useRef(false);
 const [s,send]=useReducer(checkoutReducer,{phase:saved.current?'pending':mode==='counter'?'lanes':'details',error:'',count:0});
 const [address,setAddress]=useState(saved.current?.deliveryAddress||{name:'',street:'',city:'',postalCode:'',country:''}),[promo,setPromo]=useState(saved.current?.promoCode||''),[method,setMethod]=useState('cod'),[working,setWorking]=useState(false);
 const go=(phase,data)=>send({phase,data}),error=e=>send({type:'error',message:e.message||'Request failed. Please retry.'});
 async function run(fn){if(inFlight.current)return;inFlight.current=true;setWorking(true);try{await fn()}catch(e){error(e)}finally{inFlight.current=false;setWorking(false)}}
 function close(){if(working||saved.current)return;world.current?.endLane();onClose()}
 useEffect(()=>()=>world.current?.endLane(),[]);
 function choose(lane){
   try{world.current.startLane(lane,ids.current,(count,name,total)=>send({type:'scan',progress:{count,name,total}}),()=>{world.current.pause(true);go('details')},msg=>{world.current.endLane();world.current.pause(true);go('lanes');error(Error(msg))});
    world.current.pause(false);go('walking');
   }catch(e){error(e)}
 }
 function payload(){return {items:ids.current,cartItems:cartItemsRef.current,promoCode:promo,deliveryAddress:address}}
 async function validate(e){e.preventDefault();await run(async()=>{go('validating');try{const q=await cartCheckoutService.validateOrder(payload());setMethod(q.methods[0]);go('review',{q})}catch(e){go('details');throw e}})}
 function handleResult(result){
   if(result.receipt?.orderId && Array.isArray(result.receipt.lines)){
     if(finished.current)return;finished.current=true;world.current?.endLane();onSuccess();sessionStorage.removeItem(pendingKey);saved.current=null;go('receipt',{receipt:result.receipt});return
   }
   if(result.cancelled){sessionStorage.removeItem(pendingKey);saved.current=null;go('details');error(Error('Payment closed. Your trolley is available for another checkout.'));return}
   if(!result.pending)throw Error('The server has not confirmed the order.');
   if(result.url){const link=new URL(result.url);if(link.protocol!=='https:')throw Error('Invalid hosted payment URL.');saved.current.url=link.href;sessionStorage.setItem(pendingKey,JSON.stringify(saved.current))}
   go('pending',{url:saved.current?.url});
 }
 async function submit(){
 await run(async()=>{
   go('submitting');
   const request={...payload(),paymentMethod:method,quoteKey:JSON.stringify(s.q),attemptId:crypto.randomUUID()};
   sessionStorage.setItem(pendingKey,JSON.stringify(request));saved.current=request;
   try{handleResult(await cartCheckoutService.submitOrder(request))}
   catch(e){if(e.status===400){sessionStorage.removeItem(pendingKey);saved.current=null;go('review')}else go('pending');throw e}
 })
 }
 async function check(action='status'){
 if(!saved.current)return;
 await run(async()=>{try{handleResult(await cartCheckoutService.checkStatus(action,saved.current.attemptId))}catch(e){
 if(e.status===404 && action==='cancel'){handleResult({cancelled:true});return}
 if(e.status===404 && action==='status'){handleResult(await cartCheckoutService.submitOrder(saved.current));return}
 throw e
 }})
 }
 useEffect(()=>{if(s.phase!=='pending')return;const t=setInterval(()=>check(),5000);return()=>clearInterval(t)},[s.phase]);
 if(s.phase==='walking'||s.phase==='scanning')return <aside className="laneProgress" role="status"><strong>{s.phase==='walking'?'Walking to checkout':s.name}</strong><p>{s.count} / {ids.current.length} scanned · {money(s.total||0)}</p><button onClick={close}>Return to shopping</button></aside>;
 return <Dialog title={s.phase==='receipt'?'Order confirmed':s.phase==='lanes'?'Choose a checkout counter':'Checkout'} onClose={close} locked={working||!!saved.current}>
 {s.error&&<p role="alert">{s.error}</p>}
 {s.phase==='lanes'&&<>{world.current?.lanes().map(l=><button className="action" key={l.id} onClick={()=>choose(l.id)}>{l.name} · Walk here</button>)}{!world.current?.lanes().length&&<p>No counter is available. Use Quick Checkout from your trolley.</p>}</>}
 {['details','validating'].includes(s.phase)&&<form className="checkoutForm" onSubmit={validate}><h3>Delivery address</h3>{[['name','Full name','name'],['street','Street address','street-address'],['city','City','address-level2'],['postalCode','Postal code','postal-code'],['country','Country code (e.g. IN)','country']].map(([key,label,auto])=><label key={key}>{label}<input required autoComplete={auto} maxLength={key==='country'?2:key==='street'?180:80} value={address[key]} onChange={e=>setAddress({...address,[key]:key==='country'?e.target.value.toUpperCase():e.target.value})}/></label>)}<label>Discount code (optional)<input maxLength={32} value={promo} onChange={e=>setPromo(e.target.value)}/></label><button className="action" disabled={working}>Review validated total</button></form>}
 {['review','submitting'].includes(s.phase)&&<><Totals q={s.q}/><p>Deliver to {Object.values(s.q.address).join(', ')}</p><label>Payment method <select value={method||''} onChange={e=>setMethod(e.target.value)}>{s.q.methods.map(m=><option key={m} value={m}>{({cod:'Cash on delivery',upi:'UPI',card:'Card'})[m]}</option>)}</select></label><button className="action" disabled={working||!method} onClick={submit}>{method==='cod'?'Place order':'Continue to payment'}</button><button disabled={working} onClick={()=>go('details')}>Edit delivery or discount</button></>}
 {s.phase==='pending'&&<><p>Complete payment in the secure payment window. Your trolley stays saved until the server confirms the order.</p>{saved.current?.url&&<a className="action" href={saved.current.url} target="_blank" rel="noopener noreferrer">Open secure payment</a>}<button disabled={working} onClick={()=>check()}>Check order status</button><button disabled={working} onClick={()=>check('cancel')}>Cancel attempt and keep trolley</button></>}
 {s.phase==='receipt'&&<><p>Order {s.receipt.orderId}</p><p>{s.receipt.paymentMethod.toUpperCase()} · {s.receipt.paymentStatus}</p><Totals q={s.receipt}/><button className="action" onClick={()=>downloadReceipt(s.receipt)}>Download receipt</button><button onClick={close}>Return to shopping</button></>}
 </Dialog>
}
