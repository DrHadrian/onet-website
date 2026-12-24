/** Texts of the login and of "My account". */
export const account = {
	'login.title': ['Log in', 'Anmelden'],
	'login.body': ['You log in with Discord. We only get your name and your account number, nothing else.', 'Du meldest dich mit Discord an. Wir bekommen nur deinen Namen und deine Account-Nummer, sonst nichts.'],
	'login.button': ['Log in with Discord', 'Mit Discord anmelden'],
	'login.already': ['You are logged in already.', 'Du bist schon angemeldet.'],
	'login.failed': ['The login didn’t work. Try it again.', 'Das Anmelden hat nicht geklappt. Versuch es noch einmal.'],
	'login.cancelled': ['You cancelled the login on Discord.', 'Du hast das Anmelden bei Discord abgebrochen.'],
	'login.many': ['Too many tries. Wait a minute.', 'Zu viele Versuche. Warte eine Minute.'],
	'login.down': ['Logging in doesn’t work at the moment. Try it again later.', 'Anmelden geht gerade nicht. Versuch es später noch einmal.'],

	'me.title': ['My account', 'Mein Konto'],
	'me.who': ['You are logged in as {name}.', 'Du bist als {name} angemeldet.'],
	'me.logout': ['Log out', 'Abmelden'],
	'me.data': ['Your data', 'Deine Daten'],
	'me.data.body': ['The file has everything this website keeps about you.', 'In der Datei steht alles, was diese Website über dich speichert.'],
	'me.data.get': ['Download my data', 'Meine Daten herunterladen'],
	'me.delete': ['Delete my account', 'Mein Konto löschen'],
	'me.delete.body': ['This deletes your account here and everything that belongs to it, also your applications. If you were accepted, your Minecraft accounts stay on the whitelist: only their names and the result are kept. It can’t be undone.', 'Das löscht dein Konto hier und alles, was dazugehört, auch deine Bewerbungen. Wenn du angenommen warst, bleiben deine Minecraft-Accounts auf der Whitelist: Nur ihre Namen und das Ergebnis bleiben gespeichert. Es lässt sich nicht rückgängig machen.'],
	'me.delete.sure': ['Yes, delete everything', 'Ja, alles löschen']
} as const;
