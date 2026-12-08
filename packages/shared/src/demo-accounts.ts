export type DemoAccountKey = "seller" | "admin" | "arbitrator" | "buyer1" | "buyer2";

export interface DemoAccount {
  key: DemoAccountKey;
  label: string;
  role: string;
  isModerator: boolean;
  isArbitrator: boolean;
  isTreasury: boolean;
  address: string;
  privateKey: string;
  profile: { displayName: string; bio: string };
  // fictitious, used by the seed
  legalIdentity: { legalName: string; country: string; contactEmail: string };
}

// public test keys - NEVER mention real assets
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    key: "seller",
    label: "Seller",
    role: "Member who creates listings, delivers work, and publishes products",
    isModerator: false,
    isArbitrator: false,
    isTreasury: false,
    address: "0xfA216eb3642C7DB083189AD1a6Fd19035A9e444e",
    privateKey: "0x66db22772695dfad514f1ce7a6d20a39da45cc7a4948de30b9ccd425380822e6",
    profile: {
      displayName: "Mara Ozola Studio",
      bio: "Illustrator and 3D artist taking commissions.",
    },
    legalIdentity: {
      legalName: "Māra Ozola",
      country: "Latvia",
      contactEmail: "mara.ozola@example.org",
    },
  },
  {
    key: "admin",
    label: "Admin",
    role: "Platform arbitrator and moderator",
    isModerator: true,
    isArbitrator: true,
    isTreasury: true,
    address: "0x6C95E3d8Ce8d0fa6B9Ea93EC9F621537D8008921",
    privateKey: "0x24c5c827377b8f4805591921a5a446e9499a018975836622397bd753281be403",
    profile: {
      displayName: "Platform Admin",
      bio: "Platform arbitrator, treasury, and moderator.",
    },
    legalIdentity: {
      legalName: "Group4 Platform Administration",
      country: "Latvia",
      contactEmail: "admin@example.org",
    },
  },
  {
    key: "arbitrator",
    label: "Arbitrator",
    role: "Independent arbitrator with no other platform duty",
    isModerator: false,
    isArbitrator: true,
    isTreasury: false,
    address: "0x5cc5f7F5aB6633D240CD1aA0A8f1130A65F5EbC5",
    privateKey: "0xce6ec71666f4931c3c891c8ebe631d3fda913265b2a8a329198c90ed5d3ef3de",
    profile: {
      displayName: "Independent Arbitrator",
      bio: "Independent arbitrator with no other platform duty.",
    },
    legalIdentity: {
      legalName: "Jānis Bērziņš",
      country: "Latvia",
      contactEmail: "janis.berzins@example.org",
    },
  },
  {
    key: "buyer1",
    label: "Buyer 1",
    role: "Member who commissions work",
    isModerator: false,
    isArbitrator: false,
    isTreasury: false,
    address: "0x3bD42D12045C8c2229019a637E91bf63e5cA30e0",
    privateKey: "0x7469a7dd226852f271f2021038d9f860c19ce2abe2fdc3e9738050ac168fa622",
    profile: { displayName: "Buyer One", bio: "Commissions custom work." },
    legalIdentity: {
      legalName: "Elza Kalniņa",
      country: "Latvia",
      contactEmail: "elza.kalnina@example.org",
    },
  },
  {
    key: "buyer2",
    label: "Buyer 2",
    role: "Member who buys products and can commission a second order",
    isModerator: false,
    isArbitrator: false,
    isTreasury: false,
    address: "0x3252A82807c50273a77A44E8048235b0263ADa35",
    privateKey: "0x8c2a43de3ea28770e3c53fecdc90b9bd0d5063e403e80f95b39e22738864bcd2",
    profile: { displayName: "Buyer Two", bio: "Buys ready-made products." },
    legalIdentity: {
      legalName: "Tomass Liepa",
      country: "Estonia",
      contactEmail: "tomass.liepa@example.org",
    },
  },
];

export function demoAccount(key: DemoAccountKey): DemoAccount {
  const account = DEMO_ACCOUNTS.find((candidate) => candidate.key === key);
  if (account === undefined) throw new Error(`Unknown demo account ${key}`);
  return account;
}

export const DEMO_ARBITRATORS: readonly string[] = DEMO_ACCOUNTS.filter((a) => a.isArbitrator).map(
  (a) => a.address,
);
export const DEMO_TREASURY: string = demoAccount("admin").address;
