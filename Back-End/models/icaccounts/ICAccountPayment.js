const mongoose=require('mongoose');
const schema=new mongoose.Schema({month:{type:String,required:true,index:true},vendorName:{type:String,required:true},amount:{type:Number,required:true,min:0.01,validate:Number.isFinite},date:{type:String,required:true},mode:{type:String,required:true},reference:{type:String,required:true},remarks:String},{timestamps:true,collection:'icaccountpayments'});
schema.index({month:1,vendorName:1,reference:1},{unique:true});
module.exports=mongoose.models.ICAccountPayment || mongoose.model('ICAccountPayment',schema);
