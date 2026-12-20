import jwt from 'jsonwebtoken';
import {timingSafeEqual,createPublicKey} from 'node:crypto';
import {ApiError} from './errors.js';
import {introspect} from './services/user-auth.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const scopes={
  BORROW:[['POST',/^\/books\/(reserve-stock|release-stock)$/],['PATCH',/^\/books\/stock$/],['GET',/^\/books(?:\/[1-9]\d*)?$/]],
  ADMIN:[['GET',/^\/internal\/stats\/(books|reads)$/],['GET',/^\/books\/statistics$/]],
};
const same=(a,b)=>typeof b==='string'&&b.length>0&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));

export function authentication(config) {
  let publicKey;
  try {publicKey=createPublicKey(config.jwt.publicKey);if(publicKey.asymmetricKeyType!=='rsa')publicKey=undefined;}catch{/* Fail closed for protected routes. */}
  const requireJwt=async(req,res,next)=>{
    const match=/^Bearer (\S+)$/i.exec(req.get('Authorization')||'');
    if(!match)throw new ApiError(401,'Cần JWT Bearer token.');
    if(!publicKey)throw new ApiError(503,'Chưa cấu hình Public Key của User Service.');
    let claims,header;
    try {
      const verified=jwt.verify(match[1],publicKey,{algorithms:['RS256'],issuer:config.jwt.issuer,audience:config.jwt.audience,clockTolerance:30,complete:true});
      claims=verified.payload;header=verified.header;
      const now=Math.floor(Date.now()/1000);
      if(header.kid!==config.jwt.kid||header.typ!=='at+jwt'||typeof claims!=='object'||!claims||
        typeof claims.sub!=='string'||!/^[1-9]\d*$/.test(claims.sub)||Number(claims.sub)>2147483647||
        typeof claims.sid!=='string'||!uuid.test(claims.sid)||!Number.isInteger(claims.iat)||!Number.isInteger(claims.exp)||
        claims.iat>now+30||claims.exp<=claims.iat||claims.exp-claims.iat>3600)throw Error('Invalid access token contract');
    }catch{throw new ApiError(401,'Token không hợp lệ, sai hợp đồng hoặc đã hết hạn.');}
    // No cache: UserDB is authoritative for session state and current roles.
    const session=await introspect(config,match[1],claims);
    req.user={id:Number(claims.sub),sid:claims.sid,roles:session.roles};
    next();
  };
  const roles=(...allowed)=>(req,res,next)=>{
    if(!req.user?.roles?.some(role=>allowed.includes(role)))throw new ApiError(403,'Bạn không có quyền thực hiện thao tác này.');
    next();
  };
  const internal=(req,res,next)=>{
    // The API router checked the complete path before entering nested /books.
    if(req.service)return next();
    const actual=req.get('X-Internal-Api-Key')||'';
    const matches=Object.entries(config.internalKeys||{}).filter(([,key])=>same(actual,key));
    if(matches.length!==1)throw new ApiError(401,'API Key dịch vụ không hợp lệ.');
    const caller=matches[0][0],route=req.path.replace(/\/+$/,'')||'/';
    if(!scopes[caller]?.some(([method,pattern])=>req.method===method&&pattern.test(route)))throw new ApiError(403,'Service không được cấp quyền gọi API này.');
    req.service={name:caller};next();
  };
  const serviceIdentity=(req,res,next)=>{
    if(req.get('X-Internal-Api-Key')!==undefined||req.get('X-Internal-Service-Token')!==undefined)return internal(req,res,next);
    next();
  };
  const adminOrInternal=async(req,res,next)=>{
    if(req.get('X-Internal-Api-Key')!==undefined||req.get('X-Internal-Service-Token')!==undefined)return internal(req,res,next);
    await requireJwt(req,res,()=>roles('ADMIN')(req,res,next));
  };
  return {requireJwt,roles,internal,serviceIdentity,adminOrInternal,staff:[requireJwt,roles('LIBRARIAN','ADMIN')]};
}
