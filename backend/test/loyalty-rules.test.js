import test from 'node:test';
import assert from 'node:assert/strict';
import {phoneNumber,termEnd,membershipStatus,defaultSettings,settingsInput,publicSettings,reminderKind,DAY} from '../src/loyalty/rules.js';
const now=Date.parse('2026-12-23T09:00:00Z');
test('international phone normalization rejects bad codes and extensions',()=>{
 assert.equal(phoneNumber('+90 (555) 123-4567'),'905551234567');
 for(const v of ['05551234567','123','+90abc1234567','+90 555 123 4567 ext 1',null])assert.throws(()=>phoneNumber(v));
});
test('calendar terms clamp short months and preserve time',()=>{
 assert.equal(termEnd('2027-01-31T09:00:00Z','monthly').toISOString(),'2027-02-28T09:00:00.000Z');
 assert.equal(termEnd('2028-02-29T09:00:00Z','annual').toISOString(),'2029-02-28T09:00:00.000Z');
 assert.equal(termEnd('2027-01-31T09:00:00Z','semiannual').toISOString(),'2027-07-31T09:00:00.000Z');
 assert.throws(()=>termEnd(now,'free'));
});
test('trial and paid period expire at exact boundary',()=>{
 assert.equal(membershipStatus({term:'trial',periodEnd:new Date(now+7*DAY)},now),'trial');
 assert.equal(membershipStatus({term:'monthly',periodEnd:new Date(now+1)},now),'active');
 assert.equal(membershipStatus({term:'trial',periodEnd:new Date(now)},now),'expired');
});
test('only configured active offers appear and base price returns on expiry',()=>{
 const input=defaultSettings('905551234567');
 input.plans[0]={term:'monthly',currency:'USD',priceMinor:1000,offer:{priceMinor:600,start:new Date(now-DAY).toISOString(),end:new Date(now+DAY).toISOString()}};
 const s=settingsInput(input);
 assert.equal(publicSettings(s,now).plans[0].offer.priceMinor,600);
 assert.equal(publicSettings(s,now+DAY).plans[0].offer,null);
 assert.equal(publicSettings(s,now+DAY).plans[0].priceMinor,1000);
 assert.equal(publicSettings(s,now-2*DAY).plans[0].offer,null);
});
test('settings reject duplicate plans, bad contact, inverted dates and non-discounts',()=>{
 const s=defaultSettings('905551234567');
 assert.throws(()=>settingsInput({...s,contactPhone:'1'}));
 assert.throws(()=>settingsInput({...s,plans:[s.plans[0],s.plans[0],s.plans[2]]}));
 const p={...s.plans[0],priceMinor:1000,offer:{priceMinor:1000,start:new Date(now).toISOString(),end:new Date(now+DAY).toISOString()}};
 assert.throws(()=>settingsInput({...s,plans:[p,...s.plans.slice(1)]}));
 p.offer.priceMinor=500;p.offer.end=new Date(now-DAY).toISOString();
 assert.throws(()=>settingsInput({...s,plans:[p,...s.plans.slice(1)]}));
});
test('reminder selects one eligible notification and respects consent',()=>{
 const profile={reminderConsent:true,periodEnd:new Date(now+DAY),notices:{}};
 assert.equal(reminderKind(profile,now),'expiring');
 assert.equal(reminderKind({...profile,reminderConsent:false},now),null);
 assert.equal(reminderKind({...profile,periodEnd:new Date(now+3*DAY)},now),null);
 assert.equal(reminderKind({...profile,notices:{expiring:{state:'accepted'}}},now),null);
 assert.equal(reminderKind(profile,now+DAY),'expired');
 assert.equal(reminderKind({...profile,notices:{expired:{state:'unknown'}}},now+DAY),null);
});
