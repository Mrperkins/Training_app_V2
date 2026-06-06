// Deterministic WADA Prohibited-List screen.
//
// A curated, offline lookup of well-known prohibited substances + their common
// aliases/street names, grouped by WADA class (S0–S9, P1, M1–M3). This runs
// BEFORE any LLM call so a known banned ingredient is flagged instantly and
// reliably — the LLM is only a fallback for unrecognised names. This is a
// screening aid, NOT legal/medical advice, and is not the complete Prohibited
// List (which WADA updates annually).

export type WadaRisk = "prohibited" | "high_risk" | "caution" | "clean" | "unknown";

export interface WadaClassDef {
  /** WADA class code, e.g. "S1". */
  code: string;
  label: string;
  /** "always" = banned at all times; "in_competition" = banned in competition only. */
  scope: "always" | "in_competition";
  /** Lowercased substance names + aliases that fall in this class. */
  substances: string[];
}

// Representative (not exhaustive) entries per class. Matching is substring-based
// on a normalised name, so brand suffixes ("ostarine mk-2866") still match.
export const WADA_CLASSES: WadaClassDef[] = [
  {
    code: "S1", label: "Anabolic Agents", scope: "always",
    substances: [
      "stanozolol", "winstrol", "nandrolone", "deca-durabolin", "trenbolone", "tren",
      "boldenone", "equipoise", "oxandrolone", "anavar", "methandienone", "dianabol", "dbol",
      "oxymetholone", "anadrol", "drostanolone", "masteron", "testosterone enanthate",
      "testosterone cypionate", "sustanon", "dhea", "androstenedione", "epiandrosterone",
      // SARMs
      "ostarine", "mk-2866", "enobosarm", "ligandrol", "lgd-4033", "andarine", "s4",
      "rad-140", "testolone", "yk-11", "s-23", "cardarine", "gw-501516", "gw1516", "sr9009", "stenabolic",
      "clenbuterol", "zilpaterol",
    ],
  },
  {
    code: "S2", label: "Peptide Hormones / Growth Factors", scope: "always",
    substances: [
      "epo", "erythropoietin", "darbepoetin", "cera", "hgh", "somatropin", "growth hormone",
      "igf-1", "ghrp-6", "ghrp-2", "ipamorelin", "cjc-1295", "sermorelin", "hexarelin",
      "tb-500", "thymosin beta-4", "bpc-157", "hcg", "gonadotropin",
    ],
  },
  {
    code: "S3", label: "Beta-2 Agonists", scope: "always",
    substances: ["higenamine", "norcoclaurine", "formoterol", "salbutamol", "vilanterol", "terbutaline"],
  },
  {
    code: "S4", label: "Hormone & Metabolic Modulators", scope: "always",
    substances: [
      "aromasin", "exemestane", "anastrozole", "arimidex", "letrozole", "femara",
      "tamoxifen", "nolvadex", "clomiphene", "clomid", "raloxifene", "meldonium", "mildronate", "gw1516",
    ],
  },
  {
    code: "S5", label: "Diuretics & Masking Agents", scope: "always",
    substances: ["furosemide", "lasix", "spironolactone", "hydrochlorothiazide", "acetazolamide", "probenecid", "desmopressin"],
  },
  {
    code: "S6", label: "Stimulants", scope: "in_competition",
    substances: [
      "dmaa", "1,3-dimethylamylamine", "methylhexanamine", "dmha", "octodrine",
      "1,4-dimethylamylamine", "ephedrine", "ephedra", "ma huang", "amphetamine", "methamphetamine",
      "modafinil", "sibutramine", "phenpromethamine", "tuaminoheptane",
      "synephrine", "bitter orange", "cocaine", "mdma",
    ],
  },
  {
    code: "S7", label: "Narcotics", scope: "in_competition",
    substances: ["morphine", "oxycodone", "fentanyl", "hydromorphone", "methadone", "pethidine"],
  },
  {
    code: "S8", label: "Cannabinoids", scope: "in_competition",
    substances: ["thc", "tetrahydrocannabinol", "synthetic cannabinoid", "jwh-018", "spice"],
  },
  {
    code: "S9", label: "Glucocorticoids (injected/oral)", scope: "in_competition",
    substances: ["prednisone", "prednisolone", "dexamethasone", "triamcinolone", "betamethasone"],
  },
];

// Ingredients commonly flagged for contamination / under-the-radar risk even
// when not themselves a named substance above.
const HIGH_RISK_INGREDIENTS = [
  "proprietary blend", "yohimbine", "hordenine", "deer antler", "geranium",
  "tribulus", "epicatechin", "laxogenin", "turkesterone", "ecdysterone", "ecdysteroids",
];

// Strong "certified clean" signals — third-party batch testing.
const CLEAN_SIGNALS = ["nsf certified for sport", "informed sport", "informed choice", "bscg certified"];

function normalize(s: string): string {
  return s.toLowerCase().replace(/[®™]/g, "").replace(/\s+/g, " ").trim();
}

export interface WadaCheckResult {
  risk: WadaRisk;
  /** Matched WADA class code, if any. */
  classCode: string | null;
  classLabel: string | null;
  scope: "always" | "in_competition" | null;
  matchedTerm: string | null;
  notes: string;
  /** True when the deterministic screen produced a definitive answer (skip LLM). */
  definitive: boolean;
}

/** Deterministic screen of a supplement/substance name against the curated list. */
export function checkWadaSubstance(name: string): WadaCheckResult {
  const n = normalize(name);
  if (!n) return { risk: "unknown", classCode: null, classLabel: null, scope: null, matchedTerm: null, notes: "No name provided.", definitive: false };

  for (const cls of WADA_CLASSES) {
    for (const sub of cls.substances) {
      if (n.includes(sub)) {
        const risk: WadaRisk = "prohibited";
        return {
          risk, classCode: cls.code, classLabel: cls.label, scope: cls.scope, matchedTerm: sub,
          notes: `Matches WADA ${cls.code} (${cls.label}) — prohibited ${cls.scope === "always" ? "at all times" : "in competition"}. Matched on "${sub}".`,
          definitive: true,
        };
      }
    }
  }
  for (const ing of HIGH_RISK_INGREDIENTS) {
    if (n.includes(ing)) {
      return {
        risk: "high_risk", classCode: null, classLabel: null, scope: null, matchedTerm: ing,
        notes: `Contains "${ing}", which is associated with contamination or borderline-prohibited status. Verify a third-party-tested batch.`,
        definitive: false, // let the LLM add nuance, but we already warn
      };
    }
  }
  for (const sig of CLEAN_SIGNALS) {
    if (n.includes(sig)) {
      return {
        risk: "clean", classCode: null, classLabel: null, scope: null, matchedTerm: sig,
        notes: `Mentions "${sig}" third-party certification — lowest contamination risk, but always confirm the specific lot/batch.`,
        definitive: false,
      };
    }
  }
  return {
    risk: "unknown", classCode: null, classLabel: null, scope: null, matchedTerm: null,
    notes: "Not found in the offline screen. This does not mean it is permitted — confirm against the current WADA Prohibited List and prefer batch-tested products.",
    definitive: false,
  };
}
