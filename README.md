# Smemo für iOS und Android

Gemeinsame native App-Basis mit React Native, Expo SDK 58, TypeScript und Expo Router.
Die App verbindet sich direkt mit der vorhandenen FastAPI-Schnittstelle. Transkription,
Sprechererkennung und KI-Auswertung laufen auf dem Smemo-Rechner, nicht auf dem Telefon.

## Enthalten

- App-Tutorial beim ersten normalen Start, später unter „Einstellungen“ erneut aufrufbar.
- Einstellungen als eigener Tab mit den Bereichen Server & Anmeldung (inkl. Abmelden), Darstellung, Sprache, Tutorial und Aufnahme-Check.
- Darstellung frei wählbar (System, Hell, Dunkel) und Sprache umschaltbar (Deutsch/Englisch).
- Aufnahme-Check mit einstellbarem Intervall und automatischem Sichern ohne Bestätigung.
- Pause und Fortsetzen innerhalb einer Aufnahme mit verschlüsseltem Pausenprotokoll auf dem Server.
- Stimmenzahl vor dem Upload wählen, Zuordnungsvorschläge prüfen, Personen und Rollen zuweisen und bei Bedarf Stimmen für künftige Gespräche merken.
- Mit Server-Adresse, Benutzername, Passwort und optionalem 2FA-Code anmelden.
- Verbindung im iOS-Schlüsselbund bzw. Android SecureStore speichern.
- Meetings auflisten, Transkripte mit Sprecherlabels lesen und Verarbeitungsstatus verfolgen.
- Mikrofonaufnahme als M4A, Datei-Import und Multipart-Upload an `/api/sessions`.
- Gestoppte Aufnahme/Import als lokalen Entwurf behalten; fehlgeschlagenen Upload erneut versuchen.
- Sprache automatisch erkennen oder Deutsch, Schweizerdeutsch bzw. Englisch vorgeben.
- Vorhandene KI-Vorlagen aus dem Backend laden, installiertes Modell mit Stärke/Hinweis wählen und Auswertungen starten/anzeigen/löschen.
- Die drei jüngsten Aufnahmen und eine nach Ordnern gruppierte Gesprächsliste (auf-/zuklappbar, filterbar) auf der Startseite; Ordner lassen sich verwalten und nur leere nach Rückfrage löschen.
- Fehlgeschlagene Transkriptionen erneut verarbeiten.
- Native Tab-Navigation für Gespräche, Chat und Einstellungen; Aufnahme als eigener Dialog.
- [Gespräche suchen und ordnen](docs/FEATURES.md) mit Ordnern, Mehrfachauswahl, Tags, Favoriten, Status und Zeitraum.
- Suche nach Text oder Sprecher im Transkript. Im Chat lassen sich Aufnahmen im Kontextbaum auswählen, Belege direkt aufklappen und zitierte Transkriptstellen öffnen.
- Mikrofonpegel aus der tatsächlichen Aufnahme und lokale Audiovorschau mit Wiedergabe und Positionsregler.
- Lesbare Auswertungen, native Vorlagenauswahl und Teilen einzelner Auswertungen über den Systemdialog (E-Mail, WhatsApp und weitere Apps).
- Systemabhängiger oder fester Hell-/Dunkelmodus, skalierbare Schrift und reduzierte Animationen bei entsprechender Geräteeinstellung.

Dies ist eine erste Entwicklungsbasis. Die Bundles und native Konfiguration wurden geprüft;
die Android-App wurde im lokalen Emulator mit dem Backend verbunden und nach einem
Neustart erneut mit gespeichertem Login gestartet. Mikrofonaufnahme, M4A-Upload und
Transkription wurden im Emulator mit einer bekannten Sprachprobe vollständig geprüft.
Tests auf echten iOS-/Android-Geräten
stehen aus. Store-Veröffentlichung, Signierung für die Veröffentlichung,
Hintergrundaufnahme, Systemaudio, Live-PCM-Streaming, Offline-Transkription und
Dokument-Exporte sind noch nicht Teil der mobilen App. Die bestehende Weboberfläche
bietet weiterhin die übrigen Backend-Funktionen.

