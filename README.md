# 🎓 Le Petit Bac — Multijoueur en temps réel

Application mobile dédiée **100 % au jeu du Petit Bac (Baccalauréat)** entre amis sur téléphone :

- **🎰 Roulette de lettre animée** (sans répétition de lettre dans le salon).
- **📋 12 catégories personnalisables** : Prénom, Célébrité, Pays/Ville, Animal, Objet/Chose, Fruit/Légume, Métier, Plat/Boisson, Film/Série, Marque, Sport/Loisir, Mot des Fêtes.
- **🛑 Soumission automatique instantanée (« STOP ! »)** : dès qu'un joueur finit sa liste et clique sur **STOP !**, un signal temps réel (SSE) bloque immédiatement tous les autres téléphones et remet automatiquement leurs réponses !
- **⚖️ Calcul automatique des points** : **+20 pts** mot unique, **+10 pts** mot en commun, **0 pt** vide / mauvaise lettre / mot invalidé par le groupe.
- **🏆 Classement cumulé** sauvegardé automatiquement + **2 Bots de test** (Camille & Karim) pour jouer seul si besoin.

## Lancer le jeu

```bash
npm start
```

Ouvre `http://localhost:3000` dans ton navigateur ou sur téléphone.
