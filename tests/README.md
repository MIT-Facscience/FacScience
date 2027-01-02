Le test de retour de caméra utilise une instance locale du site et simule les API : il ne crée aucune inscription en base.

Avec Playwright et Chromium disponibles, lancer Vite puis :

    PLAYWRIGHT_MODULE=/chemin/vers/playwright/index.mjs CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/registration-camera.mjs

PUBLIC_TEST_URL permet de tester un autre serveur local, y compris le build servi par nginx. Le test couvre le sélecteur de caméra mobile, les rechargements avant et après la photo, les documents, les champs et références conservés, la réinscription, le stockage indisponible, l’expiration, le changement d’année et la fermeture des inscriptions. La caméra native du téléphone reste à vérifier sur un appareil réel : le navigateur automatisé simule le retour du fichier et le rechargement du document.

Pour reproduire les erreurs de modules JavaScript sur téléphone, exécuter aussi ce test sur le build de production (`PUBLIC_TEST_URL=http://127.0.0.1:4173`). Il bloque tous les scripts supplémentaires après l’ouverture de l’étape photo : compression, recadrage et documents doivent rester utilisables sans rechargement ni perte du brouillon. Il vérifie aussi le traitement de secours lorsque les workers sont bloqués et la nouvelle tentative après une image illisible.

Le même test couvre les JPEG de 48 et 200 mégapixels, le décodage directement réduit, les métadonnées volumineuses, les orientations EXIF, la libération des décodeurs et des workers, les sources conservées comme Blob et les anciens brouillons. Le JPEG de 200 Mpx est encodé directement dans le test, sans créer de canvas géant. Un échec mémoire simulé ne doit pas relancer une autre allocation ni perdre l’étape ; un worker interrompu ne doit pas bloquer le formulaire.

Sur mobile, même en HTTPS avec une caméra accessible dans le navigateur, le bouton doit demander la caméra native (attribut `capture="user"`), en portrait et en paysage. Annuler puis réessayer doit fonctionner. Si la caméra native ne renvoie aucun fichier ou provoque un rechargement, la caméra intégrée reste accessible depuis le brouillon. Sur ordinateur, la caméra intégrée utilise un flux vidéo simulé ; le flux doit s’arrêter après la capture ou quand on quitte l’étape. Sur un ancien navigateur incapable de décoder les grandes images à taille réduite, une photo légère via la caméra intégrée doit permettre de poursuivre. Le sélecteur natif reste disponible en cas de refus de permission. Le parcours complet vérifie aussi la reprise après une erreur réseau lors de l’envoi final. Ces vérifications ne mesurent pas la RAM d’un téléphone réel ni le comportement de son application caméra.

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
