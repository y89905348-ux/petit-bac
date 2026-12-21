// Données du jeu LE PETIT BAC DES FÊTES

const AVATARS = ['🎓', '🦊', '🔥', '😎', '👑', '⚡', '🎅', '🦁', '🐼', '🚀', '🎯', '🥂'];

// Lettres jouables (on exclut K, W, X, Y, Z par défaut pour éviter les blocages, mais activables si besoin)
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'V'];

const CATEGORIES = [
  { id: 'prenom', label: 'Prénom', emoji: '👤', placeholder: 'Ex : Alice, Bruno...' },
  { id: 'nom_famille', label: 'Célébrité / Personnage', emoji: '⭐', placeholder: 'Ex : Astérix, Beyoncé...' },
  { id: 'pays_ville', label: 'Pays ou Ville', emoji: '🌍', placeholder: 'Ex : Alger, Berlin, Paris...' },
  { id: 'animal', label: 'Animal', emoji: '🐾', placeholder: 'Ex : Aigle, Baleine...' },
  { id: 'objet', label: 'Objet / Chose', emoji: '📦', placeholder: 'Ex : Assiette, Ballon...' },
  { id: 'fruit_legume', label: 'Fruit ou Légume', emoji: '🍎', placeholder: 'Ex : Ananas, Banane...' },
  { id: 'metier', label: 'Métier', emoji: '💼', placeholder: 'Ex : Avocat, Boulanger...' },
  { id: 'plat', label: 'Plat ou Boisson', emoji: '🍽️', placeholder: 'Ex : Aligot, Burger...' },
  { id: 'film_serie', label: 'Film, Série ou Musique', emoji: '🎬', placeholder: 'Ex : Avatar, Batman...' },
  { id: 'marque', label: 'Marque', emoji: '🏷️', placeholder: 'Ex : Apple, BMW...' },
  { id: 'sport_loisir', label: 'Sport ou Loisir', emoji: '⚽', placeholder: 'Ex : Athlétisme, Boxe...' },
  { id: 'fetes', label: 'Mot des Fêtes / Hiver', emoji: '🎄', placeholder: 'Ex : Ange, Bûche, Cadeau...' }
];

