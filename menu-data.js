
// Menu data transcribed from Restaurant Bali-Lotus Facebook menu photos (high-res 960x1440 copies).
window.BL_MENU = {
  spice: { fr: ["", "Légèrement épicé", "Moyennement épicé", "Épicé", "Très épicé"], en: ["", "Mildly spicy", "Medium spicy", "Spicy", "Very spicy"] },
  categories: [
    { id: "soupes", fr: "Soupes", en: "Soups", items: [
      { n: ["Cambodgienne", "Cambodian"], d: ["Poulet avec riz et citron", "Chicken with rice and lemon"], p: "6,95" },
      { n: ["Vietnamienne", "Vietnamese"], d: ["Bœuf avec vermicelle de riz", "Beef with rice vermicelli"], p: "6,95" },
      { n: ["Singapour Wonton", "Singapore Wonton"], d: ["Papillotes dans un tourbillon exquis", "Wontons in an exquisite broth"], p: "7,50" },
      { n: ["Suprême de crabe et cresson", "Crab Supreme and Watercress"], d: ["Goberge avec vermicelle de riz et cresson", "Pollock with rice vermicelli and watercress"], p: "7,50" },
      { n: ["Thaïlandaise", "Thai"], s: 2, d: ["Vermicelle de riz avec une sauce au curry", "Rice vermicelli with curry sauce"], p: "7,50" },
      { n: ["Tom Yam thaïlandaise", "Thai Tom Yam"], s: 4, d: ["Crevettes dans un bouillon de légumes généreusement épicé", "Shrimp in a generously spiced vegetable broth"], p: "7,50" }
    ]},
    { id: "entrees", fr: "Entrées", en: "Appetizers", items: [
      { n: ["Rouleaux impériaux", "Imperial Rolls"], d: ["Deux rouleaux croustillants farcis de porc", "Two crispy rolls filled with pork"], p: "7,50" },
      { n: ["Papillotes orientales", "Oriental Parcels"], d: ["Porc dans une pâte croustillante", "Pork in a crispy pastry"], p: "10,95" },
      { n: ["Salade cambodgienne", "Cambodian Salad"], d: ["Lamelles de poulet et laitue avec sauce impériale", "Sliced chicken and lettuce with imperial sauce"], p: "13,95" },
      { n: ["Salade Phnom Penh", "Phnom Penh Salad"], d: ["Lamelles de poulet, crevettes et laitue accompagnée d'une sauce du chef", "Sliced chicken, shrimp and lettuce with the chef's sauce"], p: "16,95" },
      { n: ["Assiette végétarienne", "Vegetarian Plate"], d: ["Assiette de légumes sautés", "Plate of stir-fried vegetables"], p: "18,95" }
    ]},
    { id: "riz", fr: "Riz", en: "Rice", items: [
      { n: ["Riz cambodgien", "Cambodian Rice"], d: ["Riz frit à l'orientale avec œufs et jambon", "Oriental-style fried rice with eggs and ham"], p: "10,95" },
      { n: ["Riz vietnamien", "Vietnamese Rice"], d: ["Riz vapeur avec lamelles de poulet et sauce impériale", "Steamed rice with sliced chicken and imperial sauce"], p: "5,95" },
      { n: ["Riz thaï", "Thai Rice"], s: 2, d: ["Riz vapeur avec sauce au curry", "Steamed rice with curry sauce"], p: "5,95" },
      { n: ["Riz aux légumes", "Vegetable Rice"], d: ["Riz frit aux légumes", "Fried rice with vegetables"], p: "14,95" },
      { n: ["Riz blanc à la vapeur", "Steamed White Rice"], p: "4,25" },
      { n: ["Vermicelle de riz", "Rice Vermicelli"], p: "4,25" }
    ]},
    // includesSide: true = le plat est déjà servi avec nouilles, vermicelle ou riz : pas de choix de riz en table d'hôte.
    // includesSide: true = the dish already comes with noodles, vermicelli or rice: no rice choice in a table d'hôte.
    { id: "mixtes", fr: "Plats mixtes", en: "Combination Plates", items: [
      { n: ["Délice du Vietnam", "Vietnam Delight"], includesSide: true, d: ["Plat de crevettes, bœuf et rouleaux impériaux servi avec vermicelle de riz et laitue, accompagné d'une sauce impériale", "Shrimp, beef and imperial rolls served with rice vermicelli and lettuce, with imperial sauce"], p: "26,95" },
      { n: ["Délice thaïlandais", "Thai Delight"], s: 2, d: ["Bœuf et crevettes sautés avec poivrons rouges et verts dans une sauce spéciale épicée", "Beef and shrimp stir-fried with red and green peppers in a special spicy sauce"], p: "24,95" },
      { n: ["Brochettes combinées", "Combined Skewers"], s: 1, d: ["Brochettes de bœuf et poulet nappées d'une sauce aux oignons doux", "Beef and chicken skewers topped with sweet onion sauce"], p: "23,95" },
      { n: ["Assiettes impériales", "Imperial Plates"], includesSide: true, d: ["Plat de viande, vermicelle de riz et laitue, accompagné d'une sauce légère", "Meat, rice vermicelli and lettuce, with a light sauce"],
        opts: [ { n: ["Bœuf et poulet", "Beef and chicken"], p: "24,95" }, { n: ["Suprême de crabe (goberge) et poulet", "Crab supreme (pollock) and chicken"], p: "24,95" }, { n: ["Crevettes", "Shrimp"], p: "25,95" } ] },
      { n: ["Nid de Lotus", "Lotus Nest"], includesSide: true, d: ["Nouilles frites sautées aux légumes", "Fried noodles stir-fried with vegetables"],
        opts: [ { n: ["Aux légumes", "With vegetables"], p: "25,95" }, { n: ["Poulet", "Chicken"], p: "26,95" }, { n: ["Suprême de crabe (goberge) et crevettes", "Crab supreme (pollock) and shrimp"], p: "26,95" } ] },
      { n: ["Soupe Phnom Penh", "Phnom Penh Soup"], includesSide: true, d: ["Soupe repas dans un bouillon exquis, servie avec vermicelle de riz", "A meal-sized soup in an exquisite broth, served with rice vermicelli"],
        opts: [ { n: ["Bœuf", "Beef"], p: "17,95" }, { n: ["Crevettes", "Shrimp"], p: "19,95" } ] },
      { n: ["Poulet Général Tao", "General Tao Chicken"], includesSide: true, d: ["Poulet croustillant nappé d'une généreuse sauce tao servi avec du riz", "Crispy chicken topped with a generous Tao sauce, served with rice"], p: "26,95" }
    ]},
    { id: "poulet", fr: "Poulet", en: "Chicken", items: [
      { n: ["Brochettes orientales", "Oriental Skewers"], s: 1, d: ["Brochettes de poulet nappées d'une sauce aux oignons doux", "Chicken skewers topped with sweet onion sauce"], p: "21,95" },
      { n: ["Poulet pékinois", "Peking Chicken"], d: ["Pané dans une sauce aigre-douce", "Breaded, in a sweet and sour sauce"], p: "21,95" },
      { n: ["Poulet Kroeung", "Kroeung Chicken"], s: 2, d: ["Sauté aux légumes et citronnelle", "Stir-fried with vegetables and lemongrass"], p: "21,95" },
      { n: ["Poulet aux cinq parfums", "Five-Spice Chicken"], d: ["Sauté aux légumes et aux épices cinq parfums", "Stir-fried with vegetables and five-spice"], p: "21,95" },
      { n: ["Poulet au gingembre", "Ginger Chicken"], s: 2, d: ["Sauté aux légumes et gingembre frais", "Stir-fried with vegetables and fresh ginger"], p: "21,95" },
      { n: ["Poulet Kirirom", "Kirirom Chicken"], d: ["Sauté aux champignons", "Stir-fried with mushrooms"], p: "21,95" },
      { n: ["Poulet thaïlandais", "Thai Chicken"], s: 2, d: ["Mariné au curry et crème de coco", "Marinated in curry and coconut cream"], p: "21,95" }
    ]},
    { id: "boeuf", fr: "Bœuf", en: "Beef", items: [
      { n: ["Brochettes orientales", "Oriental Skewers"], s: 1, d: ["Brochettes de bœuf nappées d'une sauce aux oignons doux", "Beef skewers topped with sweet onion sauce"], p: "24,95" },
      { n: ["Bœuf Bali", "Bali Beef"], d: ["Sauté aux brocolis", "Stir-fried with broccoli"], p: "24,95" },
      { n: ["Bœuf oriental", "Oriental Beef"], d: ["Sauté aux légumes et tomates", "Stir-fried with vegetables and tomatoes"], p: "24,95" },
      { n: ["Bœuf Kroeung", "Kroeung Beef"], s: 2, d: ["Sauté aux légumes et citronnelle", "Stir-fried with vegetables and lemongrass"], p: "24,95" },
      { n: ["Bœuf Koral", "Koral Beef"], s: 4, d: ["Sauté avec poivrons rouges et généreusement épicé", "Stir-fried with red peppers and generously spiced"], p: "24,95" },
      { n: ["Nouilles au bœuf", "Beef Noodles"], includesSide: true, d: ["Sauté aux légumes avec nouilles orientales", "Stir-fried with vegetables and oriental noodles"], p: "27,95" }
    ]},
    { id: "porc", fr: "Porc", en: "Pork", items: [
      { n: ["Porc Kroeung", "Kroeung Pork"], s: 2, d: ["Sauté aux légumes et citronnelle", "Stir-fried with vegetables and lemongrass"], p: "21,95" },
      { n: ["Porc Kirirom", "Kirirom Pork"], d: ["Sauté aux champignons", "Stir-fried with mushrooms"], p: "21,95" },
      { n: ["Porc Exotic", "Exotic Pork"], s: 1, d: ["Sauté aux légumes avec sauce poivrée", "Stir-fried with vegetables in a pepper sauce"], p: "21,95" },
      { n: ["Porc Koral", "Koral Pork"], s: 4, d: ["Sauté aux poivrons rouges généreusement épicé", "Stir-fried with red peppers, generously spiced"], p: "21,95" },
      { n: ["Porc Khmer au gingembre", "Khmer Pork with Ginger"], s: 2, d: ["Sauté aux légumes et gingembre frais", "Stir-fried with vegetables and fresh ginger"], p: "21,95" }
    ]},
    { id: "crevettes", fr: "Crevettes", en: "Shrimp", items: [
      { n: ["Crevettes Pattaya", "Pattaya Shrimp"], s: 1, d: ["Sautées au soya à la façon thaïlandaise", "Stir-fried with soy sauce, Thai style"], p: "24,95" },
      { n: ["Demoiselles de Mékong", "Mekong Maidens"], d: ["Panées dans une sauce aigre-douce", "Breaded, in a sweet and sour sauce"], p: "24,95" },
      { n: ["Vahinés de Tahiti", "Tahitian Vahinés"], s: 2, d: ["Panées dans une sauce au curry", "Breaded, in a curry sauce"], p: "24,95" },
      { n: ["Crevettes Bokor", "Bokor Shrimp"], s: 2, d: ["Sautées aux légumes et citronnelle", "Stir-fried with vegetables and lemongrass"], p: "24,95" },
      { n: ["Crevettes Bangkok", "Bangkok Shrimp"], s: 4, d: ["Sautées aux légumes, sauce à l'ananas", "Stir-fried with vegetables, pineapple sauce"], p: "24,95" },
      { n: ["Délices Koral", "Koral Delights"], d: ["Sauté aux légumes et gingembre frais", "Stir-fried with vegetables and fresh ginger"], p: "24,95" },
      { n: ["Crevettes thaïlandaises", "Thai Shrimp"], s: 2, d: ["Mariné au curry et crème de coco", "Marinated in curry and coconut cream"], p: "24,95" }
    ]},
    { id: "desserts", fr: "Desserts et breuvages", en: "Desserts & Drinks", compact: true, items: [
      { n: ["Beignet", "Donut"], p: "4,25" },
      { n: ["Biscuits aux amandes", "Almond Cookies"], p: "4,25" },
      { n: ["Pouding Angkorwat", "Angkor Wat Pudding"], p: "5,50" },
      { n: ["Liqueurs douces", "Soft Drinks"], p: "4,25" },
      { n: ["Perrier / eau de source", "Perrier / Spring Water"], p: "4,25" },
      { n: ["Lait", "Milk"], p: "4,25" },
      { n: ["Café", "Coffee"], p: "3,95" },
      { n: ["Thé au jasmin ou tisane", "Jasmine Tea or Herbal Tea"], p: "3,95" }
    ]}
  ],
  tabledhote: [
    { n: ["Souper Mandarin", "Mandarin Dinner"], p: "35,95", u: ["", ""], lines: [
      ["Soupe du jour", "Soup of the day"], ["Rouleaux impériaux (2)", "Imperial rolls (2)"],
      ["Brochettes orientales (poulet)", "Oriental skewers (chicken)", "ou", "or"], ["Porc Kirirom", "Kirirom Pork", "ou", "or"], ["Poulet Kroeung", "Kroeung Chicken"],
      ["Accompagné de riz blanc", "Served with white rice"], ["Dessert", "Dessert"], ["Thé au jasmin ou café", "Jasmine tea or coffee"] ] },
    { n: ["Souper Gastronomique", "Gourmet Dinner"], p: "38,95", u: ["par personne", "per person"], featured: true, lines: [
      ["Une soupe au choix", "A soup of your choice"], ["Rouleaux impériaux (2)", "Imperial rolls (2)"], ["Un plat de votre choix", "A dish of your choice"],
      ["Accompagné de riz ou vermicelle (sauf certains plats sans riz)", "Served with rice or vermicelli (except certain dishes without rice)"], ["Dessert", "Dessert"], ["Thé au jasmin ou café", "Jasmine tea or coffee"] ] },
    { n: ["Souper du Roi", "King's Dinner"], p: "39,95", u: ["par personne", "per person"], lines: [
      ["Soupe au suprême de crabe", "Crab supreme soup"], ["Rouleaux impériaux", "Imperial rolls"], ["Assiette impériale au suprême de crabe et poulet", "Imperial plate with crab supreme and chicken"],
      ["Crevettes Bokor", "Bokor Shrimp"], ["Riz blanc ou vermicelle de riz", "White rice or rice vermicelli"], ["Dessert", "Dessert"], ["Thé au jasmin ou café", "Jasmine tea or coffee"] ] },
    { n: ["Spécial du chef", "Chef's Special"], p: "37,95", u: ["par personne", "per person"], lines: [
      ["Soupe Tom Yam", "Tom Yam soup"], ["Rouleaux impériaux (2)", "Imperial rolls (2)"], ["Le combiné : brochette de poulet et Crevettes Bangkok", "The combination: chicken skewer and Bangkok Shrimp"],
      ["Riz blanc ou vermicelle de riz", "White rice or rice vermicelli"], ["Dessert", "Dessert"], ["Thé au jasmin ou café", "Jasmine tea or coffee"] ] },
    { n: ["Souper du Lotus", "Lotus Dinner"], p: "38,95", u: ["par personne", "per person"], lines: [
      ["Une soupe au choix", "A soup of your choice"], ["Rouleaux impériaux (2)", "Imperial rolls (2)"], ["Crevettes d'Angkor (sautées aux champignons, piments verts et rouges)", "Angkor Shrimp (stir-fried with mushrooms, green and red peppers)"],
      ["Un riz ou vermicelle", "Rice or vermicelli"], ["Dessert", "Dessert"], ["Thé au jasmin ou café", "Jasmine tea or coffee"] ] },
    { n: ["Souper du Bali", "Bali Dinner"], p: "78,95", u: ["pour 2 personnes", "for 2 people"], lines: [
      ["2 soupes de votre choix", "2 soups of your choice"], ["Rouleaux impériaux (4)", "Imperial rolls (4)"], ["Salade Phnom Penh", "Phnom Penh Salad"],
      ["Poulet Pai Linh (sauté aux légumes avec sauce du chef)", "Pai Linh Chicken (stir-fried with vegetables, chef's sauce)"], ["Crevettes Chieng Maï (sautées aux légumes avec sauce orientale)", "Chiang Mai Shrimp (stir-fried with vegetables, oriental sauce)"],
      ["Accompagné de riz ou vermicelle", "Served with rice or vermicelli"], ["Dessert", "Dessert"], ["Thé au jasmin ou café", "Jasmine tea or coffee"] ] }
  ]
};
