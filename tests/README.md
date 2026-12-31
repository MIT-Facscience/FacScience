Le test de retour de caméra utilise une instance locale du site et simule les API : il ne crée aucune inscription en base.

Avec Playwright et Chromium disponibles, lancer Vite puis :

    PLAYWRIGHT_MODULE=/chemin/vers/playwright/index.mjs CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/registration-camera.mjs

PUBLIC_TEST_URL permet de tester un autre serveur local, y compris le build servi par nginx. Le test couvre le sélecteur de caméra mobile, les rechargements avant et après la photo, les documents, les champs et références conservés, la réinscription, le stockage indisponible, l’expiration, le changement d’année et la fermeture des inscriptions. La caméra native du téléphone reste à vérifier sur un appareil réel : le navigateur automatisé simule le retour du fichier et le rechargement du document.
