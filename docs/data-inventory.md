# Inventaire des données personnelles — Blokly Study

Établi le 15 décembre 2026 à partir du code (`src/`, `worker/`, `public/sw.js`,
`firestore.rules`, `database.rules.json`). C'est la base de la suppression de
compte, de l'export et de la politique de confidentialité.

**À tenir à jour** : toute nouvelle donnée personnelle s'ajoute ici, puis dans

- [`src/lib/accountDeletion.js`](../src/lib/accountDeletion.js) (suppression) et
  [`worker/src/account.js`](../worker/src/account.js) (partie Worker) ;
- [`src/lib/accountExport.js`](../src/lib/accountExport.js) (export) ;
- [`src/legal/policy.js`](../src/legal/policy.js) (politique), en augmentant
  `POLICY_VERSION` si le changement compte pour l'utilisateur.

Colonne **Lecture** : qui peut lire la donnée d'après les règles de sécurité.
« Comptes » = toute personne connectée à un compte Blokly.

---

## 1. Firebase Authentication (Google)

| Donnée | Origine | Lecture | Suppression du compte |
|---|---|---|---|
| Adresse e-mail, état « vérifiée » | Inscription | L'utilisateur, l'administrateur (console) | Compte Auth supprimé en dernier |
| Mot de passe (haché par Google) | Inscription par e-mail | Personne | idem |
| Nom et photo du compte Google | Connexion Google | L'utilisateur | idem |
| Nom affiché (`displayName`) | Inscription, profil | L'utilisateur | idem |
| Dates de création et de dernière connexion, identifiant `uid` | Automatique | L'utilisateur, l'administrateur | idem |

## 2. Firestore

### 2.1 Le compte : `users/{uid}/data/*`

