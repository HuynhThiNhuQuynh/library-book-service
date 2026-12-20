import {ApiError} from '../errors.js';

export async function introspect(config,token,claims) {
  const unavailable=()=>new ApiError(503,'Không xác minh được phiên từ User Service.');
  if(!config.userServiceUrl||!config.bookToUserKey)throw unavailable();
  let data;
  try {
    const url=new URL('/api/v1/internal/oauth2/introspect',config.userServiceUrl);
    if(!['http:','https:'].includes(url.protocol))throw Error('Invalid protocol');
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Internal-Api-Key':config.bookToUserKey,Accept:'application/json'},
      body:new URLSearchParams({token,token_type_hint:'access_token'}),redirect:'error',signal:AbortSignal.timeout(config.serviceTimeoutMs||5000)});
    if(!response.ok)throw Error('Introspection unavailable or service key rejected');
    const text=await response.text();if(text.length>65536)throw Error('Oversized response');
    data=JSON.parse(text);
  }catch{throw unavailable();}
  if(data?.active===false)throw new ApiError(401,'Token hoặc phiên đăng nhập không còn hoạt động.');
  const audience=value=>typeof value==='string'?[value]:Array.isArray(value)&&value.every(x=>typeof x==='string')?value:null;
  const jwtAudience=audience(claims.aud),sessionAudience=audience(data?.aud);
  if(data?.active!==true||data.sub!==claims.sub||data.sid!==claims.sid||data.iss!==claims.iss||
    data.exp!==claims.exp||data.iat!==claims.iat||typeof data.token_type!=='string'||data.token_type.toLowerCase()!=='bearer'||
    !jwtAudience||!sessionAudience||JSON.stringify([...new Set(jwtAudience)].sort())!==JSON.stringify([...new Set(sessionAudience)].sort())||
    !Array.isArray(data.roles)||!data.roles.every(role=>typeof role==='string'&&role.length>0))throw unavailable();
  return {roles:[...new Set(data.roles)]};
}