Aufnahme erfolgt im Vordergrund. Beim Wechsel in den Hintergrund wird gestoppt und
der Entwurf gespeichert. Audio liegt in Documents statt im löschbaren Cache.
Nach erfolgreichem Upload bleibt die lokale Audio-Datei zunächst erhalten; Speicherverwaltung
und automatische Bereinigung sind für eine spätere Version vorgesehen.

## Entwickeln

Auf dem eingerichteten Fedora-Rechner startet `scripts/android-emulator.sh`
das virtuelle Android-Gerät samt Smemo-App. Mit `--build` wird der native
Development-Build neu erstellt. Details stehen im Linux-Setup (`docs/LINUX.md` im Repo `smemo-server`).

Voraussetzung: Node.js 22.13+ aus einer unterstützten LTS-Linie, npm, für lokale native
Builds zusätzlich Android Studio/SDK bzw. macOS mit Xcode für iOS.

```bash
npm ci
npm start
```

Für einen eigenen lokalen Development-Build:

```bash
SMEMO_DEV_HTTP=1 npx expo run:android
# Auf einem Mac:
SMEMO_DEV_HTTP=1 npx expo run:ios
```

Die nativen Ordner werden durch Expo erzeugt und nicht von Hand gepflegt.
Nach einem Prebuild ohne `SMEMO_DEV_HTTP=1` muss die native Konfiguration für lokale
HTTP-Tests mit dieser Variable erneut generiert werden.
`npm run android`/`npm run ios` erstellen bzw. starten einen nativen Build;
sie benötigen die passende SDK-Installation. Für Tests in Expo Go den Dev-Server
mit `npm start` starten.
Die Web-Vorschau (`npm run web`) dient der UI-Entwicklung. Aufnahme/Import und
persistente Credentials sind nativ; nutze am Rechner für den regulären Betrieb die
Smemo-Weboberfläche auf Port 8080. Die API öffnet bewusst keine zusätzlichen CORS-Ursprünge.

## APK herunterladen (ohne Expo-Account)

GitHub Actions baut bei jedem Push auf `main` zwei installierbare APKs und hängt
sie bei einem Tag `v*` als Release-Assets an (öffentliches Repo = kostenlos).
Kein Expo-Account, kein Play Store, keine Signaturverwaltung nötig.

### Dev-Pre-Release (nur `dev`)

Ein Vorab-Release für den Branch `dev` bekommt einen Tag mit `-dev`:

```bash
git tag v0.1.1-dev.3
git push origin v0.1.1-dev.3
```

Der Workflow hängt die APKs an ein **Pre-Release**; es erscheint nicht als
„Latest“ und `main` bleibt unverändert. Der Tag existiert nur auf `dev`, solange
`main` nicht bis dorthin weitergeschoben wird. GitHub-Releases selbst sind
repo-weit sichtbar – gemeint ist hier die Trennung des Tags/Commits vom Branch
`main`; herunterladbar sind die APKs über die Release-Seite.

| Datei | Bedeutung |
|---|---|
| `Smemo-android.apk` | Standard: nur HTTPS (öffentliche Zertifikate bzw. eigene CA) |
| `Smemo-android-lan.apk` | zusätzlich **HTTP im lokalen Netz** (z. B. `http://192.168.1.20:8080`) |

Download (immer die neueste Version):

```text
https://github.com/smemo-app/smemo-mobile/releases/latest/download/Smemo-android.apk
https://github.com/smemo-app/smemo-mobile/releases/latest/download/Smemo-android-lan.apk
```

Installation auf dem Telefon: Datei öffnen und „Trotzdem installieren" bzw.
„Installation aus dieser Quelle zulassen" bestätigen (Android fragt einmal je
Dateimanager/Browser). Danach unter **Einstellungen → Server & Anmeldung** die **Server-Adresse**, den
**Benutzernamen** und das **Passwort** des Smemo-Kontos eintragen. Falls aktiviert,
den aktuellen **2FA-Code** ergänzen und auf **Anmelden** tippen.

