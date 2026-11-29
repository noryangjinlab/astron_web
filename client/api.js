import {useEffect,useState} from 'react';
let csrf='';
export const setCsrf=value=>{csrf=value||'';};
export async function api(url,options={}){
 const headers={Accept:'application/json',...(options.headers||{})};
 let body=options.body;
 if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
 if(options.method&&options.method!=='GET')headers['X-CSRF-Token']=csrf;
 const response=await fetch(url,{...options,body,headers,credentials:'same-origin'});
 const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'요청을 처리하지 못했습니다.'),{status:response.status});
 if(data.csrf)setCsrf(data.csrf);return data;
}
export function useApi(url,version=0){const [state,setState]=useState({data:null,error:null,loading:true});useEffect(()=>{const controller=new AbortController();setState({data:null,error:null,loading:true});api(url,{signal:controller.signal}).then(data=>setState({data,error:null,loading:false})).catch(error=>{if(error.name!=='AbortError')setState({data:null,error,loading:false});});return()=>controller.abort();},[url,version]);return state;}
