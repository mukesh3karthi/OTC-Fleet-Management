"use strict";

// Run from a trusted backend terminal only. Passwords are never command arguments.
const path = require("node:path");
const readline = require("node:readline");
const { createInterface } = require("node:readline/promises");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const { provisionAdmin } = require("../controllers/adminCredentials");

dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

function hiddenPassword(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || !process.stdout.isTTY || typeof input.setRawMode !== "function")
      return reject(new Error("Run this command in an interactive terminal."));
    let value = "";
    const wasRaw = Boolean(input.isRaw);
    readline.emitKeypressEvents(input);
    process.stdout.write(prompt);
    input.setRawMode(true);
    input.resume();
    function finish(error) {
      input.removeListener("keypress", onKey);
      input.setRawMode(wasRaw);
      input.pause();
      process.stdout.write("\n");
      const result = value;
      value = "";
      if (error) reject(error);
      else resolve(result);
    }
    function onKey(text, key = {}) {
      if ((key.ctrl && key.name === "c") || (key.ctrl && key.name === "d") || key.name === "escape")
        return finish(new Error("Setup cancelled."));
      if (key.name === "return" || key.name === "enter") return finish();
      if (key.name === "backspace") {
        value = Array.from(value).slice(0, -1).join("");
        return;
      }
      if (text && !key.ctrl && !key.meta && !/[\x00-\x1f\x7f]/.test(text) && value.length + text.length <= 128)
        value += text;
    }
    input.on("keypress", onKey);
  });
}

async function run() {
  const username = process.argv[2];
  if (!username || process.argv.length !== 3)
    throw new Error("Usage: node scripts/setupAdmin.js OTCL (username only).");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing.");
  if (!process.stdin.isTTY) throw new Error("An interactive terminal is required.");
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "otcFleetDB", autoIndex: false });
  console.log("Connected database:", mongoose.connection.name);
  console.log("Administrator:", username);
  console.log("This provisions a database-only Main Administrator account or migrates the previous legacy record.");
  console.log("It cannot reset an already-provisioned administrator. Use My Profile for further password changes.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let confirmation;
  try { confirmation = await rl.question("Confirm this is the intended database. Type SETUP to continue: "); }
  finally { rl.close(); }
  if (confirmation.trim() !== "SETUP") throw new Error("Setup cancelled.");
  const password = await hiddenPassword("New administrator password (12–128 characters, hidden): ");
  const confirm = await hiddenPassword("Confirm new administrator password (hidden): ");
  if (password !== confirm) throw new Error("Passwords do not match; no changes made.");
  const result = await provisionAdmin(username, password);
  console.log("Administrator provisioned:", result.username);
  console.log("The database contains a salted password hash, never the plaintext password.");
}
run().catch((error) => {
  // Avoid printing unexpected driver error objects, which may expose connection details.
  console.error("Setup did not complete:", error.code === 11000 ? "Account already exists." :
    /^(Usage:|MONGODB_URI is missing|An interactive terminal|Run this command|Setup cancelled|Passwords do not match|Use a valid|Use a password|Administrator account already|Existing legacy|Administrator record changed)/.test(error.message) ?
      error.message : "Check the database connection, permissions and configuration.");
  process.exitCode = 1;
}).finally(async () => { await mongoose.disconnect().catch(() => {}); });
