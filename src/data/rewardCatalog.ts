export type RewardCatalogItem = {
  id: string;
  label: string;
  type: "screen_time_min" | "money_eur";
  amount: number;
  description: string;
};

export const REWARD_CATALOG: RewardCatalogItem[] = [
  {
    id: "rw-screen-15",
    label: "15 Min. Handy-Spielzeit",
    type: "screen_time_min",
    amount: 15,
    description: "Zusätzliche Bildschirmzeit für heute.",
  },
  {
    id: "rw-screen-30",
    label: "30 Min. Handy-Spielzeit",
    type: "screen_time_min",
    amount: 30,
    description: "Halbe Stunde extra zum Spielen oder Schauen.",
  },
  {
    id: "rw-movie-night",
    label: "Filmauswahl am Wochenende",
    type: "screen_time_min",
    amount: 60,
    description: "Einlösbar gegen 60 Min. Spielzeit-Guthaben.",
  },
  {
    id: "rw-money-2",
    label: "2,00 € Auszahlung",
    type: "money_eur",
    amount: 2,
    description: "Direkte Auszahlung aus dem Taschengeld-Konto.",
  },
  {
    id: "rw-money-5",
    label: "5,00 € Auszahlung",
    type: "money_eur",
    amount: 5,
    description: "Größere Auszahlung oder Beitrag für einen Wunsch.",
  },
];