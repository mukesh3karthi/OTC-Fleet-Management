"use strict";
// Session probe uses the verified Main Administrator, not a separate Accounts login.
exports.session = (req, res) => res.json({
  success: true,
  user: { username: req.user.username, role: "admin" },
});
