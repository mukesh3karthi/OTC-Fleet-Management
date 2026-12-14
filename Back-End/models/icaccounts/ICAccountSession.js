const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  sid: {type:String, required:true, unique:true},
  username: {type:String, required:true},
  lastActivity: {type:Date, required:true},
  expiresAt: {type:Date, required:true, index:{expireAfterSeconds:0}}
}, {collection:'icaccountsessions'});
module.exports = mongoose.models.ICAccountSession || mongoose.model('ICAccountSession',schema);
