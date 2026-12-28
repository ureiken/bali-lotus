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

  // Créneaux de réservation en ligne par jour / online reservation slots by weekday (24 h, America/Toronto).
  // Liste vide = fermé. Garder identique à ONLINE_RESERVATION_SLOTS_BY_WEEKDAY dans worker/worker.js.
  // Empty list = closed. Keep identical to ONLINE_RESERVATION_SLOTS_BY_WEEKDAY in worker/worker.js.
  // Vendredi et samedi : deux services. 7 h 30 comme dernier créneau reste à confirmer avec Bun.
  // Friday and Saturday: two services. 7:30 PM as the last slot is still to be confirmed with Bun.
  onlineReservationSlotsByWeekday: {
    Sunday:    ["17:00", "17:30", "18:00", "18:30", "19:00"],
    Monday:    [],
    Tuesday:   [],
    Wednesday: ["17:00", "17:30", "18:00", "18:30", "19:00"],
    Thursday:  ["17:00", "17:30", "18:00", "18:30", "19:00"],
    Friday:    ["17:00", "17:30", "19:00", "19:30"],
    Saturday:  ["17:00", "17:30", "19:00", "19:30"]
  },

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
