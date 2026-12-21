import { Cadence, RewardType } from "@/types/household";

export type ChoreTemplate = {
  id: string;
  area: "Zimmer" | "Flur" | "Küche" | "Bad";
  title: string;
  description: string;
  cadence: Cadence;
  assigneeId: string;
  rewardType: RewardType;
  screenTimeMin: number;
  moneyEur: number;
};

export const CHORE_TEMPLATES: ChoreTemplate[] = [
  {
    id: "tpl-zimmer-aufraeumen",
    area: "Zimmer",
    title: "Zimmer aufräumen",
    description: "Boden frei machen, Spielsachen in Kisten, Schreibtisch sortieren.",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 15,
    moneyEur: 0,
  },
  {
    id: "tpl-waesche-korb",
    area: "Zimmer",
    title: "Wäsche in den Korb",
    description: "Schmutzige Kleidung einsammeln und in den Wäschekorb legen.",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 10,
    moneyEur: 0,
  },
  {
    id: "tpl-flur-saugen",
    area: "Flur",
    title: "Flur saugen & Schuhe ordnen",
    description: "Eingangsbereich saugen, Jacken aufhängen, Schuhe an die Leiste.",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "both",
    screenTimeMin: 15,
    moneyEur: 1,
  },
  {
    id: "tpl-kueche-spuelmaschine",
    area: "Küche",
    title: "Spülmaschine ein- oder ausräumen",
    description: "Geschirr sauber einsortieren und Arbeitsplatte abwischen.",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 15,
    moneyEur: 0,
  },
  {
    id: "tpl-bad-waschbecken",
    area: "Bad",
    title: "Waschbecken & Spiegel wischen",
    description: "Armatur und Spiegel streifenfrei reinigen, Handtücher glattziehen.",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "money_eur",
    screenTimeMin: 0,
    moneyEur: 1.5,
  },
  {
    id: "tpl-orga-einkauf",
    area: "Küche",
    title: "Wocheneinkauf & Vorräte planen",
    description: "Einkaufsliste prüfen und Bestellung/Einkauf koordinieren (ohne Guthaben).",
    cadence: "weekly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
];