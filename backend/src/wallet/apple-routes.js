import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireJson} from '../middleware/auth-validation.js';
import {createAppleService} from './apple-service.js';
const limit=n=>rateLimit({windowMs:60000,limit:n,standardHeaders:'draft-7',legacyHeaders:false});
function sendPass(res,buffer,updatedAt){
 res.set('Cache-Control','no-store').type('application/vnd.apple.pkpass');
 if(updatedAt)res.set('Last-Modified',new Date(updatedAt).toUTCString());
 // Disable Express's conditional response shortcut for rapid updates.
 res.set('Content-Disposition','attachment; filename="vefa.pkpass"');
 res.set('Content-Length',String(buffer.length));return res.status(200).end(buffer);
}
export function createAppleRoutes({config,service=createAppleService(config)}={}){
 const r=Router();
 r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 r.post('/public/:slug/apple',limit(20),requireJson,async(req,res)=>sendPass(res,await service.issue(req.params.slug,req.body)));
 r.post('/public/:slug/apple-link',limit(20),requireJson,async(req,res)=>res.json(await service.createLink(req.params.slug,req.body)));
 r.head('/apple/download/:ticket',limit(30),async(req,res)=>{await service.download(req.params.ticket,{head:true});res.type('application/vnd.apple.pkpass').set('Content-Disposition','attachment; filename="vefa.pkpass"').status(200).end();});
 r.get('/apple/download/:ticket',limit(30),async(req,res)=>sendPass(res,await service.download(req.params.ticket)));
 // Native PassKit protocol under the webServiceURL, not the merchant JWT.
 r.post('/apple/v1/devices/:device/registrations/:type/:serial',limit(180),requireJson,async(req,res)=>{
  const {device,type,serial}=req.params;const created=await service.register(device,type,serial,req.get('Authorization'),req.body);res.status(created?201:200).end();
 });
 r.delete('/apple/v1/devices/:device/registrations/:type/:serial',limit(180),async(req,res)=>{
  const {device,type,serial}=req.params;await service.unregister(device,type,serial,req.get('Authorization'));res.status(200).end();
 });
 r.get('/apple/v1/devices/:device/registrations/:type',limit(180),async(req,res)=>{
  const {device,type}=req.params;const result=await service.list(device,type,req.query.passesUpdatedSince);if(!result)return res.status(204).end();res.json(result);
 });
 r.get('/apple/v1/passes/:type/:serial',limit(180),async(req,res)=>{
  const {buffer,updatedAt}=await service.updated(req.params.type,req.params.serial,req.get('Authorization'));sendPass(res,buffer,updatedAt);
 });
 // Apple may report client-side diagnostics. Never log untrusted messages:
 // they can contain sensitive identifiers and credentials.
 r.post('/apple/v1/log',limit(20),(_req,res)=>res.status(config?.enabled?200:503).end());
 return r;
}
