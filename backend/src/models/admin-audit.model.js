import mongoose from 'mongoose';

export const ADMIN_ACTIONS=['merchant_created','merchant_edited','merchant_suspended','merchant_reactivated','password_reset','subscription_activated','subscription_corrected','subscription_ended','settings_updated','admin_password_changed','reminder_settings_updated'];
const schema=new mongoose.Schema({
 actorId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
 targetId:{type:mongoose.Schema.Types.ObjectId,ref:'User',default:null,immutable:true},
 targetLabel:{type:String,maxlength:120,required:true,immutable:true},
 action:{type:String,enum:ADMIN_ACTIONS,required:true,immutable:true},
 reason:{type:String,maxlength:240,required:true,immutable:true},
 detail:{type:mongoose.Schema.Types.Mixed,default:{},immutable:true},
 createdAt:{type:Date,default:Date.now,immutable:true}
},{collection:'loyalty_admin_audits',versionKey:false});
schema.index({createdAt:-1,_id:-1});
schema.index({targetId:1,createdAt:-1});
schema.index({action:1,createdAt:-1});
export const AdminAudit=mongoose.model('AdminAudit',schema);
