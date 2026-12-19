# Smemo – Design und Bedienung

Die App folgt der Idee eines ruhigen Audio-Notizbuchs. Aufnahme, Gespräche und
Ergebnisse stehen im Vordergrund. Systemfarben passen die Oberfläche an Hell-
und Dunkelmodus an; Terrakotta kennzeichnet Aktionen, Dunkelblau und Apricot die
Aufnahme, Violett die KI-Auswertungen. Die Darstellung ist fest auf System, Hell
oder Dunkel einstellbar. Die Auswahl wird auf das gesamte App-Escheinungsbild
angewendet (Systemfarben, native Steuerelemente, Kopfzeilen und Dialoge), nicht
nur auf einzelne Flächen.

## Smemo-Logo

Das S-Mikrofon erscheint als App-Symbol, in der Kopfzeile der Gespräche und
als Favicon. Auf der Anmeldeseite steht es neben dem Kontostatus. Startbildschirm und Tutorial zeigen das Logo mit Schriftzug.
Die Vorlagen stammen aus dem Ordner `logo` in `smemo-client`. Die Farbversion
nutzt `entwurf1.jpg`, Androids einfarbige Symbole nutzen `entwurf2.jpg`.
Mit ImageMagick 7 lassen sich die mitgelieferten PNGs bei Bedarf über
`bash scripts/make-icons.sh ../smemo-client/logo` neu exportieren.
Änderungen am Startbildschirm und App-Symbol erfordern einen neuen nativen Build.

## Umgesetzte Verbesserungen

- Kompakter Aufnahmebereich und Gesprächslisten mit mehr Platz für Titel.
- Getrennt bedienbare Favoriten, verständliche Statusanzeigen und neutrale Tags
  mit Häkchen und mindestens 48 dp großen Touchflächen.
- Unter „Ordner verwalten“ kannst du Ordner umbenennen und nach einer Bestätigung löschen.
- Suche, Zeitraum, Ordner, Status, Favoriten und Tags wirken zusammen. Trefferzahl, Leerzustand
  und Zurücksetzen berücksichtigen alle aktiven Filter.
- Chatoptionen und Tagbearbeitung lassen sich aufklappen, damit Verlauf und
  Auswertungen mehr Platz erhalten.
- Chatquellen öffnen den passenden Transkriptabschnitt mit einer Markierung.
- Die Startseite zeigt die drei jüngsten Aufnahmen. Darunter ist die
  Gesprächsliste nach Ordnern gruppiert: Ordner lassen sich auf- und zuklappen,
  ein Tipp auf den Ordner filtert die Liste samt Unterordnern. Ordner werden
  über „Ordner verwalten“ angelegt, umbenannt und verschoben; gelöscht wird nur
  nach Rückfrage und nur, wenn der Ordner keine Aufnahmen mehr enthält.
- Jede Auswertung lässt sich direkt über ihr Teilen-Symbol weitergeben. Das
  System-Sheet bietet E-Mail, WhatsApp und andere installierte Apps an. Das
  Teilen-Symbol in der Kopfzeile teilt nur dann alles auf einmal, wenn das
  Gespräch genau eine Auswertung hat.
- Im Chat wählt man den Kontext über denselben Ordnerbaum statt einer flachen Liste.
- KI-Auswertungen lassen sich nach Rückfrage löschen. Beim Erstellen wird ein
  installiertes Modell mit Stärke- und Geschwindigkeits-Hinweis wie im Web gewählt.
- Uploadfortschritt basiert auf bestätigten Server-Bytes. Fortgesetzte Uploads
  beginnen beim gespeicherten Serverstand; der Entwurf bleibt bei Fehlern erhalten.
- Zurückhaltendes Druckfeedback berücksichtigt reduzierte Bewegung. Die
  bestehende Pegelanzeige der Aufnahme zeigt den tatsächlichen Mikrofonpegel.
- Der reguläre Einstieg führt zu den Gesprächen. Benutzeranmeldung, sichere
  Sitzungen und die Verbindung zum eigenen Server bleiben erhalten.