| Document | Contenu | Lecture | Suppression |
|---|---|---|---|
| `main` | Profil (`profile` : pseudo, école, études, année, bio, réglages de confidentialité), `photoURL` (image 192 px), préférences (`prefs`), matières et chapitres (`subjects` : noms, synthèses, confiance, **notes d'examens** `epreuves`, dates d'examen), planning (`blocks`), tâches (`todos`), flashcards, répétition espacée (`srData`, `revCounts`), **journal** (`journalEntries`, humeur comprise), historique des séances sur 35 jours (`sessions`), XP, niveau, série, heures, badges, quêtes, decks aimés (`likedDecks`), repères de lecture des conversations, parrain (`referredBy`), date de demande d'avis (`reviewAsk`) | **Comptes** (voir § 7) | Document supprimé |
| `profile` | Ancien document de profil, encore lu par la fiche publique | Comptes | Document supprimé |
| `reserve` | Pièces, bambous, maison, achats, animaux, cadeaux reçus, récompenses réclamées (avec l'id des groupes) | Selon le réglage « ma maison » (tous, amis, personne) | Document supprimé |
| `templates` | Semaines types | Propriétaire | Document supprimé |
| `calendars` | Nom et **URL privée** des agendas `.ics` importés | Propriétaire (et le Worker, avec le jeton de l'utilisateur) | Document supprimé |
| `quizSessions` | Séries de QCM et résultats | Propriétaire | Document supprimé |
| `mcq` | QCM enregistrés par chapitre | Propriétaire | Document supprimé |
| `consent` *(nouveau)* | Version de la politique acceptée, date, confirmation des 13 ans | Propriétaire | Document supprimé |

### 2.2 Ce que les autres voient ou reçoivent

| Chemin | Contenu | Lecture | Suppression |
|---|---|---|---|
| `leaderboard/{uid}` | Pseudo, XP (total, jour, semaine, `board`), niveau, série, lien de la photo Google, `hidden`, date | **Tout le monde, même sans compte** | Document supprimé |
| `friends/{uid}/list/{ami}` | uid, pseudo, photo, date d'ajout | Propriétaire de la liste | Ma liste **et** mon entrée chez chaque ami |
| `friendRequests/{dest}/requests/{exp}` | uid et pseudos des deux, date, état | Les deux personnes | Demandes envoyées et reçues supprimées |
| `privateMessages/{uidA_uidB}/messages/{id}` | Auteur (uid, pseudo), texte, date, réactions, sondages et votes, liens, decks partagés, participants d'une séance, document joint | Les deux personnes | Auteur → « Compte supprimé », contenu effacé ; mes réactions, votes et participations retirés |
| `groups/{gid}` | Nom, description, code, créateur, membres (uid, pseudo, photo, date d'entrée), personnes en train d'écrire, dernier message, message épinglé | Comptes (rejoindre par code) | Retiré des membres ; groupe transféré au membre le plus ancien, ou supprimé s'il est vide |
| `groups/{gid}/messages/{id}` | Comme un message privé, plus mentions et citation du message auquel on répond | Membres du groupe | Comme un message privé ; les citations de mes messages sont effacées |
| `public_decks/{id}` | Titre, description, cartes, matière, auteur (nom et uid), compteurs | Comptes | Documents supprimés |
| `reviews/{id}` | Nom, école, note, commentaire, accord de publication, uid, date | **Tout le monde** | Documents supprimés |
| `contactMessages/{id}` | Nom, e-mail (facultatif), message, uid, date | Administrateur, et désormais l'auteur | Documents supprimés |
| `referralCodes/{code}` | Code → uid, date | Comptes (un code à la fois) | Documents supprimés |
| `referrals/{filleul}` | uid du parrain, code, état, dates | Le parrain et le filleul | Comme filleul et comme parrain : supprimés |
| `blocks/{uid}/list/{bloqué}` *(nouveau)* | uid et pseudo de la personne bloquée, date | Propriétaire | Ma liste supprimée (mon entrée chez ceux qui m'ont bloqué reste : je ne peux pas la voir, elle ne contient que mon ancien uid et mon pseudo) |
| `reports/{id}` *(nouveau)* | Auteur du signalement, personne signalée, motif, commentaire, copie du contenu, état, dates | Administrateur | **Conservé** jusqu'à la fin de sa durée (12 mois après traitement), voir § 6 |
| `config/app` | Réglages de l'app | Tout le monde | Aucune donnée personnelle |

## 3. Realtime Database (Firebase, `europe-west1`, Belgique)

| Chemin | Contenu | Lecture | Durée | Suppression |
|---|---|---|---|---|
| `presence/{uid}` | En ligne depuis, dernier signe de vie, fin du minuteur | **Tout le monde, même sans compte** | Retiré à la déconnexion | Nœud supprimé |
| `groupPresence/{gid}/{uid}` | Ancienne présence par groupe (plus écrite) | Comptes | Sans limite | Nœud supprimé |
| `privateTyping/{conv}/{uid}` | « En train d'écrire » | Les deux personnes | Quelques secondes | Nœud supprimé |
| `groupSessions/{gid}/current` et `/participants/{uid}` | Hôte, titre, matière, programme ; pseudo, minutes | Comptes | Jusqu'à la séance suivante | Ma participation, et la séance si j'en suis l'hôte |
| `groupQuiz/{gid}/current` et `/players/{uid}` | Hôte, questions ; pseudo, réponses | Comptes | Jusqu'au quiz suivant | Mes réponses, et le quiz si j'en suis l'hôte |
| `groupGroves/{gid}/{uid}` (et `open-sessions`) | Pseudo, semaine, minutes, jours, gouttes données (à qui) | Comptes | Remis à zéro chaque semaine | Nœud supprimé |
| `privateRooms/{conv}/session, quiz, grove/{uid}` | Les mêmes, dans une conversation privée | Les deux personnes | Comme ci-dessus | Mes nœuds supprimés |
| `openSessions/{hôte}/current` et `/participants/{uid}` | Séances ouvertes : hôte, titre, matière ; pseudo, minutes | Comptes | Jusqu'à la séance suivante | Ma séance et mes participations |

## 4. Worker Cloudflare (`worker/`)

Le Worker vérifie le jeton Firebase à chaque requête. Il n'a aucun accès
administrateur à Firebase.

### 4.1 Base D1 `blokly`

| Table | Contenu | Suppression |
|---|---|---|
| `documents` | Fichiers envoyés : nom, type, taille, matière et chapitre liés, date | Supprimé (et le fichier) |
| `group_shares` | Document partagé, groupe, uid et pseudo du partageur | Supprimé |
| `library_entries`, `library_fts` | Documents publiés : auteur, titre, matière, école, niveau, description | Supprimé |
| `library_likes`, `library_saves`, `library_ratings` | Likes, favoris et notes (uid) | Supprimés, compteurs recalculés |
| `library_comments` | uid, pseudo, commentaire | Supprimés, compteurs recalculés |
| `library_reports`, `library_comment_reports` | uid et motif des signalements de la bibliothèque | Supprimés (un contenu déjà masqué le reste) |
| `school_follows` | Écoles suivies | Supprimé |
| `doc_annotations` | Surlignages et notes sur les PDF | Supprimé |
| `push_subscriptions` | Adresse et clés de l'abonnement push de chaque appareil, langue | Supprimé (aussi quand l'abonnement expire) |
| `notification_prefs` | Réglages, groupes et personnes en sourdine, personnes bloquées | Supprimé |
| `scheduled_notifications` | Rappels des 7 prochains jours (texte compris) | Supprimé |
| `notify_sent` | Clés d'envoi, qui contiennent des uid | Supprimé (sinon purgé après 2 jours) |

### 4.2 Stockage R2 `blokly-docs`

`docs/{uid}/{id}` (le fichier) et `thumbs/{uid}/{id}` (la miniature) : supprimés.

### 4.3 KV

| Clé | Contenu | Durée | Suppression |
|---|---|---|---|
| `ai:flashcards:{uid}:{jour}` | Nombre de générations IA du jour | 2 jours | Supprimée |
| `docs:uploads:{uid}:{jour}` | Nombre d'envois du jour | 2 jours | Supprimée |
| `library:comments:{uid}:{jour}` | Nombre de commentaires du jour | 2 jours | Supprimée |
| `notify:group:{uid}:{jour}` | Nombre de notifications de groupe du jour | 2 jours | Supprimée |
| `ics:{empreinte de l'URL}` | Copie de secours d'un agenda importé | 30 jours | Supprimée (le Worker la retrouve par l'URL, avant l'effacement de `calendars`) |

### 4.4 Intelligence artificielle (Cloudflare Workers AI, Llama 3.3 70B)

Reçoit le texte de cours, les notes ou les flashcards que l'utilisateur envoie
pour générer des cartes ou un QCM. Ni l'uid ni le nom ne sont transmis au
modèle. Ni le texte ni la réponse ne sont conservés par le Worker.

## 5. Dans le navigateur

Aucun cookie déposé par l'app, aucun outil de mesure d'audience, aucune
publicité.

| Emplacement | Contenu | Suppression |
|---|---|---|
| `localStorage` | Préférences (`blokly-prefs-v3`, `blokly-account-prefs-v1:{uid}`), minuteur et séance de groupe en cours, brouillon du journal, repères de lecture, réglages des outils, rappels déjà vus, code de parrainage reçu (30 jours) | Clés du compte effacées à la suppression |
| `sessionStorage` | Visite sans compte, intention de connexion, bandeau masqué | Disparaît avec l'onglet |
| IndexedDB `blokly-notebooks-{uid}` | Carnets manuscrits (administrateur seulement pour l'instant) | Base supprimée |
| IndexedDB de Firestore | Copie hors ligne des documents lus | Effacée à la suppression |
| IndexedDB de Firebase Auth | Session de connexion | Effacée à la déconnexion |
| Caches du service worker | Fichiers de l'app, images, polices | Aucune donnée personnelle |

La visite sans compte reste en mémoire : rien n'est envoyé ni gardé.

## 6. Destinataires et services tiers

| Service | Ce qu'il reçoit | Rôle | Hors UE ? |
|---|---|---|---|
| Google Firebase (Auth, Firestore, Realtime Database) | Toutes les données des § 1 à 3, adresse IP | Sous-traitant | Realtime Database : Belgique. **Firestore : région à vérifier dans la console.** Auth : États-Unis (DPF et clauses types) |
| Connexion Google (popup) | Compte Google choisi | Responsable distinct | Oui (DPF) |
| Cloudflare (Workers, D1, R2, KV, Workers AI) | Toutes les données du § 4, adresse IP | Sous-traitant | Réseau mondial (DPF et clauses types) |
| GitHub Pages | Adresse IP de chaque visiteur (hébergement du site) | Sous-traitant | États-Unis (DPF) |
| Services push du navigateur (Google FCM, Mozilla, Apple, Microsoft) | Notification chiffrée, adresse de l'appareil | Acheminement | Selon le navigateur |
| Hébergeur des agendas importés | Requête du Worker (pas l'IP de l'utilisateur) | Choisi par l'utilisateur | Selon l'agenda |
| Google Fonts | ~~Adresse IP à chaque visite~~ | **Supprimé** : polices hébergées dans `public/fonts/` | — |
| Ko-fi, Instagram, TikTok | Rien tant qu'on ne clique pas : simples liens | — | — |

Durée des signalements (`reports`) : 12 mois après leur traitement, puis
suppression depuis l'onglet « Signalements » de la console.

## 7. Constats (minimisation)

Ce que l'inventaire fait apparaître. Rien n'a été retiré sans accord.

1. **`users/{uid}/data/main` est lisible par tous les comptes.** Le document
   contient le journal, l'humeur, les notes d'examens, les tâches et le planning.
   L'interface ne montre que la fiche de profil, mais une requête directe lit
   tout. Les réglages « stats » et « badges » masquent à l'écran, pas dans les
   règles. Proposition : une copie publique réduite
   (`users/{uid}/public/card` : pseudo, photo, école, XP, badges selon les
   réglages), puis `main` réservé à son propriétaire.
2. **`presence` et `leaderboard` sont lisibles sans compte.** La page d'accueil
   n'a besoin que d'un nombre. Proposition : publier ces deux nombres à part,
   puis réserver les listes aux comptes.
3. **`groups` est lisible en entier par tous les comptes** : code d'accès,
   membres, dernier message. Nécessaire tant que « rejoindre par code » parcourt
   la collection. Proposition : `groupCodes/{code}` → id du groupe, puis lecture
   réservée aux membres.
4. **`reviews` publie l'uid de l'auteur**, et les avis sans accord de
   publication sont lisibles par requête directe. Proposition : lecture publique
   limitée à `consent == true`.
5. **`groupSessions`, `groupQuiz`, `groupGroves`** : lisibles par tout compte
   qui connaît l'id du groupe (la Realtime Database ne peut pas vérifier
   l'appartenance, stockée dans Firestore).
6. **Données sans usage actuel** : `groupPresence` (plus ni lu ni écrit),
   `users/{uid}/data/profile` (ancien), `members.*.photoURL` en double de
   `main.photoURL`, `push_subscriptions.last_ok_at` (écrit, jamais lu).
7. **Sans durée de conservation** : comptes inactifs, messages de contact
   traités, signalements de la bibliothèque, messages des groupes supprimés
   depuis l'app (la sous-collection `messages` reste, illisible).
