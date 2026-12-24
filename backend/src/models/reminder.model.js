import mongoose from 'mongoose';
const {Schema}=mongoose;
const settings=new Schema({
 _id:{type:String,default:'subscription'},revision:{type:Number,default:0},
 enabled:{type:Boolean,default:false},leadDays:{type:Number,default:2,min:1,max:14},
 expiredDays:{type:Number,default:30,min:1,max:90},
 kinds:{type:Schema.Types.Mixed,required:true},templates:{type:Schema.Types.Mixed,required:true},
 manual:{type:Schema.Types.Mixed,required:true}
},{collection:'loyalty_reminder_settings',versionKey:false});
export const ReminderSettings=mongoose.model('ReminderSettings',settings);
export const REMINDER_STATES=['sending','accepted','sent','delivered','read','failed','unknown','skipped'];
const delivery=new Schema({
 ownerId:{type:Schema.Types.ObjectId,required:true,immutable:true},name:{type:String,required:true},
 businessName:{type:String,required:true},phone:{type:String,required:true,select:false},
 periodEnd:{type:Date,required:true,immutable:true},kind:{type:String,enum:['expiring','expired'],required:true,immutable:true},
 locale:{type:String,enum:['ar','tr','en'],required:true},template:{type:String,required:true},
 state:{type:String,enum:REMINDER_STATES,required:true},providerId:{type:String},
 errorCode:{type:String},statusAt:{type:Date,required:true},providerAt:{type:Date},
 createdAt:{type:Date,required:true,immutable:true}
},{collection:'loyalty_reminder_deliveries',versionKey:false});
delivery.index({ownerId:1,periodEnd:1,kind:1},{unique:true});
delivery.index({providerId:1},{unique:true,partialFilterExpression:{providerId:{$type:'string'}}});
delivery.index({createdAt:-1,_id:-1});
delivery.index({state:1,createdAt:-1});
export const ReminderDelivery=mongoose.model('ReminderDelivery',delivery);
