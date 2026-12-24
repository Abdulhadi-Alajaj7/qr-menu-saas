import mongoose from 'mongoose';
const {Schema}=mongoose;
const ref=model=>({type:Schema.Types.ObjectId,ref:model,required:true,immutable:true});
const binding=new Schema({
 ownerId:ref('User'),programId:ref('LoyaltyProgram'),cardId:ref('LoyaltyCard'),provider:{type:String,enum:['google','apple'],default:'google',immutable:true},
 locale:{type:String,enum:['ar','tr','en'],default:'en'},updateTag:{type:Number,default:0},registrationFence:{type:Number,default:0},version:{type:Number,default:1},syncedVersion:{type:Number,default:0},ready:{type:Boolean,default:false},syncedActive:{type:Boolean,default:null},dirty:{type:Boolean,default:true},
 leaseToken:{type:String,default:null},leaseUntil:{type:Date,default:null},nextAttemptAt:{type:Date,default:Date.now},attempts:{type:Number,default:0}
},{timestamps:true,collection:'loyalty_wallet_bindings'});
binding.index({cardId:1,provider:1},{unique:true});
binding.index({ownerId:1});binding.index({provider:1,dirty:1,nextAttemptAt:1,leaseUntil:1});
export const WalletBinding=mongoose.model('LoyaltyWalletBinding',binding);
