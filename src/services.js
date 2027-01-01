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

export function toggle(selected, offer) {
  if (offer.service_code === REQUIRED || !offer.workspace_service) return selected;
  return selected.includes(offer.service_code)
    ? selected.filter((c) => c !== offer.service_code)
    : [...selected, offer.service_code];
}

/* What the assistant is told: its prompt knows services by ID. */
export const profileText = (name) => {
  const offer = offers.find((o) => o.name_en === name);
  return offer?.workspace_service ? `${name} (${offer.workspace_service})` : name;
};

/* A job covers one workspace service, which two offers can share. Studies made before offers were stored, and
   those the assistant makes, do not say which one was meant, so both names show. */
export function jobName(id, chosen) {
  const codes = (chosen || []).map((c) => c.service_code);
  const sharing = offers.filter((o) => o.workspace_service === id);
  const named = sharing.filter((o) => codes.includes(o.service_code));
  return named.length
    ? named.map((o) => o.name_en).join(" and ")
    : sharing.map((o) => o.name_en).join(" or ") || id;
}
