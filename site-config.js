// ============================================================================
//  Bali Lotus — réglages faciles à modifier / easy-to-edit settings
// ============================================================================
window.BL_CONFIG = {

  // Commande en ligne pour emporter / online takeout ordering.
  // false : masque les liens et boutons de commande en ligne (la fonction reste en place).
  // true  : réactive la commande en ligne pour emporter, telle qu'avant.
  // false: hides the online takeout links and buttons (the feature stays in place).
  // true : turns online takeout ordering back on, exactly as before.
  takeoutEnabled: false,

  // Numéro de cellulaire qui reçoit les commandes pour emporter par texto.
  // Format : "+15145551234" ou "5145551234".
  // Laisser vide ("") tant que le numéro n'est pas connu : l'application de
  // messagerie du client lui demandera alors de choisir le destinataire.
  takeoutSmsNumber: "",

  // Coupure des réservations en ligne pour le soir même / same-day online reservation cutoff.
  // À partir de cette heure (America/Toronto), aujourd'hui n'est plus réservable en ligne.
  // From this America/Toronto time, today can no longer be booked online.
  sameDayCutoff: "16:30",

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

  // Table d'hôte avec « Un plat de votre choix » : choix du plat.
  comboChoice: {
    // Catégories du menu proposées pour le choix (ids de menu-data.js).
    // Les desserts et breuvages sont exclus.
    allowedCategories: ["soupes", "entrees", "riz", "mixtes", "poulet", "boeuf", "porc", "crevettes"],

    // Exceptions : plats qui ne peuvent pas être choisis.
    // Ajouter le nom français exact du plat, tel qu'écrit au menu, par exemple :
    //   "Délice du Vietnam",
    //   "Poulet Général Tao"
    excludedDishes: [
    ]
  }
};
