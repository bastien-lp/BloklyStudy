/** Legal pages, German. See fr.js, the reference text, for the markup. */
export default {
  ui: {
    home: 'Zurück zu Blokly Study',
    contents: 'Inhalt',
    updated: 'Fassung vom {date}',
    otherLanguages: 'Andere Sprachen',
    privacy: 'Datenschutz',
    notice: 'Impressum',
    skip: 'Zum Inhalt springen',
  },
  privacy: {
    title: 'Datenschutzerklärung',
    description: 'Welche Daten Blokly Study nutzt, wozu, wer sie sieht, wie lange sie aufbewahrt werden und wie du sie herunterlädst oder löschst.',
    lead: 'Blokly Study ist eine App, mit der du dein Lernen organisierst. Diese Seite erklärt, welche Daten sie nutzt, wozu, wer sie sieht und wie du sie abrufen oder löschen kannst.',
    brief: [
      'Keine Werbung, keine Reichweitenmessung, kein Verkauf von Daten.',
      'Du kannst alle deine Daten selbst herunterladen oder löschen, über dein Profil.',
      'Blokly ist für Personen ab {minAge} Jahren.',
    ],
    sections: [
      {
        id: 'verantwortlich', title: 'Wer für deine Daten verantwortlich ist',
        blocks: [
          'Verantwortlich für die Verarbeitung ist **{name}** in Belgien, Herausgeber von Blokly Study.',
          'Für Fragen zu deinen Daten oder um ein Recht auszuüben: {email}.',
        ],
      },
      {
        id: 'daten', title: 'Welche Daten, und wozu',
        blocks: [
          'Für ein Konto sind nur deine E-Mail-Adresse, ein Spitzname und die Bestätigung deines Alters nötig. Alles andere ist freiwillig: Du gibst es ein, während du die App nutzt.',
          {
            table: {
              head: ['Daten', 'Wozu', 'Rechtsgrundlage'],
              rows: [
                ['**Dein Konto**: E-Mail, Anzeigename, Passwort (gehasht, wir können es nicht lesen), Datum der Erstellung und der Anmeldung. Mit Google: Name und Foto deines Google-Kontos.', 'Dich anmelden und dein Konto schützen', 'Erbringung des Dienstes'],
                ['**Dein Profil**: Spitzname, Foto, Schule, Studium, Jahr, Vorstellung', 'Dich erkennen und anderen vorstellen', 'Erbringung des Dienstes'],
                ['**Dein Lernen**: Fächer, Zusammenfassungen, Planer, Aufgaben, Karteikarten, Tests, Prüfungen und Noten, Tagebuch, Fokus-Sitzungen', 'Deine Werkzeuge auf allen Geräten bereitstellen', 'Erbringung des Dienstes'],
                ['**Dein Fortschritt**: XP, Abzeichen, Quests, Reservat, Einladungen', 'Deinen Fortschritt verfolgen und Belohnungen vergeben', 'Erbringung des Dienstes'],
                ['**Die Rangliste**: Spitzname, XP, Serie, Google-Foto', 'Spielerisch motivieren. Du kannst sie in deinem Profil verlassen.', 'Berechtigtes Interesse'],
                ['**Dein Austausch**: Freunde, Anfragen, private und Gruppennachrichten, Reaktionen, Live-Sitzungen und -Quiz, Status „online“', 'Gemeinsam lernen', 'Erbringung des Dienstes'],
                ['**Was du veröffentlichst**: öffentliche Kartendecks, Zusammenfassungen der Bibliothek, Kommentare, Bewertungen', 'Mit anderen Lernenden teilen', 'Erbringung des Dienstes'],
                ['**Deine Dokumente**: hochgeladene Dateien, Markierungen, Anmerkungen', 'Sie speichern und anzeigen', 'Erbringung des Dienstes'],
                ['**Deine importierten Kalender**: ihre Adresse (.ics-Link)', 'Deine Kurse im Planer anzeigen', 'Erbringung des Dienstes'],
                ['**Texte, die an die KI gehen**', 'Karten oder einen Test erstellen, wenn du es verlangst', 'Erbringung des Dienstes'],
                ['**Benachrichtigungen**: technische Adresse deines Geräts, Einstellungen, geplante Erinnerungen', 'Dir die gewählten Erinnerungen senden', 'Einwilligung (du schaltest sie ein und kannst sie ausschalten)'],
                ['**Deine Meinung zu Blokly**: Name, Schule, Note, Kommentar', 'Sie auf der Startseite zeigen, wenn du zustimmst', 'Einwilligung'],
                ['**Deine Kontaktnachrichten**: Name, E-Mail, Nachricht', 'Dir antworten', 'Berechtigtes Interesse'],
                ['**Blockierungen und Meldungen**', 'Nutzer schützen und moderieren', 'Berechtigtes Interesse'],
                ['**Technische Daten**: IP-Adresse und Gerätetyp in den Protokollen der Hosting-Anbieter', 'Die Website betreiben und absichern', 'Berechtigtes Interesse'],
                ['**Deine Zustimmung**: akzeptierte Fassung dieser Erklärung, Datum', 'Nachweisen, dass wir danach gefragt haben', 'Rechtliche Verpflichtung'],
              ],
            },
          },
          'Wenn du die App ohne Konto ausprobierst, bleibt alles in deinem Browser und verschwindet, sobald du die Seite schließt.',
          'Keine Entscheidung mit erheblicher Wirkung für dich wird automatisch getroffen.',
        ],
      },
      {
        id: 'wer-sieht', title: 'Wer deine Daten sieht',
        blocks: [
          {
            list: [
              '**Nur du**: nicht geteilte Dokumente, Anmerkungen, importierte Kalender, Musterwochen, Einstellungen der Benachrichtigungen und deine Liste blockierter Personen.',
              '**Die beteiligten Personen**: deine privaten Nachrichten und die deiner Gruppen, dort geteilte Dokumente, dein Haus je nach Einstellung.',
              '**Andere Blokly-Konten**: deine Profilkarte, deine Gruppen, deine öffentlichen Kartendecks und was du in der Bibliothek veröffentlichst.',
              '**Alle, auch ohne Konto**: die Rangliste, dein Status „online“ und deine Meinung, falls veröffentlicht. Rangliste und Status lassen sich in deinem Profil abschalten.',
              '**Der Administrator von Blokly**: Meldungen und Kontaktnachrichten. Nachrichten sind nicht Ende-zu-Ende-verschlüsselt: Der Administrator kann technisch darauf zugreifen und tut das nur, um eine Meldung zu bearbeiten, ein Sicherheitsproblem zu beheben oder das Gesetz einzuhalten.',
            ],
          },
          {
            note: '**Gut zu wissen.** Die App zeigt niemandem deine Aufgaben, deinen Planer, deine Noten oder dein Tagebuch. Sie liegen heute aber am selben Ort wie deine Profilkarte, die eine angemeldete Person mit technischen Mitteln lesen könnte. Schreib dort nichts Sensibles hinein, etwa Angaben zu deiner Gesundheit.',
          },
        ],
      },
      {
        id: 'dienstleister', title: 'Unsere Dienstleister, und wohin die Daten gehen',
        blocks: [
          'Wir verkaufen und vermieten deine Daten nicht. Sie laufen über diese Dienstleister, die die App für uns betreiben:',
          {
            table: {
              head: ['Dienstleister', 'Aufgabe', 'Wo'],
              rows: [
                ['**Google Firebase**', 'Anmeldung, Datenbank, Live-Funktionen', 'Hauptdatenbank: {firestoreRegion}. Live-Funktionen: Belgien. Anmeldung: USA.'],
                ['**Cloudflare**', 'Dokumente, Bibliothek, Benachrichtigungen, importierte Kalender, KI', 'Weltweites Netz, auch in den USA'],
                ['**GitHub Pages**', 'Hostet die Website und sieht daher deine IP-Adresse', 'USA'],
                ['**Der Benachrichtigungsdienst deines Browsers** (Google, Apple, Mozilla oder Microsoft)', 'Stellt die Benachrichtigungen verschlüsselt zu', 'Je nach Browser'],
              ],
            },
          },
          'Wenn du dich mit Google anmeldest, verarbeitet Google diese Anmeldung auch für eigene Zwecke, nach [eigenen Regeln](https://policies.google.com/privacy).',
          'Für Daten, die die Europäische Union verlassen, stützen sich diese Dienstleister auf das EU-US Data Privacy Framework oder auf die Standardvertragsklauseln der Europäischen Kommission.',
          'Die Links zu Ko-fi, Instagram und TikTok übertragen nichts, solange du nicht darauf klickst.',
        ],
      },
      {
        id: 'ki', title: 'Künstliche Intelligenz',
        blocks: [
          'Wenn du die KI bittest, Karten oder einen Test zu erstellen, geht der gewählte Text an ein Modell (Llama, von Meta), das bei Cloudflare läuft. Weder dein Name noch deine E-Mail gehen mit.',
          'Wir bewahren weder den Text noch die Rohantwort auf. Cloudflare verpflichtet sich, damit keine Modelle zu trainieren.',
          'Füge dort keine persönlichen Angaben ein, weder eigene noch die anderer Personen.',
        ],
      },
      {
        id: 'dauer', title: 'Wie lange wir sie aufbewahren',
        blocks: [
          {
            table: {
              head: ['Daten', 'Dauer'],
              rows: [
                ['Konto, Profil, Lernen, Fortschritt, Freunde, Dokumente, Meinungen, Kontaktnachrichten', 'Solange dein Konto besteht, außer du löschst etwas vorher'],
                ['Einzelheiten jeder Fokus-Sitzung', '35 Tage (die Summen bleiben)'],
                ['Nachrichten', 'Bis du sie löschst. Löschst du dein Konto, wird ihr Text gelöscht.'],
                ['Status „online“ und „schreibt gerade“', 'Entfernt, sobald du die App verlässt'],
                ['Geplante Erinnerungen', 'Höchstens 7 Tage'],
                ['Nutzungszähler (KI, Uploads) und Versandprotokoll der Benachrichtigungen', '2 Tage'],
                ['Sicherungskopie eines importierten Kalenders', '30 Tage'],
                ['Registrierung deines Geräts für Benachrichtigungen', 'Bis du sie abschaltest oder sie abläuft'],
                ['Blockierte Personen', 'Bis du sie freigibst'],
                ['Meldungen', '{reportMonths} Monate nach der Bearbeitung, auch wenn eines der Konten gelöscht wird'],
                ['Sicherungskopien von Google', 'Spätestens 180 Tage nach der Löschung entfernt'],
              ],
            },
          },
        ],
      },
      {
        id: 'rechte', title: 'Deine Rechte, und wie du sie ausübst',
        blocks: [
          'Öffne in der App dein Profil und dann die Einstellungen.',
          {
            list: [
              '**Auskunft und Mitnahme**: „Meine Daten herunterladen“ liefert dir eine vollständige JSON-Datei.',
              '**Berichtigung**: Ändere sie direkt in der App.',
              '**Löschung**: „Mein Konto löschen“.',
              '**Widerspruch oder Einschränkung**: Verlasse die Rangliste, verbirg deinen Status „online“ oder deine Profilkarte in den Datenschutz-Einstellungen.',
              '**Einwilligung widerrufen**: Schalte Benachrichtigungen in der App aus. Für eine veröffentlichte Meinung schreib uns.',
            ],
          },
          'Du kannst uns auch unter {email} schreiben. Wir antworten innerhalb eines Monats.',
          'Wenn dich unsere Antwort nicht überzeugt, kannst du dich bei der belgischen **Datenschutzbehörde** (APD/GBA), rue de la Presse 35, 1000 Brüssel, [dataprotectionauthority.be](https://www.dataprotectionauthority.be), oder bei der Behörde deines Wohnlandes beschweren.',
        ],
      },
      {
        id: 'loeschung', title: 'Wenn du dein Konto löschst',
        blocks: [
          {
            list: [
              'Dein Profil, dein Lernen, deine Dokumente, deine öffentlichen Kartendecks, deine Meinungen und dein Platz in der Rangliste werden gelöscht.',
              'In Unterhaltungen wird dein Name zu „Gelöschtes Konto“ und der Text deiner Nachrichten gelöscht. Die Nachrichten der anderen bleiben.',
              'Du verschwindest aus Freundeslisten und Gruppen. Eine von dir erstellte Gruppe geht an das älteste Mitglied über oder verschwindet, wenn sie leer ist.',
              'Meldungen bleiben bis zum Ende ihrer Frist, um andere Nutzer zu schützen.',
            ],
          },
          'Die Löschung erfolgt sofort und ist endgültig. Lade deine Daten vorher herunter.',
        ],
      },
      {
        id: 'moderation', title: 'Blockieren und melden',
        blocks: [
          'Eine Person, die du blockierst, kann dir keine privaten Nachrichten und keine Freundschaftsanfragen mehr senden. Sie wird nicht darüber informiert.',
          'Wenn du ein Profil, eine Nachricht oder ein Kartendeck meldest, speichern wir den Grund, deinen Kommentar, eine Kopie des Inhalts zum Zeitpunkt der Meldung, deine Identität und die der gemeldeten Person. Nur der Administrator hat Zugriff. Diese Angaben werden {reportMonths} Monate nach der Bearbeitung gelöscht.',
        ],
      },
      {
        id: 'cookies', title: 'Cookies und Speicher des Browsers',
        blocks: [
          'Blokly setzt keine Werbe-Cookies und keine Tracker. Die App legt in deinem Browser ab, was sie zum Funktionieren braucht: deine Anmeldung, deine Einstellungen, den laufenden Timer und eine Kopie deiner Daten für die Offline-Nutzung.',
          'Dieser Speicher ist für den gewünschten Dienst unverzichtbar, deshalb braucht es kein Einwilligungsbanner. Du kannst ihn in den Einstellungen deines Browsers löschen; du wirst dann abgemeldet.',
          'Die Schriften liegen auf unserer Website: Deine IP-Adresse geht nicht an Google Fonts. Das Anmeldefenster von Google gehört Google und nutzt eigene Cookies.',
        ],
      },
      {
        id: 'alter', title: 'Mindestalter',
        blocks: [
          'Für ein Konto musst du mindestens {minAge} Jahre alt sein. Das ist das Alter, ab dem man in Belgien selbst in die Verarbeitung seiner Daten im Internet einwilligen kann. Sieht das Recht deines Landes ein höheres Alter vor, bitte deine Eltern um Erlaubnis.',
          'Wenn du glaubst, dass ein Kind unter {minAge} Jahren ein Konto hat, schreib uns an {email}: Wir löschen es.',
        ],
      },
      {
        id: 'sicherheit', title: 'Sicherheit',
        blocks: [
          'Der Austausch mit der App ist verschlüsselt (HTTPS). Vom Server geprüfte Regeln entscheiden, wer welche Daten lesen oder ändern darf. Würde ein Datenleck ein Risiko für dich bedeuten, würden wir die Behörde informieren, und bei hohem Risiko auch dich.',
        ],
      },
      {
        id: 'aenderungen', title: 'Wenn sich diese Erklärung ändert',
        blocks: [
          'Das Datum der Fassung steht oben auf der Seite. Bei einer wichtigen Änderung bittet dich die App bei deiner nächsten Anmeldung um deine Zustimmung.',
        ],
      },
    ],
  },
  notice: {
    title: 'Impressum',
    description: 'Herausgeber, Hosting-Anbieter und Nutzung der Inhalte von Blokly Study.',
    lead: 'Wer Blokly Study herausgibt, wer es hostet und wem die Inhalte gehören.',
    sections: [
      {
        id: 'herausgeber', title: 'Herausgeber',
        blocks: [
          { facts: [['Name', '{name}'], ['Anschrift', '{address}'], ['E-Mail', '{email}'], ['Unternehmensnummer (Belgien)', '{company}'], ['Website', 'https://bloklystudy.app/']] },
        ],
      },
      {
        id: 'hosting', title: 'Hosting',
        blocks: [
          {
            list: [
              '**Die Website**: GitHub Pages, GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA.',
              '**Konten und Daten**: Firebase, Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland.',
              '**Dokumente und Benachrichtigungen**: Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, USA.',
            ],
          },
        ],
      },
      {
        id: 'inhalte', title: 'Inhalte',
        blocks: [
          'Name, Logo, Texte, Illustrationen und Code von Blokly Study gehören dem Herausgeber oder werden unter Lizenz genutzt. Die Lizenzen der Schriften sind [hier aufgeführt](/fonts/LICENSES.txt).',
          'Was du in der App schreibst oder veröffentlichst, gehört weiterhin dir. Veröffentliche nur Inhalte, an denen du die Rechte hast.',
        ],
      },
      {
        id: 'melden', title: 'Inhalte melden',
        blocks: [
          'Auf Profilen, Nachrichten und öffentlichen Kartendecks gibt es einen Knopf „Melden“. Du kannst auch an {email} schreiben und angeben, wo der Inhalt steht und was daran nicht in Ordnung ist.',
        ],
      },
      {
        id: 'daten', title: 'Personenbezogene Daten',
        blocks: ['Alles steht in der [Datenschutzerklärung]({privacyUrl}).'],
      },
      {
        id: 'recht', title: 'Anwendbares Recht',
        blocks: ['Es gilt belgisches Recht. Als Verbraucher behältst du den Schutz der Gesetze deines Wohnlandes.'],
      },
    ],
  },
};
