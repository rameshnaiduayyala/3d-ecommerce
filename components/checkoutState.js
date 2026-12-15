const transitions={
 lanes:['walking'],walking:['scanning','lanes'],scanning:['details','lanes'],
 details:['validating'],validating:['details','review'],review:['details','submitting'],
 submitting:['review','pending','receipt'],pending:['review','receipt','details'],receipt:[]
};
export function checkoutReducer(state,event){
 if(event.type==='error')return {...state,error:event.message};
 if(event.type==='scan')return ['walking','scanning'].includes(state.phase)?{...state,phase:'scanning',...event.progress}:state;
 if(!transitions[state.phase]?.includes(event.phase))return state;
 return {...state,error:'',phase:event.phase,...event.data};
}
