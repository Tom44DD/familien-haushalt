import type { Cadence, RewardType } from "@/types/household";

export type ChoreArea =
  | "Zimmer"
  | "Küche"
  | "Bad"
  | "Wohnzimmer"
  | "Flur"
  | "Haushalt"
  | "Büro"
  | "Draußen";

export interface ChoreTemplate {
  id: string;
  title: string;
  description: string;
  area: ChoreArea;
  cadence: Cadence;
  assigneeId: string;
  rewardType: RewardType;
  screenTimeMin: number;
  moneyEur: number;
}

export const CHORE_TEMPLATES: ChoreTemplate[] = [
  // --- Mia (8 Jahre – machbar & altersgerecht) ---
  {
    id: "tpl-mia-zimmer",
    title: "Zimmer aufräumen (Boden & Bett)",
    description: "Spielsachen in Kisten, Wäsche in den Korb, Decke glattziehen.",
    area: "Zimmer",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 10,
    moneyEur: 0,
  },
  {
    id: "tpl-mia-schreibtisch",
    title: "Schreibtisch / Maltisch sortieren",
    description: "Stifte, Blätter und Bastelkram wegräumen, Oberfläche abwischen.",
    area: "Zimmer",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 15,
    moneyEur: 0,
  },
  {
    id: "tpl-mia-waesche",
    title: "Schmutzwäsche einsammeln",
    description: "Wäsche aus Zimmer und Bad in den Wäschekorb bringen.",
    area: "Bad",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 10,
    moneyEur: 0,
  },
  {
    id: "tpl-mia-socken",
    title: "Socken paaren & wegräumen",
    description: "Saubere Socken sortieren und in die Schublade legen.",
    area: "Zimmer",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "money_eur",
    screenTimeMin: 0,
    moneyEur: 0.5,
  },
  {
    id: "tpl-mia-spuelmaschine",
    title: "Spülmaschine ausräumen (unten/Besteck)",
    description:
      "Besteckkorb und unzerbrechliche Teile einräumen (mit Eltern-Check).",
    area: "Küche",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
  {
    id: "tpl-mia-tisch",
    title: "Tisch decken / abräumen",
    description: "Teller, Gläser und Servietten hinstellen bzw. zurückbringen.",
    area: "Küche",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
  {
    id: "tpl-mia-muell",
    title: "Müllbeutel (Papier/Rest) rausbringen",
    description: "Kleinere Beutel zur Tonne bringen (ohne schwere Säcke).",
    area: "Flur",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "money_eur",
    screenTimeMin: 0,
    moneyEur: 0.5,
  },
  {
    id: "tpl-mia-schuhe",
    title: "Schuhregal ordnen",
    description: "Schuhe gerade stellen, nasse Schuhe auf die Matte.",
    area: "Flur",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },

  // --- Katze mitbetreuen (Mia, 8 Jahre) ---
  {
    id: "tpl-katze-wasser",
    title: "Katzen-Wassernapf frisch machen",
    description: "Napf ausspülen und frisches Wasser auffüllen.",
    area: "Küche",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
  {
    id: "tpl-katze-futter",
    title: "Katzenfutter hinstellen (nach Plan)",
    description: "Abgemessene Portion geben (Eltern prüfen Menge/Sorte).",
    area: "Küche",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
  {
    id: "tpl-katze-klo",
    title: "Katzenklo schaufeln",
    description: "Klumpen entfernen, danach gründlich Hände waschen.",
    area: "Bad",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "money_eur",
    screenTimeMin: 0,
    moneyEur: 0.5,
  },
  {
    id: "tpl-katze-spielzeug",
    title: "Kratzbaum & Spielzeug einsammeln",
    description:
      "Spielmäuse/Bälle zusammensuchen, Fellbüschel wegsaugen/wischen.",
    area: "Wohnzimmer",
    cadence: "weekly",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
  {
    id: "tpl-katze-spielzeit",
    title: "10 Min. Katzen-Spielzeit",
    description: "Mit Angel oder Ball auspowern (kein Ziehen am Schwanz).",
    area: "Wohnzimmer",
    cadence: "daily",
    assigneeId: "mia",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },

  // --- Eltern (Tom & Romina – ohne Guthaben) ---
  {
    id: "tpl-eltern-einkauf",
    title: "Wocheneinkauf & Vorräte planen",
    description:
      "Einkaufsliste prüfen, Mengen abstimmen, Bestellung/Einkauf erledigen.",
    area: "Küche",
    cadence: "weekly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-kuehlschrank",
    title: "Kühlschrank durchsehen & Reste verwerten",
    description:
      "MHD prüfen, Fächer auswischen, Kochideen für Reste festlegen.",
    area: "Küche",
    cadence: "weekly",
    assigneeId: "romina",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-kueche-grund",
    title: "Kochfeld, Backofen & Spüle Grundreinigung",
    description: "Fettlöser nutzen, Siebe reinigen, Armaturen kalkfrei machen.",
    area: "Küche",
    cadence: "weekly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-bad-grund",
    title: "Bad-Grundreinigung (WC, Dusche, Spiegel)",
    description:
      "Desinfektion/Reiniger anwenden, Fugen prüfen, Handtücher tauschen.",
    area: "Bad",
    cadence: "weekly",
    assigneeId: "romina",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-waesche",
    title: "Wäsche waschen, aufhängen & bügeln",
    description:
      "Waschladungen nach Temperatur trennen, Hemden/Textilien finishern.",
    area: "Haushalt",
    cadence: "daily",
    assigneeId: "romina",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-boden",
    title: "Boden wischen (Hartböden)",
    description: "Nach dem Saugen nebelfeucht wischen, Ecken mitnehmen.",
    area: "Haushalt",
    cadence: "weekly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-katzenstreu",
    title: "Katzenstreu komplett tauschen & Wanne waschen",
    description: "Alte Streu entsorgen, Wanne heiß auswaschen, neu befüllen.",
    area: "Bad",
    cadence: "monthly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-tierarzt",
    title: "Tierarzt-, Impf- & Futtervorrat prüfen",
    description:
      "Trocken-/Nassfutter-Reserve und Wurmkur/Termine im Blick behalten.",
    area: "Haushalt",
    cadence: "monthly",
    assigneeId: "romina",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-rechnungen",
    title: "Rechnungen, Verträge & Versicherungen prüfen",
    description: "Abschläge, Nebenkostenabrechnungen und Fristen abgleichen.",
    area: "Büro",
    cadence: "monthly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },
  {
    id: "tpl-eltern-auto",
    title: "Autocheck, Tanken & Innenraumpflege",
    description: "Reifendruck, Wischwasser, Müll raus, Saugen.",
    area: "Draußen",
    cadence: "monthly",
    assigneeId: "tom",
    rewardType: "screen_time_min",
    screenTimeMin: 0,
    moneyEur: 0,
  },

  // --- Für alle ---
  {
    id: "tpl-alle-sprint",
    title: "10-Minuten-Aufräum-Sprint",
    description:
      "Timer stellen und gemeinsam Flächen im Wohnzimmer frei machen.",
    area: "Wohnzimmer",
    cadence: "daily",
    assigneeId: "any",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
  {
    id: "tpl-alle-pfand",
    title: "Altpapier / Pfandflaschen sortieren",
    description:
      "Kartons falten, Pfand sammeln und für den nächsten Gang bereitstellen.",
    area: "Flur",
    cadence: "weekly",
    assigneeId: "any",
    rewardType: "money_eur",
    screenTimeMin: 0,
    moneyEur: 1.0,
  },
  {
    id: "tpl-alle-post",
    title: "Poststapel sichten & sortieren",
    description: "Werbung raus, Briefe in Ablage „Erledigen/Ablage“ legen.",
    area: "Büro",
    cadence: "weekly",
    assigneeId: "any",
    rewardType: "screen_time_min",
    screenTimeMin: 5,
    moneyEur: 0,
  },
];