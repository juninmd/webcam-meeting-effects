// Rode com: npm test
import test from "node:test";
import assert from "node:assert";
import { meetLink, meetPage } from "../app/src/meet-page.ts";

test("aceita link, código ou nada, e recusa outros endereços", () => {
  const room = "https://meet.google.com/abc-defg-hij";
  for (const t of [room, "meet.google.com/abc-defg-hij", " http://meet.google.com/abc-defg-hij ", "abc-defg-hij", "ABCDEFGHIJ"]) {
    assert.match(meetLink(t) ?? "", /^https:\/\/meet\.google\.com\/abc-?defg-?hij$/);
  }
  assert.strictEqual(meetLink(""), "https://meet.google.com/");
  for (const t of ["https://evil.com/meet.google.com", "https://meet.google.com.evil.com/", "https://meet.google.com@evil.com/", "oi"]) assert.strictEqual(meetLink(t), null);
});

test("o script da página do Meet não depende de nada de fora", () => {
  const run = new Function("window", "location", "navigator", `(${meetPage.toString()})()`);
  const media = { enumerateDevices: async () => [] } as Record<string, unknown>;
  run({}, { hostname: "meet.google.com" }, { mediaDevices: media });
  assert.strictEqual(typeof media.getUserMedia, "function");
  const other = {} as Record<string, unknown>;
  run({}, { hostname: "example.com" }, { mediaDevices: other });
  assert.deepStrictEqual(other, {});
});
