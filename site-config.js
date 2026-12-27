// ============================================================================
//  Bali Lotus — réglages faciles à modifier / easy-to-edit settings
// ============================================================================
window.BL_CONFIG = {

  // Commande en ligne pour emporter / online takeout ordering.
  // false : masque les liens et boutons de commande en ligne (la fonction reste en place).
  // true  : réactive la commande en ligne pour emporter, telle qu'avant.
  // false: hides the online takeout links and buttons (the feature stays in place).
  // true : turns online takeout ordering back on, exactly as before.
  // Production default: false. Staging sets true for testing only.
  takeoutEnabled: false,

  // Coupure de 17 h pour la commande en ligne / 5 PM ET online-ordering cutoff.
  // Production default: true (coupure active). Staging sets false for testing only.
  // Production default: true (cutoff on). Staging sets false for testing only.
  takeoutCutoffEnabled: true,

  // Numéro de cellulaire qui reçoit les commandes pour emporter par texto.
  // Format : "+15145551234" ou "5145551234".
  // Laisser vide ("") tant que le numéro n'est pas connu : l'application de
  // messagerie du client lui demandera alors de choisir le destinataire.
  takeoutSmsNumber: "",

  // Heures d'ouverture. Une ligne par groupe de jours.
  // closed: true affiche « Fermé » / « Closed ».
  hours: [
    { days: ["Lundi et mardi", "Monday & Tuesday"], closed: true },
    { days: ["Mercredi et jeudi", "Wednesday & Thursday"],
      time: ["Souper seulement, de 17 h à 21 h", "Dinner only, 5 PM to 9 PM"] },
    { days: ["Vendredi et samedi", "Friday & Saturday"],
      time: ["Souper seulement, de 17 h à 22 h", "Dinner only, 5 PM to 10 PM"] },
    { days: ["Dimanche", "Sunday"],
      time: ["Souper seulement, de 17 h à 21 h", "Dinner only, 5 PM to 9 PM"] }
  ],

  // Horaire des Fêtes : avis affiché sous les heures jusqu'à la fin de la journée « until » (incluse).
  // Mettre enabled: false pour le masquer tout de suite.
  // Holiday notice shown under the hours through the end of the "until" day (inclusive).
  // Set enabled: false to hide it right away.
  holidayNotice: {
    enabled: true,
    until: "2026-12-26",
    title: ["Horaires des Fêtes", "Holiday hours"],
    lines: [
      ["Fermé les 23, 24 et 25 décembre pour les vacances des Fêtes.", "Closed December 23, 24 and 25 for the holidays."],
      ["Nous vous retrouvons le 26 décembre. Joyeuses Fêtes !", "We'll see you on December 26. Happy holidays!"]
    ]
  },

  // Souper Gastronomique : soupe, rouleau inclus, plat, puis riz sauf certains plats mixtes.
  comboChoice: {
    soupCategory: "soupes",
    includedEntree: { fr: "Rouleau impérial", en: "Imperial Roll" },
    mainCategories: ["mixtes", "poulet", "boeuf", "porc", "crevettes"],
    riceCategory: "riz",
    // Plats mixtes déjà servis avec nouilles, vermicelle ou riz : pas de choix de riz.
    noRiceDishes: ["Délice du Vietnam", "Assiettes impériales", "Nid de Lotus", "Soupe Phnom Penh"],
    // Exceptions parmi les plats mixtes : le riz reste offert et obligatoire.
    riceRequiredMixtes: ["Poulet Général Tao", "Brochettes combinées", "Délice thaïlandais"]
  },

  // Riz des tables d'hôte et du Souper Gastronomique / table d'hôte and Gourmet Dinner rice.
  // Inclus sans frais : Riz blanc à la vapeur, Vermicelle de riz.
  // Included at no charge: steamed white rice, rice vermicelli.
  // otherRice: "extra"  = les autres riz ci-dessous sont offerts avec le supplément indiqué.
  // otherRice: "remove" = seuls les riz inclus sont offerts (pas de supplément).
  // otherRice: "extra"  = the other rices below are offered for the surcharge shown.
  // otherRice: "remove" = only the included rices are offered (no surcharge).
  // Suppléments confirmés par Bun (27 déc. 2026). Un riz absent de cette liste n'est pas offert.
  // Surcharges confirmed by Bun (Dec 27, 2026). A rice missing from this list is not offered.
  comboRice: {
    included: ["Riz blanc à la vapeur", "Vermicelle de riz"],
    otherRice: "extra",
    extraPrices: {
      "Riz thaï": "3,95",
      "Riz vietnamien": "3,95",
      "Riz cambodgien": "5,95",
      "Riz aux légumes": "7,95"
    }
  },

  // Autres tables d'hôte avec un choix explicite au menu. Souper du Roi et Spécial du chef restent fixes.
  // Other table d'hôte dinners with an explicit menu choice. King's Dinner and Chef's Special stay fixed.
  tableDhoteChoices: {
    "tdh-0": {
      soups: 0,
      rice: true,
      mains: [
        { key: "mandarin-brochettes-poulet", name: ["Brochettes orientales (poulet)", "Oriental skewers (chicken)"] },
        { key: "mandarin-porc-kirirom", name: ["Porc Kirirom", "Kirirom Pork"] },
        { key: "mandarin-poulet-kroeung", name: ["Poulet Kroeung", "Kroeung Chicken"] }
      ],
      included: [
        ["Soupe du jour", "Soup of the day"],
        ["Rouleaux impériaux (2)", "Imperial rolls (2)"]
      ]
    },
    "tdh-4": {
      soups: 1,
      rice: true,
      included: [
        ["Rouleaux impériaux (2)", "Imperial rolls (2)"],
        ["Crevettes d'Angkor", "Angkor Shrimp"]
      ]
    },
    "tdh-5": {
      soups: 2,
      rice: true,
      // Souper du Bali est pour 2 personnes : un choix de riz par personne, chaque supplément compté séparément.
      // Souper du Bali is for 2 people: one rice choice per person, each surcharge counted separately.
      ricePicks: 2,
      included: [
        ["Rouleaux impériaux (4)", "Imperial rolls (4)"],
        ["Salade Phnom Penh", "Phnom Penh Salad"],
        ["Poulet Pai Linh", "Pai Linh Chicken"],
        ["Crevettes Chieng Maï", "Chiang Mai Shrimp"]
      ]
    }
  }
};
