import assert from "node:assert/strict";
import { test } from "node:test";
import { getRoleHomeTab } from "../src/roleRouting.ts";

test("each original role opens its existing dashboard tab", () => {
  assert.equal(getRoleHomeTab("owner"), "overview");
  assert.equal(getRoleHomeTab("admin"), "orders");
  assert.equal(getRoleHomeTab("salesman"), "salesman");
  assert.equal(getRoleHomeTab("production_supervisor"), "production");
  assert.equal(getRoleHomeTab("auditor"), "reports");
});
