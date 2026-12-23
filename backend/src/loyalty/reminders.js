import { User } from '../models/index.js';
import { DAY, reminderKind } from './rules.js';

// Disabled until an official WhatsApp Business account and approved templates exist.
// Each template must have two body variables (merchant name, ISO expiry date).
const language = {ar:'ar',tr:'tr',en:'en_US'};
export function reminderConfig(env=process.env) {
  if(env.LOYALTY_REMINDERS_ENABLED!=='true') return null;
  const {WHATSAPP_GRAPH_VERSION:version,WHATSAPP_PHONE_NUMBER_ID:phoneId,WHATSAPP_ACCESS_TOKEN:token,WHATSAPP_EXPIRING_TEMPLATE:expiring,WHATSAPP_EXPIRED_TEMPLATE:expired}=env;
  if(!/^v\d+\.\d+$/.test(version??'')||!/^\d+$/.test(phoneId??'')||!token||![expiring,expired].every(v=>/^[a-z0-9_]+$/.test(v??''))) throw new Error('WhatsApp reminder settings are incomplete');
  return {version,phoneId,token,expiring,expired};
}
export async function sendWhatsApp(config,user,kind) {
  const response=await fetch('https://graph.facebook.com/'+config.version+'/'+config.phoneId+'/messages',{
    method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},
    body:JSON.stringify({messaging_product:'whatsapp',to:user.phone,type:'template',template:{
      name:config[kind],language:{code:language[user.loyalty.locale]??'en_US'},
      components:[{type:'body',parameters:[{type:'text',text:user.name},{type:'text',text:new Date(user.loyalty.periodEnd).toISOString().slice(0,10)}]}]
    }}),signal:AbortSignal.timeout(15000)
  });
  if(!response.ok) return {state:'failed'};
  const body=await response.json();
  return body.messages?.[0]?.id?{state:'accepted',messageId:String(body.messages[0].id).slice(0,200)}:{state:'unknown'};
}
export function startReminderWorker(config) {
  if(!config) return ()=>{};
  let busy=false, stopped=false;
  async function tick(){
    if(busy||stopped) return;
    busy=true;
    try {
      const now=new Date();
      const users=User.find({role:'owner',status:'active','loyalty.reminderConsent':true,'loyalty.periodEnd':{$lte:new Date(+now+2*DAY)},$or:[
        {'loyalty.periodEnd':{$lte:now},'loyalty.notices.expired':{$exists:false}},
        {'loyalty.periodEnd':{$gt:now,$lte:new Date(+now+2*DAY)},'loyalty.notices.expiring':{$exists:false}}
      ]}).select('name phone loyalty').lean().cursor();
      for await(const u of users){
        if(stopped) break;
        const kind=reminderKind(u.loyalty,+now); if(!kind) continue;
        const key='loyalty.notices.'+kind, filter={_id:u._id,status:'active','loyalty.reminderConsent':true,'loyalty.periodEnd':u.loyalty.periodEnd,[key]:{$exists:false}};
        // Durable atomic claim: multiple workers cannot send the same period/kind.
        const claimed=await User.findOneAndUpdate(filter,{$set:{[key]:{state:'sending',at:new Date()}}},{returnDocument:'after'}).lean();
        if(!claimed) continue;
        let result;
        try {result=await sendWhatsApp(config,claimed,kind);}catch{result={state:'unknown'};}
        // Timeout/uncertain results require operator review, not automatic duplicate sends.
        await User.updateOne({_id:u._id,'loyalty.periodEnd':u.loyalty.periodEnd,[key+'.state']:'sending'},{$set:{[key]:{...result,at:new Date()}}});
      }
    } catch {console.error('Loyalty reminder worker: processing failed');}
    finally {busy=false;}
  }
  void tick(); const timer=setInterval(()=>void tick(),5*60*1000);timer.unref();
  return ()=>{stopped=true;clearInterval(timer);};
}
