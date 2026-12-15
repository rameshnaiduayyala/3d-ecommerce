export function razorpay(key,secret){
 if(!key||!secret)return null;
 async function request(path,data){
 const response=await fetch('https://api.razorpay.com/v1/payment_links'+path,{method:data?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('The payment provider could not complete the request. Retry this checkout.');
 return response.json()
 }
 return {
 get:id=>request('/'+encodeURIComponent(id)),
 find:async ref=>(await request('?reference_id='+encodeURIComponent(ref))).payment_links?.find(link=>link.reference_id===ref),
 cancel:id=>request('/'+encodeURIComponent(id)+'/cancel',{}),
 create:(ref,q,method)=>request('',{reference_id:ref,amount:q.total,currency:q.currency,accept_partial:false,description:'Market Lane checkout',expire_by:Math.floor(Date.now()/1000)+1200,upi_link:method==='upi',...(method==='card'?{options:{checkout:{method:{card:1,upi:0,netbanking:0,wallet:0,emi:0,paylater:0}}}}:{})})
 };
}
