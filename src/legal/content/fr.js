/**
 * Legal pages, French — the reference text. Markup inside strings:
 * **bold**, [label](address), and {name} {email} {address} {company}
 * {firestoreRegion} {reportMonths} {minAge}, filled by the build script.
 * Keep the four languages in step, and docs/data-inventory.md too.
 */
export default {
  ui: {
    home: 'Retour à Blokly Study',
    contents: 'Sommaire',
    updated: 'Version du {date}',
    otherLanguages: 'Autres langues',
    privacy: 'Confidentialité',
    notice: 'Mentions légales',
    skip: 'Aller au contenu',
  },
  privacy: {
    title: 'Politique de confidentialité',
    description: 'Quelles données Blokly Study utilise, pourquoi, qui les voit, combien de temps elles sont gardées, et comment les télécharger ou les effacer.',
    lead: 'Blokly Study est une app pour organiser tes révisions. Cette page explique quelles données elle utilise, pourquoi, qui les voit, et comment les récupérer ou les effacer.',
    brief: [
      'Pas de publicité, pas de mesure d’audience, aucune vente de données.',
      'Tu peux télécharger ou effacer toutes tes données toi-même, depuis ton profil.',
      'Blokly est réservé aux personnes de {minAge} ans et plus.',
    ],
    sections: [
      {
        id: 'responsable', title: 'Qui est responsable de tes données',
        blocks: [
          'Le responsable du traitement est **{name}**, en Belgique, qui édite Blokly Study.',
          'Pour toute question sur tes données ou pour exercer un droit : {email}.',
        ],
      },
      {
        id: 'donnees', title: 'Quelles données, et pourquoi',
        blocks: [
          'Seuls ton adresse e-mail, un pseudo et la confirmation de ton âge sont nécessaires pour ouvrir un compte. Tout le reste est facultatif : c’est toi qui le saisis en utilisant l’app.',
          {
            table: {
              head: ['Données', 'Pourquoi', 'Base légale'],
              rows: [
                ['**Ton compte** : e-mail, nom affiché, mot de passe (haché, nous ne pouvons pas le lire), dates de création et de connexion. Avec Google : le nom et la photo de ton compte Google.', 'Te connecter et protéger ton compte', 'Exécution du service'],
                ['**Ton profil** : pseudo, photo, école, études, année, présentation', 'Te reconnaître et te présenter aux autres', 'Exécution du service'],
                ['**Tes révisions** : matières, synthèses, planning, tâches, flashcards, QCM, examens et notes, journal, séances de focus', 'Faire fonctionner tes outils, sur tous tes appareils', 'Exécution du service'],
                ['**Ta progression** : XP, badges, quêtes, Réserve, parrainages', 'Suivre tes progrès et attribuer les récompenses', 'Exécution du service'],
                ['**Le classement** : pseudo, XP, série, photo Google', 'Motiver par le jeu. Tu peux t’en retirer dans ton profil.', 'Intérêt légitime'],
                ['**Tes échanges** : amis, demandes d’ami, messages privés et de groupe, réactions, séances et quiz en direct, statut « en ligne »', 'Réviser à plusieurs', 'Exécution du service'],
                ['**Ce que tu publies** : decks publics, synthèses de la bibliothèque, commentaires, notes', 'Partager avec les autres étudiants', 'Exécution du service'],
                ['**Tes documents** : fichiers envoyés, surlignages, annotations', 'Les stocker et les afficher', 'Exécution du service'],
                ['**Tes agendas importés** : leur adresse (lien .ics)', 'Afficher tes cours dans le planning', 'Exécution du service'],
                ['**Les textes envoyés à l’IA**', 'Créer des cartes ou un QCM, quand tu le demandes', 'Exécution du service'],
                ['**Les notifications** : adresse technique de ton appareil, réglages, rappels programmés', 'T’envoyer les rappels choisis', 'Consentement (tu les actives, tu peux les couper)'],
                ['**Ton avis sur Blokly** : nom, école, note, commentaire', 'L’afficher sur la page d’accueil si tu l’acceptes', 'Consentement'],
                ['**Tes messages de contact** : nom, e-mail, message', 'Te répondre', 'Intérêt légitime'],
                ['**Blocages et signalements**', 'Protéger les utilisateurs et modérer', 'Intérêt légitime'],
                ['**Données techniques** : adresse IP et type d’appareil, dans les journaux des hébergeurs', 'Faire fonctionner et sécuriser le site', 'Intérêt légitime'],
                ['**Ton accord** : version acceptée de cette politique, date', 'Prouver que nous l’avons demandé', 'Obligation légale'],
              ],
            },
          },
          'Si tu essaies l’app sans compte, ce que tu saisis reste dans ton navigateur et disparaît à la fermeture de la page.',
          'Aucune décision ayant un effet important sur toi n’est prise automatiquement.',
        ],
      },
      {
        id: 'qui-voit', title: 'Qui voit tes données',
        blocks: [
          {
            list: [
              '**Toi seul** : tes documents non partagés, tes annotations, tes agendas importés, tes semaines types, tes réglages de notifications et ta liste de personnes bloquées.',
              '**Les personnes concernées** : tes messages privés et ceux de tes groupes, les documents que tu y partages, ta maison selon ton réglage.',
              '**Les autres comptes Blokly** : ta fiche de profil, tes groupes, tes decks publics et ce que tu publies dans la bibliothèque.',
              '**Tout le monde, même sans compte** : le classement, ton statut « en ligne » et ton avis s’il est publié. Le classement et le statut se désactivent dans ton profil.',
              '**L’administrateur de Blokly** : les signalements et les messages de contact. Les messages ne sont pas chiffrés de bout en bout : l’administrateur peut y accéder techniquement, et ne le fait que pour traiter un signalement, régler un problème de sécurité ou respecter la loi.',
            ],
          },
          {
            note: '**À savoir.** L’app ne montre à personne tes tâches, ton planning, tes résultats ou ton journal. Mais ils sont aujourd’hui enregistrés au même endroit que ta fiche de profil, qu’une personne connectée pourrait lire avec des outils techniques. N’y écris rien de sensible, comme des informations sur ta santé.',
          },
        ],
      },
      {
        id: 'prestataires', title: 'Nos prestataires, et où vont les données',
        blocks: [
          'Nous ne vendons ni ne louons tes données. Elles passent par ces prestataires, qui font fonctionner l’app pour nous :',
          {
            table: {
              head: ['Prestataire', 'Rôle', 'Où'],
              rows: [
                ['**Google Firebase**', 'Connexion, base de données, fonctions en direct', 'Base principale : {firestoreRegion}. Fonctions en direct : Belgique. Connexion : États-Unis.'],
                ['**Cloudflare**', 'Documents, bibliothèque, notifications, agendas importés, IA', 'Réseau mondial, dont les États-Unis'],
                ['**GitHub Pages**', 'Héberge le site, et voit donc ton adresse IP', 'États-Unis'],
                ['**Le service de notifications de ton navigateur** (Google, Apple, Mozilla ou Microsoft)', 'Achemine les notifications, chiffrées', 'Selon ton navigateur'],
              ],
            },
          },
          'Si tu te connectes avec Google, Google traite aussi cette connexion pour son propre compte, selon [ses règles](https://policies.google.com/privacy).',
          'Pour les données qui quittent l’Union européenne, ces prestataires s’appuient sur le cadre de protection des données UE–États-Unis ou sur les clauses contractuelles types de la Commission européenne.',
          'Les liens vers Ko-fi, Instagram et TikTok ne transmettent rien tant que tu ne cliques pas dessus.',
        ],
      },
      {
        id: 'ia', title: 'L’intelligence artificielle',
        blocks: [
          'Quand tu demandes à l’IA de créer des cartes ou un QCM, le texte que tu as choisi est envoyé à un modèle (Llama, de Meta) qui tourne chez Cloudflare. Ni ton nom ni ton e-mail ne l’accompagnent.',
          'Nous ne gardons ni le texte ni la réponse brute. Cloudflare s’engage à ne pas s’en servir pour entraîner des modèles.',
          'Évite d’y coller des informations personnelles, les tiennes ou celles d’autres personnes.',
        ],
      },
      {
        id: 'durees', title: 'Combien de temps nous les gardons',
        blocks: [
          {
            table: {
              head: ['Données', 'Durée'],
              rows: [
                ['Compte, profil, révisions, progression, amis, documents, avis, messages de contact', 'Tant que ton compte existe, sauf ce que tu effaces avant'],
                ['Détail de chaque séance de focus', '35 jours (les totaux restent)'],
                ['Messages', 'Jusqu’à ce que tu les effaces. Si tu supprimes ton compte, leur texte est effacé.'],
                ['Statut « en ligne » et « en train d’écrire »', 'Retirés quand tu quittes l’app'],
                ['Rappels programmés', '7 jours au plus'],
                ['Compteurs d’usage (IA, envois de fichiers) et journal d’envoi des notifications', '2 jours'],
                ['Copie de secours d’un agenda importé', '30 jours'],
                ['Inscription de ton appareil aux notifications', 'Jusqu’à ce que tu les coupes ou qu’elle expire'],
                ['Personnes bloquées', 'Jusqu’à ce que tu les débloques'],
                ['Signalements', '{reportMonths} mois après leur traitement, même si un des comptes est supprimé'],
                ['Copies de sauvegarde de Google', 'Effacées au plus tard 180 jours après la suppression'],
              ],
            },
          },
        ],
      },
      {
        id: 'droits', title: 'Tes droits, et comment les exercer',
        blocks: [
          'Ouvre ton profil dans l’app, puis les paramètres.',
          {
            list: [
              '**Accéder à tes données et les emporter** : « Télécharger mes données » te donne un fichier JSON complet.',
              '**Les corriger** : modifie-les directement dans l’app.',
              '**Les effacer** : « Supprimer mon compte ».',
              '**T’opposer ou limiter** : retire-toi du classement, masque ton statut « en ligne » ou ta fiche de profil dans les réglages de confidentialité.',
              '**Retirer ton consentement** : coupe les notifications dans l’app. Pour un avis publié, écris-nous.',
            ],
          },
          'Tu peux aussi nous écrire à {email}. Nous répondons dans un délai d’un mois.',
          'Si notre réponse ne te convient pas, tu peux porter plainte auprès de l’**Autorité de protection des données** (APD), rue de la Presse 35, 1000 Bruxelles, [autoriteprotectiondonnees.be](https://www.autoriteprotectiondonnees.be), ou auprès de l’autorité du pays où tu vis.',
        ],
      },
      {
        id: 'suppression', title: 'Quand tu supprimes ton compte',
        blocks: [
          {
            list: [
              'Ton profil, tes révisions, tes documents, tes decks publics, tes avis et ta place au classement sont effacés.',
              'Dans les conversations, ton nom devient « Compte supprimé » et le texte de tes messages est effacé. Les messages des autres restent.',
              'Tu disparais des listes d’amis et des groupes. Un groupe que tu as créé passe au membre le plus ancien, ou disparaît s’il est vide.',
              'Les signalements restent jusqu’à la fin de leur durée, pour protéger les autres utilisateurs.',
            ],
          },
          'La suppression est immédiate et définitive. Pense à télécharger tes données avant.',
        ],
      },
      {
        id: 'moderation', title: 'Bloquer et signaler',
        blocks: [
          'Une personne que tu bloques ne peut plus t’envoyer de message privé ni de demande d’ami. Elle n’en est pas prévenue.',
          'Quand tu signales un profil, un message ou un deck, nous enregistrons le motif, ton commentaire, une copie du contenu au moment du signalement, ton identité et celle de la personne signalée. Seul l’administrateur y a accès. Ces informations sont effacées {reportMonths} mois après le traitement du signalement.',
        ],
      },
      {
        id: 'cookies', title: 'Cookies et stockage du navigateur',
        blocks: [
          'Blokly ne dépose aucun cookie publicitaire ni traceur. L’app range dans ton navigateur ce dont elle a besoin pour marcher : ta connexion, tes préférences, le minuteur en cours et une copie de tes données pour l’usage hors ligne.',
          'Ce stockage est indispensable au service que tu demandes : il ne nécessite pas de bannière de consentement. Tu peux l’effacer dans les réglages de ton navigateur, et tu seras alors déconnecté.',
          'Les polices sont hébergées sur notre site : ton adresse IP n’est pas transmise à Google Fonts. La fenêtre de connexion Google, elle, appartient à Google et utilise ses propres cookies.',
        ],
      },
      {
        id: 'age', title: 'Âge minimum',
        blocks: [
          'Il faut avoir au moins {minAge} ans pour créer un compte, l’âge fixé en Belgique pour consentir seul au traitement de ses données en ligne. Si la loi de ton pays fixe un âge plus élevé, demande l’accord d’un parent.',
          'Si tu penses qu’un enfant de moins de {minAge} ans a un compte, écris-nous à {email} : nous le supprimerons.',
        ],
      },
      {
        id: 'securite', title: 'Sécurité',
        blocks: [
          'Les échanges avec l’app sont chiffrés (HTTPS). Des règles vérifiées par le serveur décident de qui peut lire ou modifier chaque donnée. Si une fuite présentait un risque pour toi, nous préviendrions l’APD, et toi aussi si le risque est élevé.',
        ],
      },
      {
        id: 'changements', title: 'Si cette politique change',
        blocks: [
          'La date de la version figure en haut de la page. En cas de changement important, l’app te demande de l’accepter à ta connexion suivante.',
        ],
      },
    ],
  },
  notice: {
    title: 'Mentions légales',
    description: 'Éditeur, hébergeurs et conditions d’utilisation des contenus de Blokly Study.',
    lead: 'Qui publie Blokly Study, qui l’héberge, et à qui appartiennent les contenus.',
    sections: [
      {
        id: 'editeur', title: 'Éditeur',
        blocks: [
          { facts: [['Nom', '{name}'], ['Adresse', '{address}'], ['E-mail', '{email}'], ['Numéro d’entreprise (BCE)', '{company}'], ['Site', 'https://bloklystudy.app/']] },
        ],
      },
      {
        id: 'hebergeurs', title: 'Hébergeurs',
        blocks: [
          {
            list: [
              '**Le site** : GitHub Pages, GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis.',
              '**Les comptes et les données** : Firebase, Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irlande.',
              '**Les documents et les notifications** : Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis.',
            ],
          },
        ],
      },
      {
        id: 'contenus', title: 'Contenus',
        blocks: [
          'Le nom, le logo, les textes, les illustrations et le code de Blokly Study appartiennent à leur éditeur ou sont utilisés sous licence. Les licences des polices sont [listées ici](/fonts/LICENSES.txt).',
          'Ce que tu écris ou publies dans l’app reste à toi. Ne publie que des contenus dont tu as les droits.',
        ],
      },
      {
        id: 'signaler', title: 'Signaler un contenu',
        blocks: [
          'Un bouton « Signaler » est présent sur les profils, les messages et les decks publics. Tu peux aussi écrire à {email}, en indiquant où se trouve le contenu et ce qui pose problème.',
        ],
      },
      {
        id: 'donnees', title: 'Données personnelles',
        blocks: ['Tout est expliqué dans la [politique de confidentialité]({privacyUrl}).'],
      },
      {
        id: 'droit', title: 'Droit applicable',
        blocks: ['Ces mentions sont soumises au droit belge. Si tu es consommateur, tu gardes la protection des lois de ton pays de résidence.'],
      },
    ],
  },
};
