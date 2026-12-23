import mongoose from 'mongoose';
const offer = new mongoose.Schema({ priceMinor: Number, start: Date, end: Date }, {_id:false});
const plan = new mongoose.Schema({ term: {type:String,enum:['monthly','semiannual','annual']}, priceMinor: {type:Number,default:null}, currency:String, offer:{type:offer,default:null} }, {_id:false});
const schema = new mongoose.Schema({
  _id: {type:String,default:'commercial'},
  contactPhone: {type:String,required:true},
  plans: {type:[plan],required:true},
  updatedBy: {type:mongoose.Schema.Types.ObjectId,ref:'User'}
}, {timestamps:true});
export const LoyaltySettings = mongoose.model('LoyaltySettings', schema);
