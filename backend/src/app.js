import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { apiRouter } from './routes.js';
import { errorHandler } from './errors.js';
import { openapi } from './openapi.js';

export function createApp({pool,config}) {
  const app=express();
  app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy:false}));
  app.use(cors({origin:config.corsOrigins}));
  app.use(express.json({limit:'256kb'}));
  app.get('/health',async(req,res)=>{
    try { await pool.query('SELECT 1'); res.json({success:true,service:'book-service',database:'connected'}); }
    catch { res.status(503).json({success:false,message:'Không kết nối được BookDB.'}); }
  });
  if(config.nodeEnv!=='production') {
    app.get('/openapi.json',(req,res)=>res.json(openapi));
    app.use('/docs',swaggerUi.serve,swaggerUi.setup(openapi));
  }
  app.use('/api',apiRouter(pool,config));
  app.use('/api/v1',apiRouter(pool,config));
  app.use((req,res)=>res.status(404).json({success:false,message:'API không tồn tại.'}));
  app.use(errorHandler);
  return app;
}
