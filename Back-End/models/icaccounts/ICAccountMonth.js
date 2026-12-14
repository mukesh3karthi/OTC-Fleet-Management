const mongoose = require('mongoose');
const schema = new mongoose.Schema({month:{type:String,required:true,unique:true,match:/^\d{4}-(0[1-9]|1[0-2])$/},locked:{type:Boolean,default:false},revision:{type:Number,default:0}}, {timestamps:true,collection:'icaccountmonths'});
module.exports=mongoose.models.ICAccountMonth || mongoose.model('ICAccountMonth',schema);
