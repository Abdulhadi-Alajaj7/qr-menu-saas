import mongoose from 'mongoose';
const {Schema}=mongoose;
const ref=(model)=>({type:Schema.Types.ObjectId,ref:model,required:true,immutable:true});
const programSchema=new Schema({
 ownerId:ref('User'),slug:{type:String,required:true,immutable:true,match:/^[a-zA-Z0-9_-]{22}$/},
 name:{type:String,required:true,maxlength:80},reward:{type:String,required:true,maxlength:120},
 target:{type:Number,required:true,min:2,max:30},color:{type:String,required:true,match:/^#[0-9a-f]{6}$/i},
 logo:{type:String,default:'',maxlength:65000},enabled:{type:Boolean,default:true},revision:{type:Number,default:0,min:0}
},{timestamps:true,collection:'loyalty_programs'});
programSchema.index({ownerId:1},{unique:true});programSchema.index({slug:1},{unique:true});
const cardSchema=new Schema({
 ownerId:ref('User'),programId:ref('LoyaltyProgram'),
 secretHash:{type:String,required:true,select:false},scanToken:{type:String,required:true},
 recoveryHash:{type:String,select:false},recoveryConfigured:{type:Boolean,default:false},
 code:{type:String,required:true,match:/^[0-9]{8}$/},
 reward:{type:String,required:true,immutable:true},target:{type:Number,required:true,min:2,max:30,immutable:true},
 stamps:{type:Number,default:0,min:0,max:30},visits:{type:Number,default:0,min:0},redeemed:{type:Number,default:0,min:0},
 revision:{type:Number,default:0,min:0},lastVisit:{type:Date,default:null}
},{timestamps:true,collection:'loyalty_cards'});
cardSchema.index({programId:1,secretHash:1},{unique:true});
cardSchema.index({programId:1,recoveryHash:1},{unique:true,partialFilterExpression:{recoveryHash:{$type:'string'}}});
cardSchema.index({ownerId:1,createdAt:1});
cardSchema.index({ownerId:1,code:1},{unique:true});cardSchema.index({ownerId:1,scanToken:1},{unique:true});
cardSchema.index({ownerId:1,lastVisit:-1,_id:-1});
const eventSchema=new Schema({
 ownerId:ref('User'),programId:ref('LoyaltyProgram'),cardId:ref('LoyaltyCard'),actorId:ref('User'),
 actorName:{type:String,required:true,immutable:true},kind:{type:String,enum:['stamp','redeem'],required:true,immutable:true},
 requestId:{type:String,required:true,immutable:true},beforeRevision:{type:Number,required:true,immutable:true},
 afterRevision:{type:Number,required:true,immutable:true},stamps:{type:Number,required:true,immutable:true},
 reward:{type:String,required:true,immutable:true},code:{type:String,required:true,immutable:true}
},{timestamps:{createdAt:true,updatedAt:false},collection:'loyalty_events'});
eventSchema.index({ownerId:1,requestId:1},{unique:true});eventSchema.index({ownerId:1,createdAt:-1,_id:-1});
export const LoyaltyProgram=mongoose.model('LoyaltyProgram',programSchema);
export const LoyaltyCard=mongoose.model('LoyaltyCard',cardSchema);
export const LoyaltyEvent=mongoose.model('LoyaltyEvent',eventSchema);
