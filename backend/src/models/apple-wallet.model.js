import mongoose from 'mongoose';
const {Schema}=mongoose;
const registration=new Schema({
 bindingId:{type:Schema.Types.ObjectId,ref:'LoyaltyWalletBinding',required:true,immutable:true},
 ownerId:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
 deviceHash:{type:String,required:true,immutable:true},pushToken:{type:String,required:true,select:false},
 pending:{type:Boolean,default:true},pendingTag:{type:Number,default:0},attempts:{type:Number,default:0},nextAttemptAt:{type:Date,default:Date.now},leaseToken:{type:String,default:null},leaseUntil:{type:Date,default:null},acceptedAt:{type:Date,default:null}
},{timestamps:true,collection:'loyalty_apple_wallet_registrations'});
registration.index({bindingId:1,deviceHash:1},{unique:true});registration.index({deviceHash:1,bindingId:1});registration.index({ownerId:1});registration.index({pending:1,nextAttemptAt:1,leaseUntil:1});
const counter=new Schema({_id:String,value:{type:Number,default:0}},{versionKey:false,collection:'loyalty_wallet_counters'});
export const AppleRegistration=mongoose.model('LoyaltyAppleWalletRegistration',registration);
export const WalletCounter=mongoose.model('LoyaltyWalletCounter',counter);

// Short-lived opaque download ticket enables native Safari/Wallet handoff
// without putting the browser recovery secret in a URL, cookie or referrer.
const download=new Schema({
 tokenHash:{type:String,required:true,immutable:true},
 ownerId:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
 programId:{type:Schema.Types.ObjectId,ref:'LoyaltyProgram',required:true,immutable:true},
 cardId:{type:Schema.Types.ObjectId,ref:'LoyaltyCard',required:true,immutable:true},
 locale:{type:String,enum:['ar','tr','en'],default:'en'},expiresAt:{type:Date,required:true},uses:{type:Number,default:0}
},{timestamps:false,collection:'loyalty_wallet_downloads'});
download.index({tokenHash:1},{unique:true});download.index({expiresAt:1},{expireAfterSeconds:0});
export const WalletDownload=mongoose.model('LoyaltyWalletDownload',download);