// Petit dictionnaire pour que les Bots de test répondent avec de vrais mots français
const BOT_WORDS = {
  A: { prenom: 'Alice', nom_famille: 'Astérix', pays_ville: 'Alger', animal: 'Aigle', objet: 'Assiette', fruit_legume: 'Ananas', metier: 'Avocat', plat: 'Aligot', film_serie: 'Avatar', marque: 'Apple', sport_loisir: 'Athlétisme', fetes: 'Ange' },
  B: { prenom: 'Bruno', nom_famille: 'Beyoncé', pays_ville: 'Berlin', animal: 'Baleine', objet: 'Ballon', fruit_legume: 'Banane', metier: 'Boulanger', plat: 'Burger', film_serie: 'Batman', marque: 'BMW', sport_loisir: 'Boxe', fetes: 'Bûche' },
  C: { prenom: 'Camille', nom_famille: 'Cléopâtre', pays_ville: 'Canada', animal: 'Chat', objet: 'Chaise', fruit_legume: 'Carotte', metier: 'Coiffeur', plat: 'Couscous', film_serie: 'Cars', marque: 'Chanel', sport_loisir: 'Cyclisme', fetes: 'Cadeau' },
  D: { prenom: 'David', nom_famille: 'Dracula', pays_ville: 'Dakar', animal: 'Dauphin', objet: 'Disque', fruit_legume: 'Datte', metier: 'Dentiste', plat: 'Donut', film_serie: 'Dune', marque: 'Dior', sport_loisir: 'Danse', fetes: 'Dinde' },
  E: { prenom: 'Emma', nom_famille: 'Einstein', pays_ville: 'Espagne', animal: 'Éléphant', objet: 'Écran', fruit_legume: 'Épinard', metier: 'Électricien', plat: 'Escalope', film_serie: 'Encanto', marque: 'Evian', sport_loisir: 'Escalade', fetes: 'Étoile' },
  F: { prenom: 'Farid', nom_famille: 'Freddie Mercury', pays_ville: 'France', animal: 'Faucon', objet: 'Fourchette', fruit_legume: 'Fraise', metier: 'Fleuriste', plat: 'Fondue', film_serie: 'Frozen', marque: 'Ferrari', sport_loisir: 'Football', fetes: 'Flocon' },
  G: { prenom: 'Gabriel', nom_famille: 'Gandalf', pays_ville: 'Grèce', animal: 'Girafe', objet: 'Guitare', fruit_legume: 'Goyave', metier: 'Garagiste', plat: 'Gratin', film_serie: 'Gladiator', marque: 'Google', sport_loisir: 'Golf', fetes: 'Guirlande' },
  H: { prenom: 'Hugo', nom_famille: 'Harry Potter', pays_ville: 'Hongrie', animal: 'Hibou', objet: 'Horloge', fruit_legume: 'Haricot', metier: 'Horloger', plat: 'Hamburger', film_serie: 'Hercules', marque: 'Honda', sport_loisir: 'Handball', fetes: 'Hiver' },
  I: { prenom: 'Inès', nom_famille: 'Iron Man', pays_ville: 'Italie', animal: 'Iguane', objet: 'Imprimante', fruit_legume: 'Igname', metier: 'Infirmier', plat: 'Île flottante', film_serie: 'Inception', marque: 'Ikea', sport_loisir: 'Indycar', fetes: 'Illumination' },
  J: { prenom: 'Julie', nom_famille: 'Joker', pays_ville: 'Japon', animal: 'Jaguar', objet: 'Journal', fruit_legume: 'Jujube', metier: 'Journaliste', plat: 'Jambon', film_serie: 'Jumanji', marque: 'Jordan', sport_loisir: 'Judo', fetes: 'Jouet' },
  L: { prenom: 'Lucas', nom_famille: 'Luffy', pays_ville: 'Lyon', animal: 'Lion', objet: 'Lampe', fruit_legume: 'Laitue', metier: 'Libraire', plat: 'Lasagne', film_serie: 'Lupin', marque: 'Lego', sport_loisir: 'Lutte', fetes: 'Lutin' },
  M: { prenom: 'Marie', nom_famille: 'Messi', pays_ville: 'Maroc', animal: 'Mouton', objet: 'Miroir', fruit_legume: 'Mangue', metier: 'Médecin', plat: 'Mousse', film_serie: 'Matrix', marque: 'Mercedes', sport_loisir: 'Marathon', fetes: 'Minuit' },
  N: { prenom: 'Nadia', nom_famille: 'Naruto', pays_ville: 'Norvège', animal: 'Narval', objet: 'Nappe', fruit_legume: 'Navet', metier: 'Notaire', plat: 'Nouilles', film_serie: 'Narnia', marque: 'Nike', sport_loisir: 'Natation', fetes: 'Neige' },
  O: { prenom: 'Omar', nom_famille: 'Obélix', pays_ville: 'Oslo', animal: 'Ours', objet: 'Ordinateur', fruit_legume: 'Orange', metier: 'Opticien', plat: 'Omelette', film_serie: 'Oppenheimer', marque: 'Orange', sport_loisir: 'Orientation', fetes: 'Ornement' },
  P: { prenom: 'Paul', nom_famille: 'Pikachu', pays_ville: 'Paris', animal: 'Panda', objet: 'Parapluie', fruit_legume: 'Pomme', metier: 'Pompier', plat: 'Pizza', film_serie: 'Parasite', marque: 'Puma', sport_loisir: 'Patinage', fetes: 'Père Noël' },
  R: { prenom: 'Rayan', nom_famille: 'Rihanna', pays_ville: 'Rome', animal: 'Renard', objet: 'Radio', fruit_legume: 'Radis', metier: 'Réalisateur', plat: 'Raclette', film_serie: 'Ratatouille', marque: 'Renault', sport_loisir: 'Rugby', fetes: 'Réveillon' },
  S: { prenom: 'Sarah', nom_famille: 'Spider-Man', pays_ville: 'Suisse', animal: 'Serpent', objet: 'Stylo', fruit_legume: 'Salade', metier: 'Serveur', plat: 'Sushi', film_serie: 'Shrek', marque: 'Samsung', sport_loisir: 'Ski', fetes: 'Sapin' },
  T: { prenom: 'Thomas', nom_famille: 'Thor', pays_ville: 'Tunisie', animal: 'Tigre', objet: 'Table', fruit_legume: 'Tomate', metier: 'Tailleur', plat: 'Tacos', film_serie: 'Titanic', marque: 'Toyota', sport_loisir: 'Tennis', fetes: 'Traîneau' },
  U: { prenom: 'Ulysse', nom_famille: 'Usain Bolt', pays_ville: 'Uruguay', animal: 'Urubu', objet: 'Urne', fruit_legume: 'Ugli', metier: 'Urbaniste', plat: 'Udon', film_serie: 'Up', marque: 'Uber', sport_loisir: 'Ultimate', fetes: 'Union' },
  V: { prenom: 'Victor', nom_famille: 'Voldemort', pays_ville: 'Venise', animal: 'Vache', objet: 'Valise', fruit_legume: 'Vanille', metier: 'Vétérinaire', plat: 'Velouté', film_serie: 'Venom', marque: 'Volvo', sport_loisir: 'Volley', fetes: 'Vœux' }
};