Wichtig zu wissen:

* Ohne hinterlegte Secrets wird die APK mit dem **Debug-Schlüssel** signiert. Sie
  lässt sich normal installieren und aktualisieren; für Google Play oder eine
  Veröffentlichung ist ein eigener Keystore nötig (siehe unten).
* Jeder Build hat einen **höheren `versionCode`** (`github.run_number`), damit
  Android die neue APK als Update annimmt. Einfach die neue Datei installieren –
  Login und Einstellungen bleiben erhalten, solange mit demselben Schlüssel
  signiert wird.
* `expo-dev-client` ist in diesen APKs deaktiviert (`SMEMO_RELEASE_APK=1`), die
  App startet direkt statt im Dev-Launcher.

### Eigener Signaturschlüssel (optional)

Einmalig einen Keystore erzeugen (z. B. mit `keytool`) und als Repository-Secrets
hinterlegen; der Workflow verwendet ihn dann automatisch:

| Secret | Inhalt |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 release.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | Passwort des Keystores |
| `ANDROID_KEY_ALIAS` | Alias des Schlüssels |
| `ANDROID_KEY_PASSWORD` | Passwort des Schlüssels |

```bash
keytool -genkeypair -v -keystore release.keystore -alias smemo \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 release.keystore > release.keystore.b64   # Inhalt in das Secret kopieren
```

Ohne diese Secrets baut der Workflow weiterhin – nur eben debug-signiert.

### Lokal bauen

Voraussetzung: Node.js 22.13+, JDK 17 und Android SDK (`ANDROID_HOME`).

```bash
npm ci
export SMEMO_RELEASE_APK=1
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease --init-script ../scripts/android-build.gradle
# Ergebnis: android/app/build/outputs/apk/release/app-release.apk
```

Wenn du die voreingestellte Serveradresse wechselst, exportiere
`EXPO_PUBLIC_API_URL` vor dem Build. Das Gradle-Skript berücksichtigt die
Adresse auch bei wiederholten Builds mit unverändertem Quellcode.

`SMEMO_DEV_HTTP=1` erzeugt die LAN-Variante mit HTTP-Erlaubnis, `SMEMO_VERSION_CODE`
setzt die Build-Nummer. Ohne `SMEMO_RELEASE_APK` entsteht wieder ein
Development-Build mit Dev-Launcher.

## Verbindung zum installierten Backend

Unter **Einstellungen → Server & Anmeldung** die HTTPS-Adresse des Servers und die Anmeldedaten der
Smemo-Web-App eingeben. Ein normales Benutzerkonto genügt. Bei aktivierter
Zwei-Faktor-Authentifizierung zusätzlich den aktuellen Code eingeben. Mit
**Anmelden** öffnen sich die Optionen zum Prüfen der Verbindung und zu den Gesprächen.

Die native App speichert die Sitzung im SecureStore. Sie verwendet diese auch
für fortsetzbare Uploads und Chat-Streaming. Passwort und Einmalcode werden
nicht gespeichert. Nach Ablauf der Sitzung erneut anmelden. **Abmelden** entfernt
die Sitzung auf diesem Gerät und beendet sie bei erreichbarem Server.
Die Web-Vorschau unterstützt die native Übernahme des Sitzungscookies nicht.

| Umgebung | Server-Adresse |
| --- | --- |
| iOS-Simulator auf demselben Mac wie das Backend | `http://127.0.0.1:8080` |
| Android-Emulator auf dem Backend-Rechner | `http://10.0.2.2:8080` |
| Android per USB mit Portweiterleitung | `http://127.0.0.1:8080` |
| Echtes iPhone/Android im Netz | Erreichbare HTTPS-Adresse oder ausdrücklich freigegebene LAN-Adresse |

Für Android mit USB-Debugging:

