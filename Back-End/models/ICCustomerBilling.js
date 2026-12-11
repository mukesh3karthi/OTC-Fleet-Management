const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  nameKey: { type: String, required: true, unique: true },
  customerName: { type: String, required: true, trim: true, maxlength: 200 },
  email: { type: String, trim: true, maxlength: 254, default: "", validate: { validator: value => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), message: "Invalid customer email" } },
  startDay: { type: Number, required: true, min: 1, max: 31, validate: Number.isInteger },
  endDay: { type: Number, required: true, min: 0, max: 31, validate: Number.isInteger },
}, { timestamps: true });
module.exports = mongoose.model("ICCustomerBilling", schema);
