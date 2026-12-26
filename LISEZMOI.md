# Mes jeux

**Ouvrir : https://jpotron.github.io/mes-jeux/** · **Application Android : https://github.com/jpotron/mes-jeux/releases/latest/download/Mes-jeux.apk**

Catalogue de jeux : **Installer** l'application, l'**Ouvrir** si elle est déjà là, ou jouer dans le **Navigateur**. Le bouton de partage montre un QR code ou envoie le lien, au choix celui du site ou celui de l’APK. Le bouton **Partager**, en haut, fait de même pour le catalogue entier : l’application (Android) ou le site. Le bouton **Gérer** sert à montrer ou cacher un jeu, en ajouter, modifier, supprimer et ranger. Les jeux sont classés en trois catégories : enfants, éducatifs et adultes.

- `Mes-jeux.apk` : l'application Android (Android 8 ou plus). Paquet `com.potronjm.catalogue`.
- `index.html`, `style.css`, `catalogue.js`, `qr.js`, `jeux.js` : la page, la même dans l'application et sur le web. Une page web ne peut pas savoir ce qui est installé : là, elle propose seulement « Navigateur » et « APK ».
- `jeux.js` : les jeux proposés d'office. La liste choisie reste sur l'appareil. `genre` donne la catégorie : `enfants` (ni bataille ni sang), `educatifs` ou `adultes` (du sang). Sans `genre`, le jeu va dans « Autres jeux ».
- `android/` : `Catalogue.java` (installer, ouvrir, voir ce qui est installé) et `fabriquer.sh` (Git Bash). Augmenter `V` à chaque version. Les versions 1 à 4 ont été fabriquées ailleurs, ce script n'a pas encore servi.
- **Mise à jour automatique** : à l’ouverture, l’application compare ses fichiers à ceux de GitHub (branche `main`) et remplace ce qui a changé (`MiseAJour.java`). Publier la page suffit ; l’APK n’est à refaire que si `android/` change.
- **Bouton « Mettre à jour »** : il apparaît quand l’APK de la dernière version GitHub d’un jeu diffère de celui du téléphone et lui est postérieur.
- `cle/` : clé de signature. **À sauvegarder, jamais dans un dépôt** : sans elle, impossible de mettre à jour l'application sans la désinstaller.
- Pour qu'un jeu soit installable, son APK doit être publié sur GitHub : le lien `releases/latest/download/Nom.apk` mène toujours à la dernière version.
- Publier une nouvelle version : changer `V` dans `Publier le catalogue.cmd` (même numéro que l'APK), puis le lancer.
