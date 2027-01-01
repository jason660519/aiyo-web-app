import assert from "node:assert/strict";
import { test } from "node:test";
import { REQUIRED, groups, jobName, offers, price, profileText, toggle } from "../../src/services.js";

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

test("offers that share a workspace service can be chosen together", () => {
  const both = ["SVC-DES-08", "SVC-DES-09"].map(offer).reduce(toggle, [REQUIRED]);
  assert.deepEqual(both, [REQUIRED, "SVC-DES-08", "SVC-DES-09"]);
  assert.deepEqual(toggle(both, offer("SVC-DES-08")), [REQUIRED, "SVC-DES-09"]);
});

test("every orderable offer can be chosen once", () => {
  const all = offers.reduce(toggle, [REQUIRED]);
  assert.equal(all.length, 16);
  assert.equal(new Set(all).size, 16);
});

test("the assistant gets the service ID with the name", () => {
  assert.equal(profileText("Orthomosaic & Textured Mesh"), "Orthomosaic & Textured Mesh (Existing_Site_Modelling_Service)");
});

test("a job names the chosen offers, or both when the study does not say", () => {
  const id = "Exterior_Concept_Visualisation_Service";
  const [views, images] = ["5-View Architectural Exterior Design", "Exterior Images"];
  assert.equal(jobName(id, [{ service_code: "SVC-DES-09" }]), images);
  assert.equal(jobName(id, [{ service_code: "SVC-DES-08" }, { service_code: "SVC-DES-09" }]), `${views} and ${images}`);
  assert.equal(jobName(id), `${views} or ${images}`);
  assert.equal(jobName("Unknown_Service"), "Unknown_Service");
});