- Ein Tutorial führt beim ersten normalen Start durch sechs Schritte. Es lässt
  sich überspringen und unter „Einstellungen“ erneut öffnen. Ein Speicherfehler
  verhindert die weitere Nutzung der App nicht.
- Die Einstellungen sind ein eigener Tab mit Server & Anmeldung (inkl. Abmelden),
  Darstellung (System/Hell/Dunkel), Sprache (Deutsch/Englisch), Tutorial und
  Aufnahme-Check.
- Der Aufnahme-Check fragt standardmäßig alle 15 Minuten nach einer Bestätigung.
  Das Intervall lässt sich im Tutorial und unter „Einstellungen“ auf 1–120 Minuten
  einstellen. Nach weiteren 60 Sekunden ohne Antwort stoppt die Aufnahme und
  bleibt als lokaler Entwurf erhalten. Es erfolgt kein automatischer Upload.
- Die Aufnahme läuft weiter, wenn du die App verlässt oder das Display sperrst.
  Auf Android zeigt während der Aufnahme eine dauerhafte Benachrichtigung, dass
  Smemo aufnimmt; sie lässt sich nicht wegwischen und verschwindet mit dem Ende
  der Aufnahme.
- Eine Aufnahme lässt sich pausieren und in derselben Datei fortsetzen. Während
  einer Pause ruht der Check; beim Fortsetzen beginnt sein Intervall neu. Beginn,
  Ende, Dauer und Audioposition jeder Pause erscheinen nach dem Upload im
  Aufnahmeprotokoll. Pausen erzeugen keine Stille in der Audiodatei.
- Vor dem Hochladen kannst du die Anzahl der Stimmen vorgeben. Ein begonnener
  Upload behält die Wahl beim Fortsetzen. Standard ist „Automatisch“.
- Unter „Stimmen zuordnen“ kannst du Vorschläge prüfen und eigene Profile auswählen.
  Erst „Speichern“ übernimmt die Zuordnung für das Gespräch. Die Rolle gilt nur hier.
  Zum Anlegen oder Aktualisieren eines gleichnamigen Profils gib den Namen ein und
  aktiviere mit Zustimmung der Person „Stimme für künftige Gespräche merken“.
  Dafür braucht Smemo mindestens 1,5 Sekunden verwertbare Sprache. Ohne geeignete
  Probe kannst du weiterhin Namen und Rollen vergeben.

## Gespräche und Aufnahme

Auf der Startseite öffnet das Mikrofon die Aufnahme. Die Tonspur neben dem
Mikrofon dient dort zur Orientierung. Im Recorder zeigt sie den gemessenen
Eingangspegel. Bei reduzierter Bewegung leuchten die Balken an festen Positionen.

Der Stern neben der Suche filtert die Liste, der Stern einer Zeile markiert
dieses Gespräch. Die Ordnerauswahl in der Kopfzeile bündelt Zeitraum und Ablage.
Eine längere Berührung einer Zeile aktiviert dieselbe Mehrfachauswahl wie
„Auswählen“. Die Schaltfläche zum Verschieben bleibt unter der Liste erreichbar.

[Bedienung und weitere Vorschläge](FEATURES.md)

## Nächste sinnvolle Funktionen

1. Mehrere lokale Audioentwürfe als Upload-Warteschlange verwalten.
2. Leseposition je Transkript speichern und beim nächsten Öffnen anbieten.
3. Während einer Aufnahme Lesezeichen für wichtige Stellen setzen.
4. Audiowiedergabe und Transkriptposition synchronisieren.

## Prüfung

Die Kombination von Filtern, bestätigten Uploadständen und Quellenpositionen
wird mit automatisierten Tests geprüft. Die Geräteprüfung umfasst Hell- und
Dunkelmodus, größere Schrift, Favoriten und Tagbearbeitung, Chat mit Tastatur,
Transkript-Sprung und einen unterbrochenen Upload mit Fortsetzung.
