import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireJson} from '../middleware/auth-validation.js';
import {LoyaltyProgram} from '../models/index.js';
import {isSlug,notFound} from '../program/rules.js';
import {createWalletService} from './service.js';
export function createWalletRoutes({config,service=createWalletService(config)}={}){
 const r=Router();
 r.use(rateLimit({windowMs:60000,limit:90,standardHeaders:'draft-7',legacyHeaders:false}));
 r.get('/logo/:slug',async(req,res)=>{
  if(!isSlug(req.params.slug))throw notFound();
  const p=await LoyaltyProgram.findOne({slug:req.params.slug}).select('logo').lean();if(!p)throw notFound();
  const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(p.logo??'');
  if(!match)return res.redirect(302,'/icons/vefa-512.png');
  res.type(match[1]).set('Cache-Control','public, max-age=300').send(Buffer.from(match[2],'base64'));
 });
 r.post('/public/:slug/google',requireJson,async(req,res)=>{res.set('Cache-Control','no-store');res.json(await service.issue(req.params.slug,req.body));});
 return r;
}
