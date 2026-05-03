// Task #419 — Commitment Contract Staking.
// Hardcoded charity list for forfeit destinations. Keep this list small and
// curated — onboarding new charities is explicitly out of scope. The `key`
// is the persisted enum-like value stored on commitment_contracts; never
// reuse a key for a different charity, even if the display name changes.

export type CommitmentCharityKey =
  | "aha"
  | "msf"
  | "charity_water"
  | "wounded_warrior";

export interface CommitmentCharity {
  key: CommitmentCharityKey;
  name: string;
  blurb: string;
  url: string;
}

export const COMMITMENT_CHARITIES: CommitmentCharity[] = [
  {
    key: "aha",
    name: "American Heart Association",
    blurb: "Cardiovascular disease research and prevention.",
    url: "https://www.heart.org/",
  },
  {
    key: "msf",
    name: "Médecins Sans Frontières",
    blurb: "Independent emergency medical aid worldwide.",
    url: "https://www.doctorswithoutborders.org/",
  },
  {
    key: "charity_water",
    name: "charity: water",
    blurb: "Clean drinking water for communities in need.",
    url: "https://www.charitywater.org/",
  },
  {
    key: "wounded_warrior",
    name: "Wounded Warrior Project",
    blurb: "Programs for injured post-9/11 veterans.",
    url: "https://www.woundedwarriorproject.org/",
  },
];

export function isCommitmentCharityKey(v: unknown): v is CommitmentCharityKey {
  return typeof v === "string" && COMMITMENT_CHARITIES.some(c => c.key === v);
}

export function getCommitmentCharity(key: string): CommitmentCharity | undefined {
  return COMMITMENT_CHARITIES.find(c => c.key === key);
}
