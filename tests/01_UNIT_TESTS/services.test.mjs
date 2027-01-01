import assert from "node:assert/strict";
import { test } from "node:test";
import { REQUIRED, groups, jobName, offers, price, profileText, toggle, workspaceServices } from "../../src/services.js";

const offer = (code) => offers.find((o) => o.service_code === code);

test("26 offers, each in one group", () => {
  assert.equal(offers.length, 26);
  assert.deepEqual(groups.flatMap((g) => g.offers.map((o) => o.service_code)).sort(), offers.map((o) => o.service_code).sort());
});

test("prices include GST and match the price page", () => {
  assert.equal(price(offer("SVC-DES-01")), "$218.90 per project");
  assert.equal(price(offer("SVC-DES-09")), "$5.50 per image");
  assert.equal(price(offer("SVC-AER-02")), "From $1,650 per project");
  for (const o of offers) assert.doesNotMatch(price(o), /undefined|NaN/);
});

test("no market price reaches the browser", () => {
  for (const o of offers) assert.ok(!Object.keys(o).some((k) => k.startsWith("market_")));
});

test("the required offer stays and an offer without a workspace service cannot be chosen", () => {
  assert.deepEqual(toggle([REQUIRED], offer(REQUIRED)), [REQUIRED]);
  assert.deepEqual(toggle([REQUIRED], offer("SVC-DES-02")), [REQUIRED]);
});

test("offers that share a workspace service replace each other", () => {
  const one = toggle([REQUIRED], offer("SVC-DES-08"));
  const two = toggle(one, offer("SVC-DES-09"));
  assert.deepEqual(two, [REQUIRED, "SVC-DES-09"]);
  assert.deepEqual(toggle(two, offer("SVC-DES-09")), [REQUIRED]);
});

test("a full selection never repeats an ID", () => {
  const ids = workspaceServices(offers.reduce(toggle, [REQUIRED]));
  assert.equal(ids.length, 14);
  assert.equal(new Set(ids).size, 14);
  assert.equal(ids[0], "Site_Information_Service");
});

test("the assistant gets the service ID with the name", () => {
  assert.equal(profileText("Orthomosaic & Textured Mesh"), "Orthomosaic & Textured Mesh (Existing_Site_Modelling_Service)");
});

test("a shared service shows both names", () => {
  assert.equal(jobName("Exterior_Concept_Visualisation_Service"), "5-View Architectural Exterior Design or Exterior Images");
  assert.equal(jobName("Unknown_Service"), "Unknown_Service");
});