const BOT_PROFILES = [
  { name: 'Camille (Bot)', avatar: '🦊' },
  { name: 'Karim (Bot)', avatar: '⚡' }
];

const COUNTRIES = [
  'Afghanistan', 'Albanie', 'Algérie', 'Allemagne', 'Andorre', 'Angola', 'Argentine', 'Arménie',
  'Australie', 'Autriche', 'Belgique', 'Bénin', 'Bolivie', 'Brésil', 'Bulgarie', 'Burundi',
  'Cambodge', 'Cameroun', 'Canada', 'Chili', 'Chine', 'Chypre', 'Colombie', 'Comores', 'Congo',
  'Corée', 'Croatie', 'Cuba', 'Danemark', 'Djibouti', 'Égypte', 'Équateur', 'Espagne', 'Estonie',
  'Éthiopie', 'Finlande', 'France', 'Gabon', 'Gambie', 'Géorgie', 'Ghana', 'Grèce', 'Guatemala',
  'Guinée', 'Haïti', 'Honduras', 'Hongrie', 'Inde', 'Indonésie', 'Irak', 'Iran', 'Irlande',
  'Islande', 'Israël', 'Italie', 'Jamaïque', 'Japon', 'Jordanie', 'Kazakhstan', 'Kenya', 'Koweït',
  'Laos', 'Lettonie', 'Liban', 'Liberia', 'Libye', 'Lituanie', 'Luxembourg', 'Madagascar',
  'Malaisie', 'Malawi', 'Maldives', 'Mali', 'Malte', 'Maroc', 'Maurice', 'Mauritanie', 'Mexique',
  'Moldavie', 'Monaco', 'Mongolie', 'Monténégro', 'Mozambique', 'Namibie', 'Népal', 'Nicaragua',
  'Niger', 'Nigeria', 'Norvège', 'Oman', 'Ouganda', 'Ouzbékistan', 'Pakistan', 'Panama', 'Paraguay',
  'Pérou', 'Philippines', 'Pologne', 'Portugal', 'Qatar', 'Roumanie', 'Russie', 'Rwanda', 'Sénégal',
  'Serbie', 'Singapour', 'Slovaquie', 'Slovénie', 'Somalie', 'Soudan', 'Suède', 'Suisse', 'Syrie',
  'Tanzanie', 'Tchad', 'Thaïlande', 'Togo', 'Tunisie', 'Turquie', 'Ukraine', 'Uruguay', 'Venezuela',
  'Vietnam', 'Yémen', 'Zambie', 'Zimbabwe'
];

module.exports = {
  AVATARS,
  LETTERS,
  CATEGORIES,
  BOT_WORDS,
  BOT_PROFILES,
  COUNTRIES
};
