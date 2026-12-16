import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";
import { movementActionGroups, movementModules, toggleMovementGroup, applyIntercartingSection } from "../src/administration/intercartingPermissionPresentation.js";

const require = createRequire(import.meta.url);
const { registry, validatePermissions } = require("../../Back-End/models/administration/Role.js");
const groups = movementActionGroups(registry);

test("movement controls partition existing identifiers without dashboard or accounts grants", () => {
  assert.deepEqual(groups.map(group => group.name), ["Access", "View", "Add", "Edit", "Delete", "Release", "Export", "Close"]);
  const keys = groups.flatMap(group => group.permissions);
  const existing = movementModules(registry).flatMap(module => module.actions.filter(action => action.assignable !== false).map(action => `${module.key}.${action.key}`));
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual([...keys].sort(), existing.sort());
  assert.deepEqual(groups[0].permissions, ["intercarting.movementEntry.view"]);
  const initial = new Set(["icAccounts.payments.view", "intercarting.dashboard.view", "intercarting.dailyLogs.view", "intercarting.view"]);
  assert.deepEqual(movementActionGroups(registry), groups);
  for (const group of groups) {
    const changed = toggleMovementGroup(registry, initial, group);
    for (const permission of initial) assert.ok(changed.has(permission));
    assert.deepEqual(validatePermissions([...changed].filter(key => key !== "intercarting.view")), [...changed].filter(key => key !== "intercarting.view").sort());
  }
  assert.equal(initial.size, 4);
  let selected = new Set();
  for (const group of groups) selected = toggleMovementGroup(registry, selected, group);
  assert.deepEqual([...selected].sort(), [...keys].sort());
  const viewOnly = new Set([...selected].filter(key => key.endsWith(".view")));
  assert.equal(viewOnly.size, movementModules(registry).length);
  for (const group of groups.filter(group => ["access", "view"].includes(group.key)))
    selected = toggleMovementGroup(registry, selected, group);
  assert.equal(selected.size, 0);
  const access = toggleMovementGroup(registry, new Set(["intercarting.dashboard.view"]), groups[0]);
  assert.deepEqual([...access].sort(), ["intercarting.dashboard.view", "intercarting.movementEntry.view"]);
});

test("Intercarting renders only major access controls and preserves partial detailed grants", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const saved = { window: globalThis.window, localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage };
  try {
    globalThis.window = { innerWidth: 1200, location: { origin: "http://fixture.test" } };
    globalThis.localStorage = globalThis.sessionStorage = { getItem() { return null; }, removeItem() {} };
    const { PermissionMatrix } = await server.ssrLoadModule("/src/administration/EmployeePermissions.jsx");
    const render = selected => renderToString(React.createElement(PermissionMatrix, {
      registry, selected, disabled: false, onPermissionAction() {}, onSectionAction() {},
    }));
    const selected = new Set(["intercarting.dailyLogs.view", "intercarting.absentReports.close", "icAccounts.view"]);
    const html = render(selected);
    const section = html.split('<section class="employee-permission-group">').find(value => value.includes('<span>Intercarting</span>'));
    assert.equal((section.match(/<article /g) || []).length, 3);
    assert.match(section, /<strong>Intercarting Dashboard<\/strong>/);
    assert.match(section, /<strong>Movement Entry<\/strong>/);
    assert.ok(!section.includes("<details>"));
    assert.ok(!section.includes("Daily Logs View"));
    assert.match(section, /Partial existing access/);
    assert.ok(!section.includes("Intercarting Login"));
    assert.ok(!section.includes("Vehicle Details / Intercarting"));
    assert.match(html, /IC Accounts/);
    assert.equal(selected.size, 3);
    assert.match(section, /0<!-- --> \/ <!-- -->3/);
  } finally { Object.assign(globalThis, saved); await server.close(); }
});

test("section Select All, View Only and Clear All preserve unrelated and legacy grants", () => {
  const preserved = ["intercarting.view", "icAccounts.monthlyEntry.edit", "tracking.updates.view"];
  const selected = applyIntercartingSection(registry, new Set(preserved), "select");
  const keys = registry.filter(module => module.parent === "intercarting").flatMap(module => module.actions.filter(action => action.assignable !== false).map(action => `${module.key}.${action.key}`));
  assert.equal(selected.size, keys.length + preserved.length);
  keys.forEach(key => assert.ok(selected.has(key)));
  const viewed = applyIntercartingSection(registry, selected, "view");
  assert.deepEqual([...viewed].sort(), [...preserved, ...keys.filter(key => key.endsWith(".view"))].sort());
  const cleared = applyIntercartingSection(registry, viewed, "clear");
  assert.deepEqual([...cleared].sort(), preserved.sort());
});
