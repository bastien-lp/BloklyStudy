/** Legal pages, English. See fr.js, the reference text, for the markup. */
export default {
  ui: {
    home: 'Back to Blokly Study',
    contents: 'Contents',
    updated: 'Version of {date}',
    otherLanguages: 'Other languages',
    privacy: 'Privacy',
    notice: 'Legal notice',
    skip: 'Skip to content',
  },
  privacy: {
    title: 'Privacy policy',
    description: 'What data Blokly Study uses, why, who sees it, how long it is kept, and how to download or delete it.',
    lead: 'Blokly Study is an app for organising your revision. This page explains what data it uses, why, who sees it, and how to get it back or delete it.',
    brief: [
      'No advertising, no audience tracking, no sale of data.',
      'You can download or delete all your data yourself, from your profile.',
      'Blokly is for people aged {minAge} and over.',
    ],
    sections: [
      {
        id: 'controller', title: 'Who is responsible for your data',
        blocks: [
          'The data controller is **{name}**, in Belgium, who publishes Blokly Study.',
          'For any question about your data, or to use one of your rights: {email}.',
        ],
      },
      {
        id: 'data', title: 'What data, and why',
        blocks: [
          'Only your email address, a nickname and the confirmation of your age are needed to open an account. Everything else is optional: you enter it as you use the app.',
          {
            table: {
              head: ['Data', 'Why', 'Legal basis'],
              rows: [
                ['**Your account**: email, display name, password (hashed, we cannot read it), creation and sign-in dates. With Google: the name and photo of your Google account.', 'To sign you in and protect your account', 'Providing the service'],
                ['**Your profile**: nickname, photo, school, studies, year, bio', 'To recognise you and introduce you to others', 'Providing the service'],
                ['**Your revision**: subjects, summaries, planner, tasks, flashcards, quizzes, exams and grades, journal, focus sessions', 'To make your tools work, on all your devices', 'Providing the service'],
                ['**Your progress**: XP, badges, quests, Reserve, referrals', 'To track your progress and give you your rewards', 'Providing the service'],
                ['**The leaderboard**: nickname, XP, streak, Google photo', 'To motivate through play. You can leave it from your profile.', 'Legitimate interest'],
                ['**Your exchanges**: friends, friend requests, private and group messages, reactions, live sessions and quizzes, “online” status', 'To study together', 'Providing the service'],
                ['**What you publish**: public decks, library summaries, comments, ratings', 'To share with other students', 'Providing the service'],
                ['**Your documents**: uploaded files, highlights, notes', 'To store and display them', 'Providing the service'],
                ['**Your imported calendars**: their address (.ics link)', 'To show your classes in the planner', 'Providing the service'],
                ['**Text sent to the AI**', 'To create cards or a quiz, when you ask for it', 'Providing the service'],
                ['**Notifications**: your device’s technical address, settings, scheduled reminders', 'To send the reminders you chose', 'Consent (you turn them on, you can turn them off)'],
                ['**Your review of Blokly**: name, school, rating, comment', 'To show it on the home page if you agree', 'Consent'],
                ['**Your contact messages**: name, email, message', 'To answer you', 'Legitimate interest'],
                ['**Blocks and reports**', 'To protect users and moderate', 'Legitimate interest'],
                ['**Technical data**: IP address and device type, in the hosting providers’ logs', 'To run and secure the site', 'Legitimate interest'],
                ['**Your agreement**: accepted version of this policy, date', 'To prove that we asked for it', 'Legal obligation'],
              ],
            },
          },
          'If you try the app without an account, what you enter stays in your browser and disappears when you close the page.',
          'No decision with a significant effect on you is made automatically.',
        ],
      },
      {
        id: 'who-sees', title: 'Who sees your data',
        blocks: [
          {
            list: [
              '**Only you**: your unshared documents, your annotations, your imported calendars, your template weeks, your notification settings and your list of blocked people.',
              '**The people concerned**: your private messages and those of your groups, the documents you share there, your house depending on your setting.',
              '**Other Blokly accounts**: your profile card, your groups, your public decks and what you publish in the library.',
              '**Everyone, even without an account**: the leaderboard, your “online” status and your review if it is published. The leaderboard and the status can be turned off in your profile.',
              '**The Blokly administrator**: reports and contact messages. Messages are not end-to-end encrypted: the administrator can technically access them, and only does so to handle a report, fix a security problem or comply with the law.',
            ],
          },
          {
            note: '**Good to know.** The app shows nobody your tasks, planner, grades or journal. But today they are stored in the same place as your profile card, which a signed-in person could read with technical tools. Do not write anything sensitive there, such as information about your health.',
          },
        ],
      },
      {
        id: 'providers', title: 'Our providers, and where data goes',
        blocks: [
          'We do not sell or rent your data. It passes through these providers, who run the app for us:',
          {
            table: {
              head: ['Provider', 'Role', 'Where'],
              rows: [
                ['**Google Firebase**', 'Sign-in, database, live features', 'Main database: {firestoreRegion}. Live features: Belgium. Sign-in: United States.'],
                ['**Cloudflare**', 'Documents, library, notifications, imported calendars, AI', 'Worldwide network, including the United States'],
                ['**GitHub Pages**', 'Hosts the site, so it sees your IP address', 'United States'],
                ['**Your browser’s notification service** (Google, Apple, Mozilla or Microsoft)', 'Delivers notifications, encrypted', 'Depends on your browser'],
              ],
            },
          },
          'If you sign in with Google, Google also processes that sign-in for its own purposes, under [its own rules](https://policies.google.com/privacy).',
          'For data that leaves the European Union, these providers rely on the EU–US Data Privacy Framework or on the European Commission’s standard contractual clauses.',
          'The links to Ko-fi, Instagram and TikTok send nothing until you click them.',
        ],
      },
      {
        id: 'ai', title: 'Artificial intelligence',
        blocks: [
          'When you ask the AI to create cards or a quiz, the text you chose is sent to a model (Llama, by Meta) running at Cloudflare. Neither your name nor your email goes with it.',
          'We keep neither the text nor the raw answer. Cloudflare commits not to use it to train models.',
          'Avoid pasting personal information there, yours or anyone else’s.',
        ],
      },
      {
        id: 'retention', title: 'How long we keep it',
        blocks: [
          {
            table: {
              head: ['Data', 'How long'],
              rows: [
                ['Account, profile, revision, progress, friends, documents, reviews, contact messages', 'As long as your account exists, except what you delete earlier'],
                ['Details of each focus session', '35 days (the totals stay)'],
                ['Messages', 'Until you delete them. If you delete your account, their text is erased.'],
                ['“Online” and “typing” status', 'Removed when you leave the app'],
                ['Scheduled reminders', '7 days at most'],
                ['Usage counters (AI, file uploads) and notification delivery log', '2 days'],
                ['Backup copy of an imported calendar', '30 days'],
                ['Your device’s registration for notifications', 'Until you turn them off or it expires'],
                ['Blocked people', 'Until you unblock them'],
                ['Reports', '{reportMonths} months after they are handled, even if one of the accounts is deleted'],
                ['Google’s backup copies', 'Erased 180 days after deletion at the latest'],
              ],
            },
          },
        ],
      },
      {
        id: 'rights', title: 'Your rights, and how to use them',
        blocks: [
          'Open your profile in the app, then the settings.',
          {
            list: [
              '**Access your data and take it with you**: “Download my data” gives you a complete JSON file.',
              '**Correct it**: edit it directly in the app.',
              '**Erase it**: “Delete my account”.',
              '**Object or restrict**: leave the leaderboard, hide your “online” status or your profile card in the privacy settings.',
              '**Withdraw your consent**: turn notifications off in the app. For a published review, write to us.',
            ],
          },
          'You can also write to us at {email}. We answer within one month.',
          'If our answer does not satisfy you, you can lodge a complaint with the Belgian **Data Protection Authority** (APD/GBA), rue de la Presse 35, 1000 Brussels, [dataprotectionauthority.be](https://www.dataprotectionauthority.be), or with the authority of the country where you live.',
        ],
      },
      {
        id: 'deletion', title: 'When you delete your account',
        blocks: [
          {
            list: [
              'Your profile, revision, documents, public decks, reviews and place on the leaderboard are erased.',
              'In conversations, your name becomes “Deleted account” and the text of your messages is erased. Other people’s messages stay.',
              'You disappear from friend lists and groups. A group you created goes to its longest-standing member, or disappears if it is empty.',
              'Reports stay until the end of their retention period, to protect other users.',
            ],
          },
          'Deletion is immediate and permanent. Remember to download your data first.',
        ],
      },
      {
        id: 'moderation', title: 'Blocking and reporting',
        blocks: [
          'A person you block can no longer send you private messages or friend requests. They are not told.',
          'When you report a profile, a message or a deck, we record the reason, your comment, a copy of the content at the time of the report, your identity and that of the person reported. Only the administrator can see it. This information is erased {reportMonths} months after the report is handled.',
        ],
      },
      {
        id: 'cookies', title: 'Cookies and browser storage',
        blocks: [
          'Blokly sets no advertising cookie and no tracker. The app keeps in your browser what it needs to work: your sign-in, your preferences, the running timer and a copy of your data for offline use.',
          'This storage is essential to the service you ask for, so it needs no consent banner. You can erase it in your browser’s settings, which signs you out.',
          'Fonts are hosted on our site: your IP address is not sent to Google Fonts. The Google sign-in window belongs to Google and uses its own cookies.',
        ],
      },
      {
        id: 'age', title: 'Minimum age',
        blocks: [
          'You must be at least {minAge} to create an account, the age set in Belgium to consent on your own to the processing of your data online. If the law of your country sets a higher age, ask a parent for permission.',
          'If you think a child under {minAge} has an account, write to us at {email}: we will delete it.',
        ],
      },
      {
        id: 'security', title: 'Security',
        blocks: [
          'Exchanges with the app are encrypted (HTTPS). Rules checked by the server decide who can read or change each piece of data. If a leak put you at risk, we would notify the authority, and you too if the risk is high.',
        ],
      },
      {
        id: 'changes', title: 'If this policy changes',
        blocks: [
          'The date of the version is at the top of the page. If there is an important change, the app asks you to accept it the next time you sign in.',
        ],
      },
    ],
  },
  notice: {
    title: 'Legal notice',
    description: 'Publisher, hosting providers and use of the content of Blokly Study.',
    lead: 'Who publishes Blokly Study, who hosts it, and who owns the content.',
    sections: [
      {
        id: 'publisher', title: 'Publisher',
        blocks: [
          { facts: [['Name', '{name}'], ['Address', '{address}'], ['Email', '{email}'], ['Company number (Belgium)', '{company}'], ['Site', 'https://bloklystudy.app/']] },
        ],
      },
      {
        id: 'hosting', title: 'Hosting',
        blocks: [
          {
            list: [
              '**The site**: GitHub Pages, GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, United States.',
              '**Accounts and data**: Firebase, Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Ireland.',
              '**Documents and notifications**: Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, United States.',
            ],
          },
        ],
      },
      {
        id: 'content', title: 'Content',
        blocks: [
          'The name, logo, texts, illustrations and code of Blokly Study belong to its publisher or are used under licence. The licences of the fonts are [listed here](/fonts/LICENSES.txt).',
          'What you write or publish in the app remains yours. Only publish content you have the rights to.',
        ],
      },
      {
        id: 'report', title: 'Reporting content',
        blocks: [
          'There is a “Report” button on profiles, messages and public decks. You can also write to {email}, saying where the content is and what is wrong with it.',
        ],
      },
      {
        id: 'data', title: 'Personal data',
        blocks: ['Everything is explained in the [privacy policy]({privacyUrl}).'],
      },
      {
        id: 'law', title: 'Applicable law',
        blocks: ['This notice is governed by Belgian law. If you are a consumer, you keep the protection of the laws of the country where you live.'],
      },
    ],
  },
};
