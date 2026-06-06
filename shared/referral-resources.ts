// Real professional-referral resources for the "see a professional" pathway.
//
// Replaces the generic web-search link with curated, reputable directories so a
// flagged athlete is routed to an actual licensed clinician. A configured
// telehealth partner (server env) is prepended when present. This is referral
// guidance, not a clinical relationship.

export type ReferralType = "urgent" | "physical_therapist" | "sports_physician" | "telehealth";

export interface ReferralResource {
  id: string;
  label: string;
  description: string;
  url: string;
  type: ReferralType;
}

export const REFERRAL_RESOURCES: ReferralResource[] = [
  {
    id: "emergency",
    label: "Emergency / urgent care",
    description: "For severe symptoms — chest pain, loss of bladder/bowel control, sudden weakness or numbness, or trauma — seek urgent care or call your local emergency number now.",
    url: "https://www.cdc.gov/injury/index.html",
    type: "urgent",
  },
  {
    id: "choosept",
    label: "Find a Physical Therapist (ChoosePT / APTA)",
    description: "The American Physical Therapy Association's directory of licensed PTs near you.",
    url: "https://www.choosept.com/",
    type: "physical_therapist",
  },
  {
    id: "amssm",
    label: "Find a Sports Medicine Physician (AMSSM)",
    description: "American Medical Society for Sports Medicine directory of sports-medicine physicians.",
    url: "https://www.amssm.org/find-a-sports-med-physician",
    type: "sports_physician",
  },
  {
    id: "acsm",
    label: "ACSM ProFinder",
    description: "American College of Sports Medicine directory of certified professionals.",
    url: "https://www.acsm.org/",
    type: "sports_physician",
  },
];

/** Resources appropriate for a given severity. Red-flag includes the urgent-care
 * resource first; standard omits it. */
export function referralResourcesFor(severity: "red_flag" | "standard"): ReferralResource[] {
  return severity === "red_flag"
    ? REFERRAL_RESOURCES
    : REFERRAL_RESOURCES.filter((r) => r.type !== "urgent");
}
