import {connect} from 'node:http2';
import {randomUUID} from 'node:crypto';
// Apple Wallet requires an empty JSON object and the pass certificate on the
// production APNs endpoint. These are refresh signals, not marketing alerts.
export function applePushToken(value){
 return typeof value==='string'&&/^(?:[a-fA-F0-9]{2}){8,256}$/.test(value)?value.toLowerCase():null;
}
export function createApplePushSender(config,{open=connect}={}){
 let connection=null;
 function getConnection(){
  if(connection&&!connection.closed&&!connection.destroyed)return connection;
  const {signerCert,wwdr,signerKey}=config.certificates;
  const client=open('https://api.push.apple.com',{cert:Buffer.concat([signerCert,Buffer.from('\n'),wwdr]),key:signerKey,rejectUnauthorized:true});
  client.on('error',()=>{if(connection===client)connection=null;client.destroy();});
  client.on('close',()=>{if(connection===client)connection=null;});
  client.on('goaway',()=>{if(connection===client)connection=null;client.close();});
  connection=client;return client;
 }
 const send=async raw=>{
  const token=applePushToken(raw);if(!token)throw Error('Invalid Wallet device token');
  return new Promise((resolve,reject)=>{
   let stream,finished=false;
   const complete=(err,result)=>{if(finished)return;finished=true;clearTimeout(timer);if(err)reject(err);else resolve(result);};
   const timer=setTimeout(()=>{stream?.close();complete(Error('APNs timeout'));},10000);
   try{
    stream=getConnection().request({':method':'POST',':path':'/3/device/'+token,'apns-topic':config.passTypeId,'apns-id':randomUUID(),'apns-push-type':'background','apns-priority':'5','apns-expiration':String(Math.floor(Date.now()/1000)+3600),'content-type':'application/json'});
    let status=0,body='';
    stream.on('response',headers=>{status=Number(headers[':status']);});
    stream.on('data',chunk=>{if(body.length<4096)body+=chunk.toString();});
    stream.on('error',err=>complete(err));
    stream.on('end',()=>{let reason='';try{reason=JSON.parse(body).reason??'';}catch{}complete(null,{status,reason});});
    stream.on('close',()=>complete(Error('APNs stream closed')));
    stream.end('{}');
   }catch(e){complete(e);}
  });
 };
 send.close=()=>{connection?.close();connection=null;};
 return send;
}
