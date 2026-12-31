// Exercise real Luau execution and the limits around campaign scripts.
import assert from "node:assert/strict";
import test from "node:test";
import { runLuau } from "./luau.ts";

test("runs typed Luau and returns structured data", async () => {
  const values = await runLuau(`
    local hours: number = 4
    hours += 2
    return hours, { "outbound", "return" }
  `);
  assert.deepEqual(values, [6, ["outbound", "return"]]);
});

test("scripts have isolated globals and no host bindings", async () => {
  await runLuau("previous = 42");
  const values = await runLuau("return previous, process, js, io, os, loadstring");
  assert.deepEqual(values, [null, null, null, null, null, null]);
  await assert.rejects(runLuau('return require("./package.json")'), /module not found/);
});

test("reports syntax and runtime errors with a line number", async () => {
  await assert.rejects(runLuau("return +"), /syntax error: main.luau:1/);
  await assert.rejects(runLuau('error("missing")'), /main.luau:1: missing/);
});

test("stops runaway scripts and can run again", async () => {
  await assert.rejects(runLuau("while true do end"), /interrupt budget/);
  assert.deepEqual(await runLuau("return 1"), [1]);
});

test("bounds source size, VM memory and returned data", async () => {
  await assert.rejects(runLuau(" ".repeat(65_537)), RangeError);
  await assert.rejects(runLuau("return buffer.create(40 * 1024 * 1024)"), /memory error/);
  await assert.rejects(runLuau('return string.rep("a", 1100000)'), /result exceeds/);
});
