import webpush from 'web-push';
import {endpointInput} from './rules.js';
export function pushConfig(env=process.env){
 const enabled=env.LOYALTY_PUSH_ENABLED==='true';
 if(!enabled)return {enabled:false,publicKey:''};
 const subject=env.VAPID_SUBJECT?.trim(),publicKey=env.VAPID_PUBLIC_KEY?.trim(),privateKey=env.VAPID_PRIVATE_KEY?.trim();
 if(!subject||!publicKey||!privateKey||!(/^(mailto:|https:\/\/)/.test(subject)))throw Error('Configure VAPID_SUBJECT, VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY for Web Push');
 try{webpush.setVapidDetails(subject,publicKey,privateKey);}catch{throw Error('Invalid Web Push VAPID configuration');}
 return {enabled:true,publicKey,subject,privateKey};
}
export function createPushSender(config){
 return async (sub,payload)=>{
  if(!config.enabled)throw Error('Push is disabled');
  endpointInput(sub.endpoint);
  return webpush.sendNotification({endpoint:sub.endpoint,keys:sub.keys},JSON.stringify(payload),{TTL:3600,urgency:'normal',timeout:8000,vapidDetails:{subject:config.subject,publicKey:config.publicKey,privateKey:config.privateKey}});
 };
}
