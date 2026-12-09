# Entraînement

Application personnelle de suivi de musculation et de calisthenics. Elle s'installe sur Android (PWA), fonctionne hors connexion et garde toutes les données sur le téléphone (IndexedDB). Elle n'a ni compte, ni abonnement, ni service payant.

## Installer sur Android

1. Ouvre l'adresse GitHub Pages du dépôt dans Chrome.
2. Menu ⋮ puis « Ajouter à l'écran d'accueil » (ou « Installer l'application »).
3. Lance l'application une fois avec du réseau : elle se met en cache et fonctionne ensuite hors connexion.

## Sauvegarde

Paramètres → Exporter toutes les données produit un fichier JSON complet (séances, réglages, programme, photos). Garde-le hors du téléphone. Paramètres → Restaurer une sauvegarde remplace toutes les données par celles du fichier.

Désinstaller l'application ou effacer les données du site dans Chrome supprime tout : l'export est la seule vraie sauvegarde.

## Organisation du code

Le code est en HTML, CSS et JavaScript natifs (modules ES), sans framework ni étape de compilation.

| Dossier | Rôle |
| --- | --- |
| `js/domain/` | Règles pures et testées : double progression, étapes, autorégulation, deload, volume, durée, bilan |
| `js/data/` | IndexedDB (schéma versionné), accès aux données, export et restauration |
| `js/seed/` | 27 fiches d'exercices, les 4 séances, réglages par défaut |
| `js/ui/` | Écrans, composants, chronomètre |
| `sw.js` | Cache hors connexion |
| `tests/` | Tests des règles, de la sauvegarde et du cache |

## Tests

```sh
npm install
npm test
```

## Publier une mise à jour

1. Modifier le code et lancer `npm test`.
2. Incrémenter `CACHE` dans `sw.js` (et `VERSION` dans `js/app.js`) pour que le téléphone récupère la nouvelle version.
3. Pousser sur `main` : GitHub Pages republie le site.

Le service worker liste tous les fichiers de l'application ; un test échoue si un fichier est oublié.
