Les tests d’inscription utilisent une instance locale du site et simulent les API : aucune inscription n’est créée en base.

Avec Playwright et Chromium disponibles, lancer Vite puis :

    PLAYWRIGHT_MODULE=/chemin/vers/playwright/index.mjs CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/registration-camera.mjs

PUBLIC_TEST_URL permet de tester un autre serveur local, y compris un build de production (PUBLIC_TEST_URL=http://127.0.0.1:4174). La caméra est simulée par Chromium. Le bouton « Prendre une photo » ouvre directement un écran caméra plein écran dans le formulaire, sans navigation ni appareil photo externe. Le test vérifie les contraintes du flux (au maximum 1920 × 1440 et 15 images/s), le JPEG borné, l’arrêt du capteur avant l’encodage, le changement de caméra, les permissions, les retours arrière, la fermeture, les interruptions, la reprise et les résolutions non prises en charge. Le plein écran peut être refusé sans empêcher la capture. Les contrôles restent accessibles au clavier et en mode paysage.

Les parcours couvrent aussi la réinscription avec une nouvelle photo et les références de paiement, le dossier conservé après un rechargement ou la perte du sessionStorage, le stockage indisponible, l’expiration, le changement d’année, la fermeture des inscriptions et la reprise après un envoi interrompu. Aucun nouvel appel à la caméra n’est lancé automatiquement au retour d’une interruption. Le test bloque les scripts supplémentaires après l’ouverture de l’étape photo : capture, recadrage et documents doivent continuer à fonctionner.

La galerie conserve les protections pour les JPEG de 48 et 200 mégapixels : décodage réduit, métadonnées volumineuses, orientations EXIF, libération des décodeurs et workers, sources conservées comme Blob et anciens brouillons. Le JPEG de 200 Mpx est encodé directement dans le test, sans créer de canvas géant. Les très grands JPEG progressifs sont refusés avant tout décodage. Un échec mémoire simulé ne doit pas déclencher une seconde allocation ni perdre l’étape ; un worker interrompu ne doit pas bloquer le formulaire.

Ces tests vérifient le comportement de l’application avec une caméra simulée ; ils ne mesurent pas la RAM ni le pilote d’un téléphone réel. Une vérification sur Chrome Android et Safari iOS reste nécessaire pour le matériel, les autorisations et le plein écran propres à chaque appareil.

L’ancienne URL registration-photo.html redirige vers le formulaire courant afin que les onglets ouverts avant le déploiement retrouvent leur brouillon. Elle ne contient plus de prise de photo ni de module JavaScript.

CAMERA_TEST_GROUP=fullscreen relance uniquement les parcours caméra plein écran et de récupération. CAMERA_SCREENSHOT=/tmp/camera.png enregistre les captures d’écran portrait et paysage. Sans filtre, la suite complète est exécutée.

Pour vérifier le premier affichage sur le build de production, construire le site et lancer son aperçu :

    npm run build
    npm run preview -- --host 127.0.0.1 --port 4173

Puis dans un autre terminal :

    PLAYWRIGHT_MODULE=/chemin/vers/playwright/index.mjs CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/site-startup.mjs

Ce test utilise des contextes navigateur sans cache et simule des téléchargements lents ou échoués. Il vérifie le HTML initial, la récupération automatique limitée à une tentative, le bouton Réessayer et l’absence de rechargement automatique pendant la saisie d’une inscription. Les API sont simulées.

Pour vérifier le script de publication GitHub dans des dossiers temporaires locaux :

    node tests/deployment.mjs

Un échec de copie conserve le HTML précédent et une publication réussie conserve les assets des onglets déjà ouverts. Ce test n’accède pas au serveur.

`selection-reorientation.mjs` vérifie les résultats de sélection sur ordinateur et mobile avec des API simulées : statut et destinations des réorientés IT, absence de rang fictif, recherche et filtre de statut. Il se lance avec les mêmes variables Playwright et `PUBLIC_TEST_URL` que les autres tests navigateur. L’enregistrement réel dans les trois portails est couvert par `tests/RegistrationL1.Regression` dans le dépôt de l’administration, avec une API locale et un schéma PostgreSQL temporaire.
