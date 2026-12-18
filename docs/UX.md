# Smemo – Design und Bedienung

Die App folgt der Idee eines ruhigen Audio-Notizbuchs. Aufnahme, Gespräche und
Ergebnisse stehen im Vordergrund. Systemfarben passen die Oberfläche an Hell-
und Dunkelmodus an; Terrakotta kennzeichnet Aktionen, Petrol und Apricot die
Aufnahme, Violett die KI-Auswertungen.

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
  ohne Farbe mit Häkchen und mindestens 48 dp großen Touchflächen.
- Ordner für Gespräche: Filter (Alle, Ohne Ordner oder je Ordner), Ordner
  anlegen, umbenennen und löschen sowie Gespräche verschieben. Ordner liegen auf
  dem Server; der Ordner eines Gesprächs erscheint in der Liste.
- Suche, Status, Favoriten und Tags wirken zusammen. Trefferzahl, Leerzustand
  und Zurücksetzen berücksichtigen alle aktiven Filter.
- Chatoptionen und Tagbearbeitung lassen sich aufklappen, damit Verlauf und
  Auswertungen mehr Platz erhalten.
- Chatquellen öffnen den passenden Transkriptabschnitt mit einer Markierung.
- Uploadfortschritt basiert auf bestätigten Server-Bytes. Fortgesetzte Uploads
  beginnen beim gespeicherten Serverstand; der Entwurf bleibt bei Fehlern erhalten.
- Zurückhaltendes Druckfeedback berücksichtigt reduzierte Bewegung. Die
  bestehende Pegelanzeige der Aufnahme zeigt den tatsächlichen Mikrofonpegel.
- Der reguläre Einstieg führt zu den Gesprächen. Benutzeranmeldung, sichere
  Sitzungen und die Verbindung zum eigenen Server bleiben erhalten.
- Ein Tutorial führt beim ersten normalen Start durch sechs Schritte. Es lässt
  sich überspringen und unter „Verbindung“ erneut öffnen. Ein Speicherfehler
  verhindert die weitere Nutzung der App nicht.
- Der Aufnahme-Check fragt standardmäßig alle 15 Minuten nach einer Bestätigung.
  Das Intervall lässt sich im Tutorial und unter „Verbindung“ auf 1–120 Minuten
  einstellen. Nach weiteren 60 Sekunden ohne Antwort stoppt die Aufnahme und
  bleibt als lokaler Entwurf erhalten. Es erfolgt kein automatischer Upload.
- Eine Aufnahme lässt sich pausieren und in derselben Datei fortsetzen. Während
  einer Pause ruht der Check; beim Fortsetzen beginnt sein Intervall neu. Beginn,
  Ende, Dauer und Audioposition jeder Pause erscheinen nach dem Upload im
  Aufnahmeprotokoll. Pausen erzeugen keine Stille in der Audiodatei.
- Unter „Stimmen zuordnen“ lassen sich erkannte Stimmen mit Personen und Rollen
  verbinden. Eigene vorhandene Stimmprofile können ausgewählt werden. Namen und
  Rollen gelten für das Gespräch und erscheinen in Transkript und neuem KI-Kontext.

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
