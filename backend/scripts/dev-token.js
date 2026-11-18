import jwt from 'jsonwebtoken';
import {readConfig} from '../src/config.js';

const config=readConfig();
if(config.nodeEnv==='production') throw new Error('Chỉ tạo token thử nghiệm ở development.');
if(config.jwt.secret.length<32) throw new Error('Chạy npm run setup trước.');
const role=process.argv[2] || 'LIBRARIAN';
if(!['ADMIN','LIBRARIAN','READER'].includes(role)) throw new Error('Role: ADMIN | LIBRARIAN | READER');
const id={ADMIN:1,LIBRARIAN:2,READER:3}[role];
console.log(jwt.sign({role,status:'ACTIVE'},config.jwt.secret,{algorithm:'HS256',issuer:config.jwt.issuer,audience:config.jwt.audience,subject:String(id),expiresIn:'1h'}));
