import test from 'node:test';
import assert from 'node:assert/strict';
import {analyticsInput,dateWindow,summarizeAnalytics} from '../src/program/analytics.js';
import {isRecoveryKey,recoveryDigest,digest,cardDto} from '../src/program/rules.js';
import {backupInput} from '../scripts/backup.js';
test('analytics filter rejects unbounded and invalid timezones, calendar range is local',()=>{
 assert.deepEqual(analyticsInput({}),{days:30,timezone:'Europe/Istanbul'});
 for(const q of [{days:'91'},{days:['7']},{timezone:'bad/zone'},{ownerId:'other'}])assert.throws(()=>analyticsInput(q));
 const w=dateWindow(7,'Europe/Istanbul',new Date('2026-12-24T22:30:00Z'));assert.equal(w.end,'2026-12-25');assert.equal(w.start,'2026-12-19');assert.equal(w.labels.length,7);
 const dst=dateWindow(7,'America/New_York',new Date('2026-03-08T23:30:00Z'));assert.equal(dst.start,'2026-03-02');assert.equal(dst.end,'2026-03-08');
});
test('analytics fills dates with zero, distinct visitors are not added across days',()=>{
 const w=dateWindow(7,'UTC',new Date('2026-12-24T12:00:00Z'));
 const d=summarizeAnalytics(w,'UTC',[{_id:w.start,visits:2,redemptions:1,visitors:1},{_id:w.end,visits:1,redemptions:0,visitors:1}],[{visitors:1,returning:1}],[{_id:w.start,newCards:1}]);
 assert.equal(d.daily.length,7);assert.equal(d.daily[1].visits,0);assert.deepEqual(d.totals,{visits:3,redemptions:1,newCards:1,visitors:1,returning:1,returnRate:100});
 assert.equal(summarizeAnalytics(w,'UTC',[],[],[]).totals.returnRate,0);
});
test('recovery tokens differ from cashier and device secrets and are never serialized',()=>{
 const key='a'.repeat(32);assert.equal(isRecoveryKey(key),true);assert.equal(isRecoveryKey('12345678'),false);assert.equal(isRecoveryKey('a'.repeat(64)),false);assert.notEqual(recoveryDigest(key),digest(key));
 const dto=cardDto({_id:'id',scanToken:'qr',recoveryConfigured:true,secretHash:'private',recoveryHash:'private2',code:'00123456',target:2,stamps:1},{customer:true});assert.equal(dto.recoveryConfigured,true);assert.ok(!JSON.stringify(dto).includes('private'));
});
test('manual backup requires explicit dedicated Vefa database, matching URI and external path',()=>{
 const valid={MONGODB_URI:'mongodb://localhost:27017/vefa_test',MONGODB_DB_NAME:'vefa_test'};
 assert.equal(backupInput(valid,'outside').name,'vefa_test');
 assert.throws(()=>backupInput({...valid,MONGODB_DB_NAME:'qr_menu_saas'},'outside'));
 assert.throws(()=>backupInput({...valid,MONGODB_DB_NAME:'vefa_other'},'outside'));
 assert.throws(()=>backupInput(valid));assert.throws(()=>backupInput({MONGODB_URI:valid.MONGODB_URI},'outside'));
});
