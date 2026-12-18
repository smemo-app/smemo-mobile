import * as SecureStore from 'expo-secure-store';

const key = 'smemo.tutorial.v1';
let skippedThisLaunch = false;

export function skipTutorialThisLaunch() {
  skippedThisLaunch = true;
}

export async function tutorialSeen() {
  if (skippedThisLaunch) return true;
  const value = process.env.EXPO_OS === 'web'
    ? localStorage.getItem(key)
    : await SecureStore.getItemAsync(key);
  return value === '1';
}

export async function markTutorialSeen() {
  if (process.env.EXPO_OS === 'web') localStorage.setItem(key, '1');
  else await SecureStore.setItemAsync(key, '1');
}
