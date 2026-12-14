const crypto = require("crypto");
const { promisify } = require("util");
const jwt = require("jsonwebtoken");
const Session = require("../../models/icaccounts/ICAccountSession");
const {
  wrap,
  cookie,
  options,
  hash,
  secret,
} = require("../../middleware/icAccountsAuth");
const scrypt = promisify(crypto.scrypt);
exports.login = wrap(async (req, res) => {
  const { username, password } = req.body || {};
  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    username.length > 128 ||
    password.length > 1024
  )
    return res
      .status(400)
      .json({ success: false, message: "Invalid credentials." });
  const [salt, expected] = process.env.IC_ACCOUNTS_PASSWORD_HASH.split(":");
  const actual = await scrypt(password, salt, 64);
  if (
    !crypto.timingSafeEqual(actual, Buffer.from(expected, "hex")) ||
    username.trim() !== process.env.IC_ACCOUNTS_USERNAME
  )
    return res
      .status(401)
      .json({ success: false, message: "Invalid username or password." });
  const jti = crypto.randomBytes(32).toString("hex"),
    now = new Date();
  await Session.create({
    sid: hash(jti),
    username: username.trim(),
    lastActivity: now,
    expiresAt: new Date(+now + 7200000),
  });
  const token = jwt.sign({ role: "icaccounts" }, secret(), {
    algorithm: "HS256",
    issuer: "otc-ic-accounts",
    audience: "ic-accounts",
    subject: username.trim(),
    jwtid: jti,
    expiresIn: "2h",
  });
  res
    .cookie(cookie, token, { ...options, maxAge: 7200000 })
    .json({
      success: true,
      user: { username: username.trim(), role: "icaccounts" },
    });
});
exports.session = (req, res) =>
  res.json({
    success: true,
    user: { username: req.icaSession.username, role: "icaccounts" },
  });
exports.logout = wrap(async (req, res) => {
  if (req.icaSession) await Session.deleteOne({ _id: req.icaSession._id });
  res.clearCookie(cookie, options).json({ success: true });
});