```bash
adb reverse tcp:8080 tcp:8080
adb reverse tcp:8081 tcp:8081
```

Für ein echtes Telefon über WLAN siehe `docs/LINUX.md` im Repo `smemo-server`.
`localhost` auf dem Telefon verweist auf das Telefon. Ein iOS-Simulator auf einem
anderen Mac erreicht dieses Fedora-Backend ebenfalls nur über eine Netzverbindung.

Eine öffentliche Standard-URL kann in `.env.local` gesetzt werden:

```dotenv
EXPO_PUBLIC_API_URL=https://dein-smemo-server.example
```

Die App kann die URL jederzeit überschreiben. HTTP ist in eigenen Builds nur mit
`SMEMO_DEV_HTTP=1` aktiviert. Die EAS-Profile `development` und `preview` setzen dies
für das vertrauenswürdige lokale Testnetz. `production` aktiviert keine HTTP-Ausnahme.
Für Produktion HTTPS verwenden und Paket-/Bundle-ID vor Veröffentlichung prüfen.

## Prüfungen und Builds

Das Redesign wurde im lokalen Android-Development-Build mit echten Backend-Daten
geprüft: Suche und leere Ergebnisse, Statusfilter, Transkriptsuche, native
Vorlagenauswahl, System-Teilen, fehlerhafte und erfolgreiche Verbindungsprüfung,
eine kurze lokale Aufnahme, Audiovorschau, Wiederherstellung und Verwerfen des
Entwurfs sowie Sprachwechsel. Hell-/Dunkelwechsel und 160 % Systemschrift wurden
im Emulator geprüft. Native iOS-Gerätetests und eine Leistungsprüfung auf echten
Geräten stehen weiterhin aus.

```bash
npm run check
npm test
npx expo-doctor
npx expo export --platform ios --platform android
```

`@expo/fingerprint` verwendet gezielt `minimatch` 11.0.10 oder neuer per npm-Override,
damit dessen verwundbare transitive 10.x-Version nicht installiert wird.

Cloud-Builds sind optional und benötigen einen eigenen Expo-Account; iOS-Signierung
benötigt passende Apple-Zugangsdaten. Es wurde kein Account verknüpft und kein Upload
oder Store-Release ausgeführt.

```bash
npx eas-cli@latest build --profile development --platform android
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest build --profile production --platform ios
```

## Struktur

```text
src/app/(tabs)/        Native Tabs mit Gesprächsliste, Chat und Einstellungen
src/app/record.tsx     Aufnahme, Import, persistenter Entwurf und Vorschau
src/app/session/       Auswertungen (mit Modellwahl und Löschen), Transkript und Suche
src/app/analysis/      Vorlage- und Modellwahl als Form Sheet
src/components/        Gemeinsame UI-Bausteine, Symbole, Ordnerbaum, Kontextbaum und Audio-Vorschau
src/theme/             Semantische Farben, Marke, Typografie, Abstände und Bewegung
src/lib/i18n.ts        Übersetzungen (Deutsch/Englisch)
src/lib/settings.tsx   Sprache und Darstellung (System/Hell/Dunkel)
src/lib/api.ts         Authentifizierter API-Client mit Zeitlimits und Fehlermeldungen
src/lib/connection.tsx Verbindung und sicherer Credential-Speicher
src/lib/types.ts       Datentypen und Statusanzeige passend zum Backend
tests/                 API-Vertragstests gegen einen lokalen HTTP-Testserver
app.config.ts          Berechtigungen, Bundle-IDs und HTTP-Entwicklungsoption
eas.json               Vorbereitete Build-Profile
```

Datei-Uploads verwenden `expo-file-system.File` als Multipart-Inhalt. Expo SDK 58
nutzt auch global `expo/fetch`; die älteren React-Native-Objekte mit ausschliesslich
`uri`, `name` und `type` können dort nicht als Datei hochgeladen werden.

Referenzen: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[Audio-Aufnahme](https://docs.expo.dev/versions/v58.0.0/sdk/audio/),
[SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/).
