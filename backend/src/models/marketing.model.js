import mongoose from 'mongoose';
const {Schema}=mongoose;
const ref=(model)=>({type:Schema.Types.ObjectId,ref:model,required:true});
const ruleSchema=new Schema({kind:{type:String,enum:['ready','one_left','inactive'],required:true},enabled:{type:Boolean,required:true},title:{type:String,required:true,maxlength:80},body:{type:String,required:true,maxlength:220},days:{type:Number,min:1,max:90,default:10}},{_id:false});
const settingsSchema=new Schema({
 ownerId:{...ref('User'),immutable:true},revision:{type:Number,default:0},timezone:{type:String,default:'Europe/Istanbul'},
 location:{type:new Schema({latitude:Number,longitude:Number,label:{type:String,maxlength:100},nearbyText:{type:String,maxlength:160}},{_id:false}),default:null},
 rules:{type:[ruleSchema],default:[]},autoCursor:{type:Schema.Types.ObjectId,default:null}
},{timestamps:true,collection:'loyalty_marketing_settings'});
settingsSchema.index({ownerId:1},{unique:true});settingsSchema.index({'rules.enabled':1});
const subscriberSchema=new Schema({
 ownerId:{...ref('User'),immutable:true},cardId:ref('LoyaltyCard'),programId:ref('LoyaltyProgram'),
 endpointHash:{type:String,required:true,immutable:true},endpoint:{type:String,required:true,select:false},keys:{type:new Schema({p256dh:String,auth:String},{_id:false}),required:true,select:false},
 locale:{type:String,enum:['ar','tr','en'],default:'en'},consentedAt:{type:Date,required:true},active:{type:Boolean,default:true}
},{timestamps:true,collection:'loyalty_push_subscribers'});
subscriberSchema.index({ownerId:1,endpointHash:1},{unique:true});subscriberSchema.index({ownerId:1,active:1,_id:1});subscriberSchema.index({cardId:1,active:1});
const campaignSchema=new Schema({
 ownerId:{...ref('User'),immutable:true},requestId:{type:String,required:true,immutable:true},title:{type:String,required:true,maxlength:80},body:{type:String,required:true,maxlength:220},
 audience:{type:String,enum:['all','one_left','ready','inactive'],required:true},days:{type:Number,min:1,max:90,default:10},
 scheduledAt:{type:Date,required:true},state:{type:String,enum:['queued','sending','completed','cancelled'],default:'queued'},
 cursor:{type:Schema.Types.ObjectId,default:null},leaseUntil:{type:Date,default:null},leaseToken:{type:String,default:null},finishedAt:{type:Date,default:null}
},{timestamps:true,collection:'loyalty_campaigns'});
campaignSchema.index({ownerId:1,requestId:1},{unique:true});campaignSchema.index({ownerId:1,createdAt:-1});campaignSchema.index({state:1,scheduledAt:1,leaseUntil:1});
const deliverySchema=new Schema({
 ownerId:ref('User'),subscriberId:ref('LoyaltyPushSubscriber'),cardId:ref('LoyaltyCard'),campaignId:{type:Schema.Types.ObjectId,ref:'LoyaltyCampaign',default:null},key:{type:String,required:true},
 source:{type:String,enum:['campaign','automatic'],required:true},status:{type:String,enum:['attempted','accepted','failed','skipped'],default:'attempted'},finishedAt:{type:Date,default:null}
},{timestamps:true,collection:'loyalty_marketing_deliveries'});
deliverySchema.index({ownerId:1,subscriberId:1,key:1},{unique:true});
deliverySchema.index({campaignId:1,status:1});deliverySchema.index({subscriberId:1,source:1,createdAt:-1});deliverySchema.index({ownerId:1,createdAt:-1});
export const MarketingSettings=mongoose.model('LoyaltyMarketingSettings',settingsSchema);
export const PushSubscriber=mongoose.model('LoyaltyPushSubscriber',subscriberSchema);
export const Campaign=mongoose.model('LoyaltyCampaign',campaignSchema);
export const Delivery=mongoose.model('LoyaltyMarketingDelivery',deliverySchema);
