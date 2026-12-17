import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { createServer } from "vite";

test("centralized Key Account presentation and request isolation", async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });
  const saved = {
    fetch: globalThis.fetch,
    window: globalThis.window,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
  };
  try {
    globalThis.window = {
      location: { origin: "http://fixture.test" },
      dispatchEvent() {},
      innerWidth: 1200,
    };
    globalThis.localStorage = {
      getItem() {
        return null;
      },
    };
    globalThis.sessionStorage = {
      getItem() {
        return null;
      },
    };
    const access = await server.ssrLoadModule(
      "/src/administration/administrationAccess.js",
    );
    const api = await server.ssrLoadModule(
      "/src/administration/employeeSessionApi.js",
    );
    const { default: Modal } = await server.ssrLoadModule(
      "/src/ordermanagement/Tripcreatemodal.jsx",
    );
    const { default: Sidebar } = await server.ssrLoadModule(
      "/src/component/Sidebar.jsx",
    );
    const employee = {
      id: "fixture-a",
      employeeCode: "OTL-TEST001",
      employeeName: "Verified Employee",
      designation: "Engineer",
      roleStatus: "Active",
      mustChangePassword: false,
      effectivePermissions: [
        "orderManagement.dashboard.view",
        "orderManagement.orders.view",
        "orderManagement.orders.add",
      ],
    };
    const render = (element, identity = employee, path = "/") =>
      renderToString(
        React.createElement(
          MemoryRouter,
          { initialEntries: [path] },
          React.createElement(
            access.EmployeeAccessContext.Provider,
            { value: identity },
            element,
          ),
        ),
      );
    api.seedEmployeeLogin({ success: true, employee });
    assert.equal(api.takeEmployeeLogin().employee.id, employee.id);
    assert.equal(api.takeEmployeeLogin(), null);
    api.setVerifiedEmployee(employee);
    const noop = () => {},
      field = () => noop;
    for (const movementType of [
      "Crane",
      "Intercarting",
      "Line Movement",
      "Project Movement",
    ]) {
      const tripForm = {
        movementType,
        assignedKam: employee.employeeName,
        customer: "Customer",
        contactPerson: "Contact",
        contactNumber: "12345",
        email: "a@example.test",
        enquiryDate: "2026-12-14",
        placementDate: "2026-12-15",
        origin: "A",
        destination: "B",
        distance: "10",
        totalVehicles: 1,
        materialType: "Test",
        weight: "1",
        remark: "",
        siteLocation: "",
        period: "",
        dieselScope: "",
        originPincode: "600001",
        destinationPincode: "600002",
        vehicleRequirements: [
          {
            requirementId: "r",
            vehicleType: "Trailer",
            quantity: 1,
            dimensions: { length: "1", width: "1", height: "1" },
          },
        ],
      };
      const html = render(
        React.createElement(Modal, {
          showTripModal: true,
          tripForm,
          tripUpload: [],
          handleTripFieldChange: field,
          handleVehicleFieldChange: field,
          handleMovementTypeChange: noop,
        }),
      );
      assert.ok(html.includes("Verified Employee"), movementType);
      assert.ok(
        !html.includes("Login required") &&
          !html.includes("Key Account credentials"),
      );
      assert.match(html, /readOnly/);
    }
    const viewer = {
      ...employee,
      effectivePermissions: [
        "orderManagement.dashboard.view",
        "orderManagement.orders.view",
        "orderManagement.lifecycle.view",
      ],
    };
    const button = React.createElement(
      access.KeyAccountPermission,
      { permission: "orders.add" },
      "ADD_CONTROL",
    );
    assert.ok(render(button).includes("ADD_CONTROL"));
    assert.ok(!render(button, viewer).includes("ADD_CONTROL"));
    const sidebar = render(
      React.createElement(Sidebar, {
        employee: viewer,
        collapsed: false,
        setCollapsed: noop,
      }),
      viewer,
    );
    assert.ok(sidebar.includes("Order Management"));
    assert.ok(
      !sidebar.includes("Human Resources") &&
        !sidebar.includes("Access Management"),
    );
    const commonOnly = {
      ...employee,
      effectivePermissions: ["orderManagement.dashboard.view"],
    };
    const personalMenu = render(
      React.createElement(Sidebar, {
        employee: viewer,
        collapsed: false,
        setCollapsed: noop,
      }),
      viewer,
      "/trip-dashboard/key-account",
    );
    assert.match(personalMenu, /href="\/trip-dashboard"/);
    assert.match(personalMenu, /href="\/trip-dashboard\/key-account"/);
    assert.ok(
      personalMenu.includes("sidebar-submenu-link active") &&
        personalMenu.includes('aria-expanded="true"'),
    );
    const commonMenu = render(
      React.createElement(Sidebar, {
        employee: commonOnly,
        collapsed: false,
        setCollapsed: noop,
      }),
      commonOnly,
      "/trip-dashboard",
    );
    assert.match(commonMenu, /href="\/trip-dashboard"/);
    assert.ok(!commonMenu.includes("Key-Account"));
    const { default: EmployeeLayout } = await server.ssrLoadModule(
      "/src/administration/EmployeeSession.jsx",
    );
    const route = (path) =>
      React.createElement(
        Routes,
        null,
        React.createElement(
          Route,
          { path, element: React.createElement(EmployeeLayout) },
          React.createElement(Route, {
            index: true,
            element: React.createElement("p", null, "AUTHORIZED_PAGE"),
          }),
        ),
      );
    const session = (identity, path) =>
      render(
        React.createElement(
          access.EmployeeSessionContext.Provider,
          {
            value: {
              employee: identity,
              refresh: noop,
              logout: noop,
              clear: noop,
            },
          },
          route(path),
        ),
        identity,
        path,
      );
    assert.ok(
      session(commonOnly, "/trip-dashboard").includes("AUTHORIZED_PAGE"),
    );
    assert.ok(
      !session(commonOnly, "/trip-dashboard/key-account").includes(
        "AUTHORIZED_PAGE",
      ),
    );
    const dashboardOnly = {
      ...employee,
      effectivePermissions: ["dashboard.view"],
    };
    assert.ok(
      !session(dashboardOnly, "/trip-dashboard").includes("AUTHORIZED_PAGE"),
    );
    assert.ok(session(dashboardOnly, "/dashboard").includes("AUTHORIZED_PAGE"));
    const { default: Overview } = await server.ssrLoadModule(
      "/src/pages/OrderManagement.jsx",
    );
    const company = [
      {
        _id: "completed",
        customer: "Completed Customer",
        movementType: "Line Movement",
        totalVehicles: 1,
        stage: "Trip Complete",
        invoicePayment: {
          invoiceNumber: "private",
          invoiceDate: "2026-12-14",
          totalAmount: 100,
          receivedAmount: 100,
        },
        allocatedVehicles: [
          {
            vehicleNumber: "TEST1",
            unloading: { status: "Completed", pointOutDate: "2026-12-14" },
          },
        ],
      },
      {
        _id: "moving",
        customer: "Moving Customer",
        totalVehicles: 1,
        stage: "Tracking",
        allocatedVehicles: [
          {
            vehicleNumber: "TEST2",
            status: "Moving",
            dailyTracking: [{ status: "Moving" }],
          },
        ],
      },
      {
        _id: "pending",
        customer: "Pending Customer",
        status: "Pending",
        stage: "Order Finalization",
      },
    ];
    const projected = company.map(({ invoicePayment, ...order }) => ({
      ...order,
      dashboardInvoiceFullyPaid: Boolean(invoicePayment),
    }));
    const originalOverview = render(
      React.createElement(Overview, { providedOrders: company }),
    );
    const safeOverview = render(
      React.createElement(Overview, { providedOrders: projected }),
    );
    assert.equal(safeOverview, originalOverview);
    for (const label of [
      "Total Orders",
      "In Transit",
      "Pending Action",
      "Completed",
      "Order Pipeline",
      "Live Movement",
      "All KAMs",
    ])
      assert.ok(safeOverview.includes(label), label);
    let requests = 0,
      release;
    globalThis.fetch = () => {
      requests++;
      return new Promise((resolve) => {
        release = () =>
          resolve(new Response(JSON.stringify({ success: true, data: [] })));
      });
    };
    const one = api.keyAccountFetch("http://fixture.test/api/triporders"),
      two = api.keyAccountFetch("http://fixture.test/api/triporders");
    assert.equal(requests, 1);
    release();
    await Promise.all([one, two]);
    requests = 0;
    const create = api.keyAccountFetch("http://fixture.test/api/triporders", {
      method: "POST",
      body: "{}",
    });
    await assert.rejects(
      api.keyAccountFetch("http://fixture.test/api/triporders", {
        method: "POST",
        body: "{}",
      }),
      /already in progress/,
    );
    assert.equal(requests, 1);
    release();
    await create;
    const revoked = api.keyAccountFetch("http://fixture.test/api/triporders");
    api.setVerifiedEmployee(viewer);
    release();
    await assert.rejects(revoked, /session changed/);
    assert.equal(api.canKeyAccount("orders.add"), false);
    const stale = api.keyAccountFetch("http://fixture.test/api/triporders");
    api.clearEmployeeRequests();
    release();
    await assert.rejects(stale, /session changed/);
  } finally {
    Object.assign(globalThis, saved);
    await server.close();
  }
});
