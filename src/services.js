/* services.json is generated from service_catalog: aiyo-database, scripts/export_price_list.py --with-service-ids.
   Never edit it by hand. */
import catalogue from "./services.json" with { type: "json" };

export const offers = catalogue.services;

/* Every study includes this one. */
export const REQUIRED = "SVC-DES-01";

const STAGES = {
  concept_design: "Concept design",
  details_design: "Detailed design",
  aerial_modelling: "Aerial modelling",
  webapp_subscription: "Online platform",
};
const UNITS = {
  per_project: "per project",
  per_construction_type: "per building type",
  per_time: "per design",
  per_image: "per image",
  per_hour: "per hour",
  per_second: "per second",
  per_flight: "per flight",
  per_month: "per month",
};

export const groups = Object.entries(STAGES).map(([stage, title]) => ({
  title,
  offers: offers.filter((o) => o.stage === stage),
}));

export function price(offer) {
  const amount = offer.price_inc_tax.toLocaleString("en-AU", {
    style: "currency",
    currency: offer.currency,
    minimumFractionDigits: Number.isInteger(offer.price_inc_tax) ? 0 : 2,
  });
  return `${offer.is_starting_price ? "From " : ""}${amount} ${UNITS[offer.billing_unit]}`;
}

/* A study stores the workspace service, and two offers can share one. Until the offer itself is stored,
   a study holds one offer of each, so choosing one replaces the other. */
export function toggle(selected, offer) {
  if (offer.service_code === REQUIRED || !offer.workspace_service) return selected;
  if (selected.includes(offer.service_code)) return selected.filter((c) => c !== offer.service_code);
  const same = offers
    .filter((o) => o.workspace_service === offer.workspace_service)
    .map((o) => o.service_code);
  return [...selected.filter((c) => !same.includes(c)), offer.service_code];
}

/* What the assistant is told: its prompt knows services by ID. */
export const profileText = (name) => {
  const offer = offers.find((o) => o.name_en === name);
  return offer?.workspace_service ? `${name} (${offer.workspace_service})` : name;
};

/* The IDs create_study accepts, in catalogue order. */
export const workspaceServices = (selected) =>
  offers.filter((o) => selected.includes(o.service_code)).map((o) => o.workspace_service);

/* Both names when two offers share the workspace service. */
export const jobName = (id) =>
  offers.filter((o) => o.workspace_service === id).map((o) => o.name_en).join(" or ") || id;
