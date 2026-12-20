import {generateKeyPairSync,randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';

// Test-only issuer: a fresh keypair, never the official User private key.
export function testIssuer(){
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const config={publicKey:publicKey.export({type:'spki',format:'pem'}),issuer:'urn:library:user-service',audience:'library-api',kid:'user-access-v1'};
  const sessions=new Map();
  function sign(role,id=role==='READER'?3:role==='ADMIN'?1:2,extra={}){
    const token=jwt.sign({sid:randomUUID(),...extra},privateKey,{algorithm:'RS256',issuer:config.issuer,audience:config.audience,subject:String(id),expiresIn:'1h',header:{kid:config.kid,typ:'at+jwt'}});
    sessions.set(token,{active:true,roles:[role]});return token;
  }
  function introspection(token){
    const session=sessions.get(token);if(!session?.active)return {active:false};
    let claims;try{claims=jwt.verify(token,publicKey,{algorithms:['RS256'],issuer:config.issuer,audience:config.audience,clockTolerance:30});}catch{return {active:false};}
    return {active:true,sub:claims.sub,sid:claims.sid,token_type:'Bearer',iss:claims.iss,aud:claims.aud,iat:claims.iat,exp:claims.exp,roles:session.roles};
  }
  return {config,sessions,sign,introspection};
}
