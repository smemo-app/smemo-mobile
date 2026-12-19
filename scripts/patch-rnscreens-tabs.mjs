// Postinstall-Patch: behebt Abstürze in den react-native-screens "gamma Tabs"
// (NativeTabs), solange sie nicht upstream veröffentlicht sind:
//
//   java.lang.IllegalStateException:
//     [RNScreens] TabsNavigationStateObserverRegistry.clear during emission
//
// Ursache: Beim Tab-Wechsel läuft emitOnNavigationStateUpdate, währenddessen
// löst der über Reanimated/Fabric synchron verarbeitete Event einen
// TabsHost-TearDown aus -> TabsContainer.tearDown() -> observerRegistry.clear()
// während einer laufenden Emission (bislang verboten -> Exception). Die
// Exception reißt den Fragment-/View-Aufbau ab; im Anschluss folgt oft eine
// NullPointerException in ViewGroup.dispatchAttachedToWindow.
//
// Enthalten sind zwei Änderungen:
//  1) registry.clear() wird während einer laufenden Emission aufgeschoben.
//  2) flushPendingUpdates() wird während einer Emission verschoben
//     (Upstream-Fix software-mansion/react-native-screens PR #4752).
//
// Idempotent: mehrfaches Ausführen ist unschädlich. Betrifft nur Android.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const containerDir = path.join(
  root,
  'node_modules',
  'react-native-screens',
  'android',
  'src',
  'main',
  'java',
  'com',
  'swmansion',
  'rnscreens',
  'gamma',
  'tabs',
  'container',
);

const registryFile = path.join(containerDir, 'TabsNavigationStateObserverRegistry.kt');
const containerFile = path.join(containerDir, 'TabsContainer.kt');

const edits = [
  // --- TabsNavigationStateObserverRegistry.kt -------------------------------
  {
    file: registryFile,
    from: '    private var isEmitting: Boolean = false\n',
    to: '    var isEmitting: Boolean = false\n        private set\n',
  },
  {
    file: registryFile,
    from: '    var isEmitting: Boolean = false\n        private set\n',
    to:
      '    var isEmitting: Boolean = false\n' +
      '        private set\n' +
      '    private var clearRequested: Boolean = false\n',
  },
  {
    file: registryFile,
    from:
      '    fun clear() {\n' +
      '        check(!isEmitting) { "[RNScreens] TabsNavigationStateObserverRegistry.clear during emission" }\n' +
      '        observers.clear()\n' +
      '    }\n',
    to:
      '    fun clear() {\n' +
      '        if (isEmitting) {\n' +
      '            // tearDown während laufender Emission (Reanimated/Fabric); später nachziehen.\n' +
      '            clearRequested = true\n' +
      '            return\n' +
      '        }\n' +
      '        observers.clear()\n' +
      '    }\n',
  },
  {
    file: registryFile,
    from: '        } finally {\n            isEmitting = false\n        }\n',
    to:
      '        } finally {\n' +
      '            isEmitting = false\n' +
      '            if (clearRequested) {\n' +
      '                clearRequested = false\n' +
      '                observers.clear()\n' +
      '            }\n' +
      '        }\n',
  },
  // --- TabsContainer.kt -----------------------------------------------------
  {
    file: containerFile,
    from: '    fun flushPendingUpdates() {\n        if (invalidationFlags.any() && isAttachedToWindow) {',
    to:
      '    fun flushPendingUpdates() {\n' +
      '        if (observerRegistry.isEmitting) {\n' +
      '            // Re-entrantes Flush vermeiden (Upstream-Fix PR #4752).\n' +
      '            post { flushPendingUpdates() }\n' +
      '            return\n' +
      '        }\n' +
      '        if (invalidationFlags.any() && isAttachedToWindow) {',
  },
];

let patched = 0;
let skipped = 0;

for (const edit of edits) {
  if (!existsSync(edit.file)) {
    // react-native-screens (noch) nicht installiert bzw. Pfad geändert.
    skipped += 1;
    continue;
  }
  const source = readFileSync(edit.file, 'utf8');
  if (source.includes(edit.to)) {
    skipped += 1;
    continue;
  }
  if (!source.includes(edit.from)) {
    console.warn(
      `[patch-rnscreens-tabs] Muster nicht gefunden in ${path.basename(edit.file)} – ` +
        'react-native-screens-Version geprüft? Patch übersprungen.',
    );
    skipped += 1;
    continue;
  }
  writeFileSync(edit.file, source.replace(edit.from, edit.to));
  patched += 1;
}

if (patched > 0) {
  console.log(
    `[patch-rnscreens-tabs] ${patched} Änderung(en) gepatcht ` +
      '(Tabs-Absturz „clear during emission", PR #4752).',
  );
} else {
  console.log('[patch-rnscreens-tabs] Nichts zu tun (bereits gepatcht oder nicht installiert).');
}
